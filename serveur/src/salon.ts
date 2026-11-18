import { randomUUID } from 'node:crypto';
import {
  ActionPartie,
  CHANCES_MAX,
  LONGUEUR_NOM_MAX,
  COULEURS,
  Couleur,
  EtatPartie,
  InfoSalon,
  MajPartie,
  choisirCoupBot,
  nomOrdi,
  cleCoup,
  coupsPossibles,
  creerPartie,
  disqualifier,
  jouer,
  joueurActif,
  joueursEnCourse,
  lancerDe,
  terminerPartie,
} from 'ludo-senegal-moteur';

/** Couleurs utilisées selon le nombre de joueurs. À 2, les joueurs sont face à face. */
export const PLACES_PAR_NOMBRE: Readonly<Record<number, Couleur[]>> = {
  2: ['ROUGE', 'JAUNE'],
  3: ['ROUGE', 'VERT', 'JAUNE'],
  4: [...COULEURS],
};

export { LONGUEUR_NOM_MAX };

export interface Participant {
  couleur: Couleur;
  nom: string;
  jeton: string;
  bot: boolean;
  connecte: boolean;
  /** Tours où le serveur a dû jouer à sa place, sur toute la partie. Au bout de CHANCES_MAX, il est disqualifié. */
  chancesPerdues: number;
  disqualifie: boolean;
  /** Le joueur a rejoint le chat vocal. */
  voix: boolean;
  /** Partie finie : le joueur a demandé la revanche. */
  revanche: boolean;
}

/** Qui doit agir maintenant : un bot, un humain (connecté ou non), ou personne. */
export type Attendu = 'BOT' | 'HUMAIN' | null;

export type Resultat<T = void> = { ok: true; valeur: T } | { ok: false; erreur: string };

const succes = <T>(valeur: T): Resultat<T> => ({ ok: true, valeur });
const echec = <T>(erreur: string): Resultat<T> => ({ ok: false, erreur });

export function nettoyerNom(nom: unknown): string | null {
  if (typeof nom !== 'string') return null;
  const propre = nom.replace(/\s+/g, ' ').trim().slice(0, LONGUEUR_NOM_MAX);
  return propre.length >= 2 ? propre : null;
}

/**
 * Un salon et sa partie. Toute la logique est ici, sans réseau ni minuterie,
 * pour pouvoir la tester directement. Le serveur tire les dés, jamais le client.
 */
export class Salon {
  readonly places: Couleur[];
  readonly participants: Participant[] = [];
  hote: Couleur | null = null;
  etat: EtatPartie | null = null;
  derniereAction: ActionPartie = null;
  derniereActivite = Date.now();
  /** Vrai si le serveur a dû jouer à la place du joueur pendant le tour en cours. */
  private remplaceCeTour = false;

  /** Le serveur joue déjà ce tour à la place du joueur absent : il peut enchaîner la suite sans attendre. */
  get joueALaPlace(): boolean {
    return this.remplaceCeTour;
  }
  /** Couleur disqualifiée par la dernière action, s'il y en a une. */
  private exclu: Couleur | null = null;

  constructor(
    readonly code: string,
    nombreJoueurs: number,
    private readonly tirage: (etat: EtatPartie) => number,
  ) {
    const places = PLACES_PAR_NOMBRE[nombreJoueurs];
    if (!places) throw new Error('Nombre de joueurs invalide');
    this.places = places;
  }

  get demarre(): boolean {
    return this.etat !== null;
  }

  /** Plus aucun humain ne peut jouer : la partie n'a plus de raison d'exister. */
  get abandonne(): boolean {
    return this.participants.every((p) => p.bot || p.disqualifie);
  }

  get vide(): boolean {
    return this.participants.every((p) => p.bot || !p.connecte);
  }

  participant(couleur: Couleur): Participant | undefined {
    return this.participants.find((p) => p.couleur === couleur);
  }

  ajouter(nom: string): Resultat<Participant> {
    if (this.demarre) return echec('La partie a déjà commencé.');
    const libre = this.places.find((c) => !this.participant(c));
    if (!libre) return echec('Le salon est complet.');
    const participant: Participant = { couleur: libre, nom, jeton: randomUUID(), bot: false, connecte: true, chancesPerdues: 0, disqualifie: false, voix: false, revanche: false };
    this.participants.push(participant);
    this.hote ??= libre;
    this.toucher();
    return succes(participant);
  }

  /** Retrouve un joueur grâce à son jeton, après une coupure. */
  reprendre(jeton: string): Participant | null {
    const participant = this.participants.find((p) => !p.bot && !p.disqualifie && p.jeton === jeton);
    if (!participant) return null;
    participant.connecte = true;
    this.toucher();
    return participant;
  }

  deconnecter(couleur: Couleur) {
    const participant = this.participant(couleur);
    if (participant) {
      participant.connecte = false;
      participant.voix = false;
      participant.revanche = false;
    }
    this.lancerRevancheSiPrete();
  }

  /** Rejoint ou quitte le chat vocal. Renvoie vrai si quelque chose a changé. */
  changerVoix(couleur: Couleur, actif: boolean): boolean {
    const participant = this.participant(couleur);
    if (!participant || participant.bot || participant.disqualifie || participant.voix === actif) return false;
    participant.voix = actif;
    return true;
  }

  /** Vrai si les deux joueurs sont dans le chat vocal : eux seuls peuvent échanger des signaux. */
  enVoixEnsemble(a: Couleur, b: Couleur): boolean {
    return a !== b && this.participant(a)?.voix === true && this.participant(b)?.voix === true;
  }

  /** Vrai si ce jeton est celui d'un joueur qui a quitté la partie ou en a été disqualifié. */
  aQuitte(jeton: string): boolean {
    return this.demarre && this.participants.some((p) => p.disqualifie && p.jeton === jeton);
  }

  /**
   * Avant le départ, le joueur libère sa place. Pendant la partie, il est disqualifié :
   * ses pions quittent le plateau, il est classé dernier et son jeton ne permet plus de revenir.
   * Une fois la partie finie, ou ses pions tous arrivés, il s'en va simplement.
   */
  quitter(couleur: Couleur) {
    const participant = this.participant(couleur);
    if (!participant) return;
    participant.voix = false;
    participant.revanche = false;
    if (this.etat && !joueursEnCourse(this.etat).includes(couleur)) {
      participant.connecte = false;
    } else if (this.demarre) {
      this.disqualifierParticipant(participant);
    } else {
      this.participants.splice(this.participants.indexOf(participant), 1);
    }
    if (this.hote === couleur) {
      this.hote = this.participants.find((p) => !p.bot && p.connecte)?.couleur ?? null;
    }
    this.lancerRevancheSiPrete();
    this.toucher();
  }

  /** Partie finie : le joueur demande la revanche. Elle démarre quand tous les joueurs présents l'ont demandée. */
  demanderRevanche(par: Couleur): Resultat {
    if (this.etat?.phase !== 'TERMINEE') return echec('La partie n’est pas terminée.');
    const participant = this.participant(par);
    if (!participant || participant.bot || participant.disqualifie || !participant.connecte) return echec('Tu ne fais plus partie de ce salon.');
    participant.revanche = true;
    this.lancerRevancheSiPrete();
    this.toucher();
    return succes(undefined);
  }

  /**
   * Relance une partie avec les mêmes places si tous les humains encore là ont demandé la revanche.
   * La place d'un joueur parti est prise par un bot ; chances et disqualifications repartent de zéro.
   */
  private lancerRevancheSiPrete() {
    if (this.etat?.phase !== 'TERMINEE') return;
    const presents = this.participants.filter((p) => !p.bot && p.connecte && !p.disqualifie);
    if (presents.length === 0 || !presents.every((p) => p.revanche)) return;
    for (const participant of this.participants) {
      if (!participant.bot && !presents.includes(participant)) {
        Object.assign(participant, { nom: this.nomNouvelOrdi(), jeton: randomUUID(), bot: true, voix: false });
      }
      Object.assign(participant, { connecte: true, chancesPerdues: 0, disqualifie: false, revanche: false });
    }
    this.etat = creerPartie(this.places.filter((c) => this.participant(c)));
    this.derniereAction = null;
    this.remplaceCeTour = false;
  }

  /** Les ordis sont numérotés dans l'ordre où ils prennent une place : Ordi 1, Ordi 2, Ordi 3. */
  private nomNouvelOrdi(): string {
    return nomOrdi(this.participants.filter((p) => p.bot).length + 1);
  }

  /** Les phrases rapides sont réservées aux joueurs humains encore dans le salon. */
  peutParler(couleur: Couleur): boolean {
    const participant = this.participant(couleur);
    return this.demarre && !!participant && !participant.bot && !participant.disqualifie;
  }

  demarrer(par: Couleur, completerAvecBots: boolean): Resultat {
    if (this.demarre) return echec('La partie a déjà commencé.');
    if (par !== this.hote) return echec('Seul l’hôte peut démarrer la partie.');
    if (completerAvecBots) {
      for (const couleur of this.places) {
        if (!this.participant(couleur)) {
          this.participants.push({ couleur, nom: this.nomNouvelOrdi(), jeton: randomUUID(), bot: true, connecte: true, chancesPerdues: 0, disqualifie: false, voix: false, revanche: false });
        }
      }
    }
    const couleurs = this.places.filter((c) => this.participant(c));
    if (couleurs.length < 2) return echec('Il faut au moins deux joueurs.');
    this.etat = creerPartie(couleurs);
    this.derniereAction = null;
    this.toucher();
    return succes(undefined);
  }

  private disqualifierParticipant(participant: Participant) {
    participant.connecte = false;
    participant.voix = false;
    participant.disqualifie = true;
    if (!this.etat) return;
    this.etat = disqualifier(this.etat, participant.couleur);
    this.derniereAction = null;
    this.arreterSansHumain();
  }

  /** Quand plus aucun humain n'est en course, les bots ne jouent pas la fin pour rien. */
  private arreterSansHumain() {
    if (!this.etat || this.etat.phase === 'TERMINEE') return;
    const humainEnCourse = joueursEnCourse(this.etat).some((c) => !this.participant(c)?.bot);
    if (!humainEnCourse) this.etat = terminerPartie(this.etat);
  }

  lancer(par: Couleur): Resultat {
    return this.lancerPour(par, false);
  }

  jouer(par: Couleur, cle: string): Resultat {
    return this.jouerPour(par, cle, false);
  }

  attendu(): Attendu {
    if (!this.etat || this.etat.phase === 'TERMINEE') return null;
    const participant = this.participant(joueurActif(this.etat));
    return !participant || participant.bot ? 'BOT' : 'HUMAIN';
  }

  /** Fait jouer le bot dont c'est le tour. */
  jouerAutomatiquement(): void {
    if (this.attendu() === 'BOT') this.agirALaPlace();
  }

  /**
   * Le joueur humain dont c'est le tour a laissé passer son délai : le serveur agit à sa place.
   * Renvoie sa couleur s'il vient d'être disqualifié pour inactivité.
   */
  expirer(): Couleur | null {
    if (this.attendu() !== 'HUMAIN') return null;
    return this.agirALaPlace();
  }

  private agirALaPlace(): Couleur | null {
    const couleur = joueurActif(this.etat!);
    if (this.etat!.phase === 'LANCER') return this.lancerPour(couleur, true).ok ? this.exclu : null;
    const coup = choisirCoupBot(this.etat!);
    return coup && this.jouerPour(couleur, cleCoup(coup), true).ok ? this.exclu : null;
  }

  private lancerPour(par: Couleur, automatique: boolean): Resultat {
    const verification = this.verifierTour(par, 'LANCER');
    if (!verification.ok) return verification;
    const valeur = this.tirage(this.etat!);
    this.etat = lancerDe(this.etat!, valeur);
    this.derniereAction = { type: 'LANCER', valeur };
    this.apresAction(par, automatique);
    return succes(undefined);
  }

  private jouerPour(par: Couleur, cle: string, automatique: boolean): Resultat {
    const verification = this.verifierTour(par, 'JOUER');
    if (!verification.ok) return verification;
    const coup = coupsPossibles(this.etat!).find((c) => cleCoup(c) === cle);
    if (!coup) return echec('Coup interdit.');
    this.etat = jouer(this.etat!, coup);
    this.derniereAction = { type: 'COUP', coup };
    this.apresAction(par, automatique);
    return succes(undefined);
  }

  /**
   * Chaque tour où le serveur a dû lancer ou choisir à la place du joueur lui coûte une chance.
   * Au bout de CHANCES_MAX, il est disqualifié.
   */
  private apresAction(par: Couleur, automatique: boolean) {
    this.toucher();
    this.exclu = null;
    if (automatique) this.remplaceCeTour = true;
    const tourFini = this.etat!.phase === 'TERMINEE' || joueurActif(this.etat!) !== par;
    if (!tourFini) return;

    const participant = this.participant(par);
    if (participant && !participant.bot && this.remplaceCeTour) {
      participant.chancesPerdues++;
      if (participant.chancesPerdues >= CHANCES_MAX && joueursEnCourse(this.etat!).includes(par)) {
        const action = this.derniereAction;
        this.disqualifierParticipant(participant);
        // Le dernier coup joué pour lui reste à animer chez les autres.
        this.derniereAction = action;
        this.exclu = par;
      }
    }
    this.remplaceCeTour = false;
    this.arreterSansHumain();
  }

  info(): InfoSalon {
    return {
      code: this.code,
      places: this.places,
      joueurs: this.participants.map(({ couleur, nom, connecte, bot, chancesPerdues, disqualifie, voix, revanche }) => ({
        couleur,
        nom,
        connecte,
        bot,
        chancesPerdues,
        disqualifie,
        voix,
        revanche,
      })),
      hote: this.hote ?? this.places[0],
      demarre: this.demarre,
    };
  }

  maj(delai: MajPartie['delai'] = null): MajPartie | null {
    return this.etat ? { etat: this.etat, action: this.derniereAction, delai } : null;
  }

  private verifierTour(par: Couleur, phase: 'LANCER' | 'JOUER'): Resultat {
    if (!this.etat) return echec('La partie n’a pas commencé.');
    if (this.etat.phase === 'TERMINEE') return echec('La partie est terminée.');
    if (joueurActif(this.etat) !== par) return echec('Ce n’est pas ton tour.');
    if (this.etat.phase !== phase) return echec(phase === 'LANCER' ? 'Il faut jouer un pion.' : 'Il faut lancer le dé.');
    return succes(undefined);
  }

  private toucher() {
    this.derniereActivite = Date.now();
  }
}
