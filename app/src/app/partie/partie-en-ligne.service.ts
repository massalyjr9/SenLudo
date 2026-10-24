import { Injectable, computed, inject, signal } from '@angular/core';
import {
  AvisExclusion,
  Coup,
  Couleur,
  DemandeCreation,
  DemandeDemarrage,
  DemandeRecherche,
  DemandeRejoindre,
  EtatPartie,
  InfoRecherche,
  InfoSalon,
  MESSAGES,
  MajPartie,
  MessagePhrase,
  PHRASES_RAPIDES,
  PartieTrouvee,
  ReponseEntree,
  ReponseServeursIce,
  ReponseSimple,
  ServeurIce,
  classementFinal,
  cleCoup,
} from 'ludo-senegal-moteur';
import { Socket, io } from 'socket.io-client';
import { environment } from '../../environments/environment';
import { PosthogService } from '../partage/posthog.service';
import { StatistiquesService } from '../partage/statistiques.service';
import { ControleurPartie } from './controleur-partie';

const CLE_SESSION = 'ludo-senegal.session-en-ligne';
const DELAI_REPONSE = 8000;
/** Un serveur endormi (hébergement gratuit) peut mettre jusqu'à une minute à se réveiller. */
const DELAI_REVEIL = 75000;
/** Durée d'affichage d'une phrase rapide sur la carte du joueur. */
const DUREE_PHRASE = 3000;

interface Session {
  code: string;
  jeton: string;
  nom: string;
}

/** Partie en ligne : le serveur lance le dé et valide les coups, l'app affiche et anime. */
@Injectable({ providedIn: 'root' })
export class PartieEnLigneService extends ControleurPartie {
  readonly salon = signal<InfoSalon | null>(null);
  readonly maCouleur = signal<Couleur | null>(null);
  readonly connecte = signal(false);
  /** Heure locale (ms) à laquelle le serveur jouera à la place du joueur actif, et durée du délai. */
  readonly delai = signal<{ echeance: number; total: number } | null>(null);
  /** Partie rapide : joueurs en file d'attente, ou null si on ne cherche pas. */
  readonly recherche = signal<InfoRecherche | null>(null);
  /** Dernière phrase rapide de chaque joueur, le temps de l'afficher. */
  readonly phrases = signal<Partial<Record<Couleur, string>>>({});
  /** Message reçu quand le serveur nous a disqualifiés pour inactivité. */
  readonly exclusion = signal<string | null>(null);
  readonly couleursLocales = computed(() => {
    const couleur = this.maCouleur();
    return couleur ? [couleur] : [];
  });
  readonly suisHote = computed(() => {
    const salon = this.salon();
    return salon !== null && salon.hote === this.maCouleur();
  });

  private socket: Socket | null = null;
  private dernierEtatRecu: EtatPartie | null = null;
  private readonly posthog = inject(PosthogService);
  private readonly statistiques = inject(StatistiquesService);
  /** Heure à laquelle on a vu la partie démarrer, pour sa durée. */
  private debut: number | null = null;
  /** Nom utilisé pour la partie rapide, pour reprendre la recherche après une coupure. */
  private nomRecherche: string | null = null;
  private readonly minuteriesPhrases = new Map<Couleur, ReturnType<typeof setTimeout>>();
  /** Une partie rapide vient d'être trouvée : la prochaine mise à jour du salon est son départ. */
  private partieRapideTrouvee = false;

  async creer(nom: string, nombreJoueurs: number): Promise<string | null> {
    const demande: DemandeCreation = { nom, nombreJoueurs };
    const erreur = this.entrer(await this.demander<ReponseEntree>(MESSAGES.creer, demande), nom);
    if (!erreur) this.statistiques.envoyer('salon_cree', { joueurs: nombreJoueurs });
    return erreur;
  }

  async rejoindre(code: string, nom: string): Promise<string | null> {
    const session = lireSession();
    const demande: DemandeRejoindre = {
      code: code.trim().toUpperCase(),
      nom,
      jeton: session?.code === code.trim().toUpperCase() ? session.jeton : undefined,
    };
    const erreur = this.entrer(await this.demander<ReponseEntree>(MESSAGES.rejoindre, demande), nom);
    if (!erreur) this.statistiques.envoyer(demande.jeton ? 'salon_repris' : 'salon_rejoint');
    return erreur;
  }

  /** Partie rapide : attend d'autres joueurs, la partie démarre seule quand ils sont assez. */
  async chercherPartie(nom: string): Promise<string | null> {
    const demande: DemandeRecherche = { nom };
    const reponse = await this.demander<ReponseSimple>(MESSAGES.chercher, demande);
    if (!reponse.ok) return reponse.erreur;
    this.nomRecherche = nom;
    this.recherche.update((info) => info ?? { enAttente: 1, taille: 4 });
    this.statistiques.envoyer('recherche_lancee');
    return null;
  }

  annulerRecherche() {
    if (!this.recherche()) return;
    this.socket?.emit(MESSAGES.annulerRecherche);
    this.recherche.set(null);
    this.nomRecherche = null;
    this.statistiques.envoyer('recherche_annulee');
  }

  /** Reprend la dernière session après une fermeture de l'app ou une coupure réseau. */
  async reprendre(): Promise<boolean> {
    const session = lireSession();
    if (!session) return false;
    return (await this.rejoindre(session.code, session.nom)) === null;
  }

  sessionEnregistree(): Session | null {
    return lireSession();
  }

  async demarrer(completerAvecBots: boolean): Promise<string | null> {
    const demande: DemandeDemarrage = { completerAvecBots };
    const humains = this.salon()?.joueurs.length ?? 0;
    const reponse = await this.demander<ReponseSimple>(MESSAGES.demarrer, demande);
    if (!reponse.ok) return reponse.erreur;
    // Envoyé par l'hôte seul : une partie en ligne n'est comptée qu'une fois.
    const joueurs = completerAvecBots ? (this.salon()?.places.length ?? humains) : humains;
    this.posthog.logInfo('online game started', {
      game_mode: 'online',
      player_count: joueurs,
      bot_count: joueurs - humains,
    });
    this.statistiques.envoyer('partie_commencee', { mode: 'en_ligne', joueurs, humains, ordis: joueurs - humains });
    return null;
  }

  /** Quitte le salon pour de bon : pendant la partie, un bot prend la place et on ne peut plus revenir. */
  quitter() {
    if (this.etat() && this.etat()!.phase !== 'TERMINEE') this.statistiques.envoyer('partie_abandonnee', { mode: 'en_ligne' });
    this.socket?.emit(MESSAGES.quitter);
    this.oublier();
  }

  private oublier() {
    this.annulerRecherche();
    effacerSession();
    this.salon.set(null);
    this.maCouleur.set(null);
    this.etat.set(null);
    this.delai.set(null);
    this.dernierEtatRecu = null;
  }

  /** Partie finie : demande la revanche. Elle démarre quand tous les joueurs présents l'ont demandée. */
  async demanderRevanche(): Promise<string | null> {
    const reponse = await this.demander<ReponseSimple>(MESSAGES.revanche, {});
    if (!reponse.ok) return reponse.erreur;
    this.statistiques.envoyer('revanche_demandee');
    return null;
  }

  envoyerPhrase(indice: number) {
    this.socket?.emit(MESSAGES.phrase, { indice });
    this.statistiques.envoyer('phrase_envoyee', { indice });
  }

  lancer() {
    if (this.peutAgir() && this.etat()?.phase === 'LANCER') this.socket?.emit(MESSAGES.lancer);
  }

  jouer(coup: Coup) {
    if (this.peutAgir() && this.etat()?.phase === 'JOUER') this.socket?.emit(MESSAGES.jouer, { cle: cleCoup(coup) });
  }

  protected override surFinDePartie(etat: EtatPartie) {
    const couleur = this.maCouleur();
    if (!couleur) return;
    // Chaque joueur envoie sa propre place ; le nombre de parties se lit sur « partie_commencee ».
    this.statistiques.envoyer('partie_terminee', {
      mode: 'en_ligne',
      joueurs: etat.joueurs.length,
      ma_place: classementFinal(etat).indexOf(couleur) + 1,
      disqualifies: etat.disqualifies.length,
      ...(this.debut ? { duree_minutes: Math.round((Date.now() - this.debut) / 60000) } : {}),
    });
  }

  /** Envoie un message sans attendre de réponse (utilisé par le chat vocal). */
  envoyer(message: string, donnees: unknown) {
    this.socket?.emit(message, donnees);
  }

  /** Serveurs relais (TURN) du chat vocal, avec des identifiants temporaires. Liste vide en cas d'échec. */
  async serveursIce(): Promise<ServeurIce[]> {
    if (!this.socket?.connected) return [];
    try {
      const reponse = (await this.socket.timeout(DELAI_REPONSE).emitWithAck(MESSAGES.voixServeurs, {})) as ReponseServeursIce;
      return Array.isArray(reponse?.serveurs) ? reponse.serveurs : [];
    } catch {
      return [];
    }
  }

  /** Écoute un message du serveur (utilisé par le chat vocal). */
  ecouter<T>(message: string, ecouteur: (donnees: T) => void) {
    this.connexion().on(message, ecouteur);
  }

  private entrer(reponse: ReponseEntree, nom: string): string | null {
    if (!reponse.ok) return reponse.erreur;
    this.maCouleur.set(reponse.couleur);
    ecrireSession({ code: reponse.code, jeton: reponse.jeton, nom });
    return null;
  }

  /** Ouvre la connexion dès l'arrivée sur l'écran en ligne, pour réveiller le serveur au plus tôt. */
  preparer() {
    this.connexion();
  }

  private async attendreConnexion(socket: Socket): Promise<boolean> {
    if (socket.connected) return true;
    return new Promise<boolean>((resoudre) => {
      const minuterie = setTimeout(() => resoudre(false), DELAI_REVEIL);
      socket.once('connect', () => {
        clearTimeout(minuterie);
        resoudre(true);
      });
    });
  }

  private async demander<T extends { ok: boolean }>(message: string, donnees: unknown): Promise<T> {
    const socket = this.connexion();
    if (!(await this.attendreConnexion(socket))) {
      this.posthog.logWarn('online server connection timed out');
      return { ok: false, erreur: 'Impossible de joindre le serveur. Vérifie ta connexion.' } as unknown as T;
    }
    try {
      return (await socket.timeout(DELAI_REPONSE).emitWithAck(message, donnees)) as T;
    } catch {
      this.posthog.logWarn('online server request failed');
      return { ok: false, erreur: 'Le serveur ne répond pas. Vérifie ta connexion.' } as unknown as T;
    }
  }

  private connexion(): Socket {
    if (this.socket) return this.socket;
    const socket = io(environment.serveurUrl, { transports: ['websocket'] });
    this.socket = socket;

    let connexions = 0;
    socket.on('connect', () => {
      connexions++;
      this.connecte.set(true);
      // Après une coupure, on reprend sa place avec le jeton.
      if (connexions > 1 && this.maCouleur()) this.reprendre();
      else if (connexions > 1 && this.recherche() && this.nomRecherche) {
        this.socket?.emit(MESSAGES.chercher, { nom: this.nomRecherche } satisfies DemandeRecherche);
      }
    });
    socket.on('disconnect', () => this.connecte.set(false));

    socket.on(MESSAGES.majSalon, (salon: InfoSalon) => {
      // Durée connue seulement si on a vu la partie démarrer (pas après une reconnexion).
      const precedent = this.salon();
      if (salon.demarre && ((precedent && !precedent.demarre) || this.partieRapideTrouvee)) this.debut = Date.now();
      else if (!precedent) this.debut = null;
      this.partieRapideTrouvee = false;
      this.salon.set(salon);
      this.joueurs.set(
        salon.joueurs.map((j) => ({
          couleur: j.couleur,
          nom: j.nom,
          type: j.bot ? 'BOT' : 'DISTANT',
          connecte: j.connecte,
          chancesPerdues: j.chancesPerdues,
          disqualifie: j.disqualifie,
          voix: j.voix,
          revanche: j.revanche,
        })),
      );
    });

    socket.on(MESSAGES.majPartie, (maj: MajPartie) => {
      const avant = this.dernierEtatRecu;
      // Revanche : une nouvelle partie succède à celle qui était finie.
      if (avant?.phase === 'TERMINEE' && maj.etat.phase !== 'TERMINEE') {
        this.debut = Date.now();
        this.statistiques.envoyer('revanche_lancee', { joueurs: maj.etat.joueurs.length });
      }
      this.dernierEtatRecu = maj.etat;
      this.delai.set(maj.delai ? { echeance: Date.now() + maj.delai.restant, total: maj.delai.total } : null);
      if (maj.action?.type === 'LANCER') this.afficherLancer(maj.action.valeur, maj.etat);
      else if (maj.action?.type === 'COUP' && avant) this.afficherCoup(avant, maj.action.coup, maj.etat);
      else this.afficherEtat(maj.etat);
    });

    socket.on(MESSAGES.majRecherche, (info: InfoRecherche) => {
      if (this.recherche()) this.recherche.set(info);
    });

    // Arrive juste avant le salon et la partie : on prend sa place comme après « Rejoindre ».
    socket.on(MESSAGES.partieTrouvee, (partie: PartieTrouvee) => {
      const nom = this.nomRecherche ?? '';
      this.recherche.set(null);
      this.nomRecherche = null;
      this.partieRapideTrouvee = true;
      this.maCouleur.set(partie.couleur);
      ecrireSession({ code: partie.code, jeton: partie.jeton, nom });
      this.statistiques.envoyer('partie_trouvee', { humains: partie.humains });
      if (!partie.hote) return;
      // Envoyé par un seul joueur : une partie n'est comptée qu'une fois.
      this.posthog.logInfo('online game started', { game_mode: 'quick', player_count: 4, bot_count: 4 - partie.humains });
      this.statistiques.envoyer('partie_commencee', { mode: 'en_ligne', rapide: true, joueurs: 4, humains: partie.humains, ordis: 4 - partie.humains });
    });

    socket.on(MESSAGES.phrase, (message: MessagePhrase) => {
      const texte = PHRASES_RAPIDES[message?.indice];
      if (!texte) return;
      const couleur = message.couleur;
      this.phrases.update((phrases) => ({ ...phrases, [couleur]: texte }));
      // Une nouvelle phrase du même joueur remplace la précédente et repart pour toute la durée.
      clearTimeout(this.minuteriesPhrases.get(couleur));
      this.minuteriesPhrases.set(
        couleur,
        setTimeout(() => this.phrases.update(({ [couleur]: _retiree, ...reste }) => reste), DUREE_PHRASE),
      );
    });

    socket.on(MESSAGES.exclu, (avis: AvisExclusion) => {
      this.statistiques.envoyer('joueur_disqualifie', { mode: 'en_ligne' });
      this.oublier();
      this.exclusion.set(avis.message);
    });

    return socket;
  }
}

function lireSession(): Session | null {
  try {
    const texte = localStorage.getItem(CLE_SESSION);
    return texte ? (JSON.parse(texte) as Session) : null;
  } catch {
    return null;
  }
}

function ecrireSession(session: Session) {
  try {
    localStorage.setItem(CLE_SESSION, JSON.stringify(session));
  } catch {
    // Sans stockage, on ne pourra simplement pas reprendre la partie.
  }
}

function effacerSession() {
  try {
    localStorage.removeItem(CLE_SESSION);
  } catch {
    // Rien à faire.
  }
}
