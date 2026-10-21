import type { Coup, Couleur, EtatPartie } from './types.js';

/**
 * Messages échangés entre l'application et le serveur de parties en ligne.
 * Uniquement des types : le moteur reste sans code réseau.
 */

/** Tours qu'un joueur peut laisser jouer par le serveur avant d'être disqualifié. */
export const CHANCES_MAX = 4;

export interface JoueurSalon {
  couleur: Couleur;
  nom: string;
  connecte: boolean;
  bot: boolean;
  /** Tours où le serveur a dû jouer à sa place, sur toute la partie. */
  chancesPerdues: number;
  disqualifie: boolean;
}

export interface InfoSalon {
  code: string;
  /** Couleurs prévues pour la partie, dans l'ordre de jeu. */
  places: Couleur[];
  joueurs: JoueurSalon[];
  hote: Couleur;
  demarre: boolean;
}

export type ActionPartie = { type: 'LANCER'; valeur: number } | { type: 'COUP'; coup: Coup } | null;

export interface MajPartie {
  etat: EtatPartie;
  /** Dernière action jouée, pour l'animer. Null après une reconnexion. */
  action: ActionPartie;
  /**
   * Temps laissé au joueur humain dont c'est le tour (ms) avant que le serveur joue à sa place,
   * et durée totale de ce délai. Null si c'est à un bot ou si la partie est finie.
   */
  delai: { restant: number; total: number } | null;
}

/** Envoyé au joueur disqualifié après trop de tours sans jouer. */
export interface AvisExclusion {
  message: string;
}

export interface DemandeCreation {
  nom: string;
  nombreJoueurs: number;
}

export interface DemandeRejoindre {
  code: string;
  nom: string;
  /** Jeton reçu à la première entrée, pour reprendre sa place après une coupure. */
  jeton?: string;
}

export interface DemandeDemarrage {
  /** Remplace les places vides par des bots. */
  completerAvecBots: boolean;
}

export interface DemandeJouer {
  cle: string;
}

export type ReponseEntree =
  | { ok: true; code: string; couleur: Couleur; jeton: string }
  | { ok: false; erreur: string };

export type ReponseSimple = { ok: true } | { ok: false; erreur: string };

/** Noms des évènements Socket.IO. */
export const MESSAGES = {
  creer: 'salon:creer',
  rejoindre: 'salon:rejoindre',
  demarrer: 'salon:demarrer',
  quitter: 'salon:quitter',
  majSalon: 'salon:maj',
  lancer: 'partie:lancer',
  jouer: 'partie:jouer',
  majPartie: 'partie:maj',
  exclu: 'partie:exclu',
} as const;
