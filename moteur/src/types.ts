export type Couleur = 'ROUGE' | 'VERT' | 'JAUNE' | 'BLEU';

export type Position =
  | { type: 'BASE' }
  | { type: 'PISTE'; case: number }
  | { type: 'MAISON'; couleur: Couleur; pas: number }
  | { type: 'ARRIVE' }
  | { type: 'PRISONNIER'; chez: Couleur };

export interface Pion {
  id: string;
  couleur: Couleur;
  position: Position;
}

export type Phase = 'LANCER' | 'JOUER' | 'TERMINEE';

/**
 * PASSER : renoncer aux valeurs restantes. Proposé seulement quand le seul coup possible
 * est d'entrer sans capturer dans la maison d'un adversaire (voir `coupsPossibles`).
 */
export type TypeCoup = 'SORTIR' | 'LIBERER' | 'AVANCER' | 'RECULER' | 'ECRASER' | 'PASSER';

export interface Coup {
  type: TypeCoup;
  pionId: string;
  des: number[];
  destination: Position;
  captures: string[];
}

/**
 * VICTOIRE : premier arrivé. CLASSE : un joueur suivant a fini sa course.
 * RELANCE : le joueur relance grâce à une capture ou à un pion arrivé au centre.
 */
export type TypeEvenement = 'SIX_PERDUS' | 'DES_PERDUS' | 'VICTOIRE' | 'CLASSE' | 'DISQUALIFIE' | 'RELANCE';

export interface Evenement {
  type: TypeEvenement;
  couleur: Couleur;
}

export interface EtatPartie {
  joueurs: Couleur[];
  pions: Pion[];
  tour: number;
  phase: Phase;
  des: number[];
  /** Relance gagnée ce tour-ci, à prendre une fois toutes les valeurs jouées. */
  relance: boolean;
  /** Tours ratés d'affilée faute de 6, par joueur, quand aucun de ses pions n'est en jeu. */
  toursSansSix: Partial<Record<Couleur, number>>;
  /** Premier joueur arrivé. */
  gagnant: Couleur | null;
  /** Joueurs qui ont fini leur course, dans l'ordre d'arrivée. */
  classement: Couleur[];
  /** Joueurs disqualifiés, dans l'ordre : ils sont classés derniers. */
  disqualifies: Couleur[];
  evenement: Evenement | null;
}
