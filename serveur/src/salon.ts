import { randomUUID } from 'node:crypto';
import {
  ActionPartie,
  COULEURS,
  Couleur,
  EtatPartie,
  InfoSalon,
  MajPartie,
  choisirCoupBot,
  cleCoup,
  coupsPossibles,
  creerPartie,
  jouer,
  joueurActif,
  lancerDe,
} from 'ludo-senegal-moteur';

/** Couleurs utilisées selon le nombre de joueurs. À 2, les joueurs sont face à face. */
export const PLACES_PAR_NOMBRE: Readonly<Record<number, Couleur[]>> = {
  2: ['ROUGE', 'JAUNE'],
  3: ['ROUGE', 'VERT', 'JAUNE'],
  4: [...COULEURS],
};

export const LONGUEUR_NOM_MAX = 16;

/** Après ce nombre de tours de suite sans rien faire, le joueur est retiré de la partie. */
export const TOURS_INACTIFS_MAX = 3;

export interface Participant {
  couleur: Couleur;
  nom: string;
  jeton: string;
  bot: boolean;
  connecte: boolean;
  /** Tours de suite où le serveur a dû tout jouer à sa place. */
  toursInactifs: number;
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
  /** Ce qui s'est passé pendant le tour en cours, pour compter les tours sans action. */
  private aAgiCeTour = false;
  private remplaceCeTour = false;
  /** Couleur retirée par la dernière action, s'il y en a une. */
  private exclu: Couleur | null = null;

  constructor(
    readonly code: string,
    nombreJoueurs: number,
    private readonly tirage: () => number,
  ) {
    const places = PLACES_PAR_NOMBRE[nombreJoueurs];
    if (!places) throw new Error('Nombre de joueurs invalide');
    this.places = places;
  }

  get demarre(): boolean {
    return this.etat !== null;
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
    const participant: Participant = { couleur: libre, nom, jeton: randomUUID(), bot: false, connecte: true, toursInactifs: 0 };
    this.participants.push(participant);
    this.hote ??= libre;
    this.toucher();
    return succes(participant);
  }

  /** Retrouve un joueur grâce à son jeton, après une coupure. */
  reprendre(jeton: string): Participant | null {
    const participant = this.participants.find((p) => !p.bot && p.jeton === jeton);
    if (!participant) return null;
    participant.connecte = true;
    this.toucher();
    return participant;
  }

  deconnecter(couleur: Couleur) {
    const participant = this.participant(couleur);
    if (participant) participant.connecte = false;
  }

  /** Vrai si ce jeton est celui d'un joueur qui a quitté la partie ou en a été retiré. */
  aQuitte(jeton: string): boolean {
    return this.demarre && this.participants.some((p) => p.bot && p.jeton === jeton);
  }

  /**
   * Avant le départ, le joueur libère sa place. Pendant la partie, un bot le remplace
   * pour de bon : son jeton ne permet plus de revenir.
   */
  quitter(couleur: Couleur) {
    const participant = this.participant(couleur);
    if (!participant) return;
    if (this.demarre) {
      participant.connecte = false;
      participant.bot = true;
      participant.nom = `${participant.nom} (bot)`;
    } else {
      this.participants.splice(this.participants.indexOf(participant), 1);
    }
    if (this.hote === couleur) {
      this.hote = this.participants.find((p) => !p.bot && p.connecte)?.couleur ?? null;
    }
    this.toucher();
  }

  demarrer(par: Couleur, completerAvecBots: boolean): Resultat {
    if (this.demarre) return echec('La partie a déjà commencé.');
    if (par !== this.hote) return echec('Seul l’hôte peut démarrer la partie.');
    if (completerAvecBots) {
      for (const couleur of this.places) {
        if (!this.participant(couleur)) {
          this.participants.push({ couleur, nom: `Bot ${couleur.toLowerCase()}`, jeton: randomUUID(), bot: true, connecte: true, toursInactifs: 0 });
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
   * Renvoie sa couleur s'il vient d'être retiré de la partie pour inactivité.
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
    const valeur = this.tirage();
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

  /** Compte les tours sans action : au bout de TOURS_INACTIFS_MAX, le joueur est retiré. */
  private apresAction(par: Couleur, automatique: boolean) {
    this.toucher();
    this.exclu = null;
    if (automatique) this.remplaceCeTour = true;
    else this.aAgiCeTour = true;
    const tourFini = this.etat!.phase === 'TERMINEE' || joueurActif(this.etat!) !== par;
    if (!tourFini) return;

    const participant = this.participant(par);
    if (participant && !participant.bot) {
      if (this.aAgiCeTour) participant.toursInactifs = 0;
      else if (this.remplaceCeTour) participant.toursInactifs++;
      if (participant.toursInactifs >= TOURS_INACTIFS_MAX && this.etat!.phase !== 'TERMINEE') {
        this.quitter(par);
        this.exclu = par;
      }
    }
    this.aAgiCeTour = false;
    this.remplaceCeTour = false;
  }

  info(): InfoSalon {
    return {
      code: this.code,
      places: this.places,
      joueurs: this.participants.map(({ couleur, nom, connecte, bot }) => ({ couleur, nom, connecte, bot })),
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
