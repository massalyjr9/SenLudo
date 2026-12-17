import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Couleur, DemandeVoix, InfoSalon, MESSAGES, MessageVoix, SignalVoix } from 'ludo-senegal-moteur';
import { environment } from '../../environments/environment';
import { StatistiquesService } from '../partage/statistiques.service';
import { PartieEnLigneService } from './partie-en-ligne.service';

/** Volume (0 à 1) au-dessus duquel on considère qu'un joueur parle. */
const SEUIL_PAROLE = 0.04;
const INTERVALLE_PAROLE = 200;

type CandidatVoix = Extract<SignalVoix, { type: 'candidat' }>['candidat'];

/** Liaison audio avec un autre joueur. */
interface Pair {
  connexion: RTCPeerConnection;
  audio: HTMLAudioElement;
  /** Candidats reçus avant la description de session, ajoutés dès qu'elle est connue. */
  candidatsEnAttente: RTCIceCandidateInit[];
  /** Chez celui qui fait l'offre, ses candidats gardés jusqu'à l'envoi de l'offre, qui doit arriver avant. */
  candidatsLocaux: CandidatVoix[] | null;
  analyseur?: AnalyserNode;
}

/**
 * Chat vocal d'une partie en ligne. Le son passe directement d'un téléphone à l'autre (WebRTC),
 * le serveur ne fait que relayer les messages de mise en relation. Chaque paire de joueurs a sa
 * propre liaison ; celui qui a la place la plus haute dans le salon fait l'offre, pour qu'un seul
 * des deux la fasse.
 */
@Injectable({ providedIn: 'root' })
export class VoixService {
  /** Le joueur a rejoint le chat vocal. */
  readonly actif = signal(false);
  readonly muet = signal(false);
  readonly demarrage = signal(false);
  readonly erreur = signal<string | null>(null);
  /** Joueurs qui parlent en ce moment, soi compris. */
  readonly parlent = signal<ReadonlySet<Couleur>>(new Set());
  /** Joueurs coupés par soi : on n'entend plus leur voix (et la page masque leurs phrases). */
  readonly coupes = signal<ReadonlySet<Couleur>>(new Set());

  private readonly enLigne = inject(PartieEnLigneService);
  private readonly statistiques = inject(StatistiquesService);
  private readonly pairs = new Map<Couleur, Pair>();
  /** Joueurs qu'on n'a pas pu joindre (réseau trop fermé) : pas de nouvel essai tant qu'ils restent. */
  private readonly injoignables = new Set<Couleur>();
  private micro: MediaStream | null = null;
  /** Serveurs utilisés pour relier les téléphones : le relais TURN si le serveur en fournit un. */
  private serveursIce: RTCIceServer[] = environment.serveursIce;
  private contexteAudio: AudioContext | null = null;
  private analyseurMicro: AnalyserNode | null = null;
  private minuterieParole: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.enLigne.ecouter<MessageVoix>(MESSAGES.voixSignal, (message) => this.recevoir(message));
    effect(() => {
      const salon = this.enLigne.salon();
      const actif = this.actif();
      untracked(() => this.synchroniser(salon, actif));
    });
  }

  async activer() {
    if (this.actif() || this.demarrage()) return;
    this.erreur.set(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      this.erreur.set('Le chat vocal n’est pas disponible sur cet appareil.');
      return;
    }
    this.demarrage.set(true);
    // Demandés pendant que le joueur autorise le micro.
    const relais = this.enLigne.serveursIce();
    try {
      this.micro = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const serveurs = await relais;
      this.serveursIce = serveurs.length > 0 ? serveurs : environment.serveursIce;
    } catch (e) {
      this.erreur.set(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Autorise le micro dans les réglages du téléphone pour parler.'
          : 'Impossible d’ouvrir le micro.',
      );
      return;
    } finally {
      this.demarrage.set(false);
    }
    // Le salon a pu disparaître pendant la demande d'autorisation.
    if (!this.enLigne.salon()) return this.couperMicro();

    this.muet.set(false);
    this.demarrerDetection();
    this.analyseurMicro = this.analyser(this.micro);
    this.actif.set(true);
    this.enLigne.envoyer(MESSAGES.voixEtat, { actif: true } satisfies DemandeVoix);
    this.statistiques.envoyer('voix_activee', { joueurs: this.enLigne.salon()?.joueurs.length ?? 0 });
  }

  desactiver() {
    if (!this.actif()) return;
    this.actif.set(false);
    this.enLigne.envoyer(MESSAGES.voixEtat, { actif: false } satisfies DemandeVoix);
    for (const couleur of [...this.pairs.keys()]) this.fermer(couleur);
    this.injoignables.clear();
    this.couperMicro();
  }

  basculerMuet() {
    const muet = !this.muet();
    this.muet.set(muet);
    this.micro?.getAudioTracks().forEach((piste) => (piste.enabled = !muet));
  }

  /** Coupe ou rétablit la voix d'un autre joueur, chez soi seulement. */
  basculerCoupe(couleur: Couleur) {
    const coupes = new Set(this.coupes());
    if (!coupes.delete(couleur)) coupes.add(couleur);
    this.coupes.set(coupes);
    const pair = this.pairs.get(couleur);
    if (pair) pair.audio.muted = coupes.has(couleur);
  }

  /** Ouvre ou ferme les liaisons pour suivre qui est dans le chat vocal. */
  private synchroniser(salon: InfoSalon | null, actif: boolean) {
    const moi = this.enLigne.maCouleur();
    if (!salon || !moi) {
      // Hors salon, les couleurs seront données à d'autres joueurs.
      if (this.coupes().size > 0) this.coupes.set(new Set());
      this.desactiver();
      return;
    }
    const presents = new Set(
      salon.joueurs.filter((j) => j.voix && j.connecte && !j.bot && !j.disqualifie && j.couleur !== moi).map((j) => j.couleur),
    );
    for (const couleur of [...this.pairs.keys()]) if (!presents.has(couleur)) this.fermer(couleur);
    for (const couleur of [...this.injoignables]) if (!presents.has(couleur)) this.injoignables.delete(couleur);
    if (!actif) return;

    // Après une coupure réseau, le serveur nous a sortis du vocal : on y revient.
    if (salon.joueurs.some((j) => j.couleur === moi && j.connecte && !j.voix)) {
      this.enLigne.envoyer(MESSAGES.voixEtat, { actif: true } satisfies DemandeVoix);
    }
    for (const couleur of presents) {
      if (this.pairs.has(couleur) || this.injoignables.has(couleur)) continue;
      if (salon.places.indexOf(moi) < salon.places.indexOf(couleur)) this.offrir(couleur);
    }
  }

  private async offrir(couleur: Couleur) {
    const pair = this.ouvrir(couleur, true);
    try {
      await pair.connexion.setLocalDescription(await pair.connexion.createOffer());
      this.signaler(couleur, { type: 'offre', sdp: pair.connexion.localDescription!.sdp });
      for (const candidat of pair.candidatsLocaux ?? []) this.signaler(couleur, { type: 'candidat', candidat });
      pair.candidatsLocaux = null;
    } catch {
      this.abandonner(couleur, pair);
    }
  }

  private async recevoir({ couleur, signal }: MessageVoix) {
    if (!this.actif()) return;
    if (signal.type === 'offre') {
      // Une nouvelle offre remplace l'ancienne liaison (l'autre joueur s'est reconnecté).
      this.fermer(couleur);
      const pair = this.ouvrir(couleur, false);
      try {
        await pair.connexion.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        await this.ajouterCandidatsEnAttente(pair);
        await pair.connexion.setLocalDescription(await pair.connexion.createAnswer());
        this.signaler(couleur, { type: 'reponse', sdp: pair.connexion.localDescription!.sdp });
      } catch {
        this.abandonner(couleur, pair);
      }
      return;
    }

    const pair = this.pairs.get(couleur);
    if (!pair) return;
    try {
      if (signal.type === 'reponse') {
        await pair.connexion.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        await this.ajouterCandidatsEnAttente(pair);
      } else if (pair.connexion.remoteDescription) {
        await pair.connexion.addIceCandidate(signal.candidat);
      } else {
        pair.candidatsEnAttente.push(signal.candidat);
      }
    } catch {
      // Un candidat refusé n'empêche pas les autres de fonctionner.
    }
  }

  private async ajouterCandidatsEnAttente(pair: Pair) {
    for (const candidat of pair.candidatsEnAttente.splice(0)) {
      await pair.connexion.addIceCandidate(candidat).catch(() => undefined);
    }
  }

  private ouvrir(couleur: Couleur, offreur: boolean): Pair {
    const connexion = new RTCPeerConnection({ iceServers: this.serveursIce });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.hidden = true;
    audio.muted = this.coupes().has(couleur);
    document.body.appendChild(audio);
    const pair: Pair = { connexion, audio, candidatsEnAttente: [], candidatsLocaux: offreur ? [] : null };
    this.pairs.set(couleur, pair);

    for (const piste of this.micro?.getAudioTracks() ?? []) connexion.addTrack(piste, this.micro!);
    connexion.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      const candidat = { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex };
      if (pair.candidatsLocaux) pair.candidatsLocaux.push(candidat);
      else this.signaler(couleur, { type: 'candidat', candidat });
    };
    connexion.ontrack = ({ streams }) => {
      const flux = streams[0];
      if (!flux || audio.srcObject === flux) return;
      audio.srcObject = flux;
      audio.play().catch(() => undefined);
      pair.analyseur = this.analyser(flux) ?? undefined;
    };
    connexion.onconnectionstatechange = () => {
      if (connexion.connectionState === 'failed') this.abandonner(couleur, pair);
    };
    return pair;
  }

  /** La liaison n'a pas pu s'établir : on n'insiste pas avec ce joueur. */
  private abandonner(couleur: Couleur, pair: Pair) {
    if (this.pairs.get(couleur) !== pair) return;
    this.fermer(couleur);
    this.injoignables.add(couleur);
  }

  private fermer(couleur: Couleur) {
    const pair = this.pairs.get(couleur);
    if (!pair) return;
    this.pairs.delete(couleur);
    pair.connexion.close();
    pair.audio.srcObject = null;
    pair.audio.remove();
  }

  private signaler(couleur: Couleur, signal: SignalVoix) {
    this.enLigne.envoyer(MESSAGES.voixSignal, { couleur, signal } satisfies MessageVoix);
  }

  private couperMicro() {
    this.micro?.getTracks().forEach((piste) => piste.stop());
    this.micro = null;
    this.analyseurMicro = null;
    if (this.minuterieParole) clearInterval(this.minuterieParole);
    this.minuterieParole = null;
    this.contexteAudio?.close().catch(() => undefined);
    this.contexteAudio = null;
    this.parlent.set(new Set());
  }

  /** Mesure le volume de chaque voix pour allumer la carte de celui qui parle. */
  private demarrerDetection() {
    try {
      this.contexteAudio = new AudioContext();
      this.contexteAudio.resume().catch(() => undefined);
    } catch {
      this.contexteAudio = null;
      return;
    }
    const echantillons = new Uint8Array(512);
    this.minuterieParole = setInterval(() => {
      const moi = this.enLigne.maCouleur();
      const parlent = new Set<Couleur>();
      if (moi && !this.muet() && this.analyseurMicro && volume(this.analyseurMicro, echantillons) > SEUIL_PAROLE) parlent.add(moi);
      for (const [couleur, pair] of this.pairs) {
        if (pair.analyseur && !pair.audio.muted && volume(pair.analyseur, echantillons) > SEUIL_PAROLE) parlent.add(couleur);
      }
      const avant = this.parlent();
      if (parlent.size !== avant.size || [...parlent].some((c) => !avant.has(c))) this.parlent.set(parlent);
    }, INTERVALLE_PAROLE);
  }

  private analyser(flux: MediaStream): AnalyserNode | null {
    if (!this.contexteAudio) return null;
    try {
      const analyseur = this.contexteAudio.createAnalyser();
      analyseur.fftSize = 512;
      this.contexteAudio.createMediaStreamSource(flux).connect(analyseur);
      return analyseur;
    } catch {
      return null;
    }
  }
}

/** Volume moyen (0 à 1) du son en cours. */
function volume(analyseur: AnalyserNode, echantillons: Uint8Array<ArrayBuffer>): number {
  analyseur.getByteTimeDomainData(echantillons);
  let somme = 0;
  for (const e of echantillons) somme += ((e - 128) / 128) ** 2;
  return Math.sqrt(somme / echantillons.length);
}
