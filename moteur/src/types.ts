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

export type TypeCoup = 'SORTIR' | 'LIBERER' | 'AVANCER' | 'RECULER' | 'ECRASER';

export interface Coup {
  type: TypeCoup;
  pionId: string;
  des: number[];
  destination: Position;
  captures: string[];
}

/** VICTOIRE : premier arrivé. CLASSE : un joueur suivant a fini sa course. */
export type TypeEvenement = 'SIX_PERDUS' | 'DES_PERDUS' | 'VICTOIRE' | 'CLASSE' | 'DISQUALIFIE';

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
  /** Premier joueur arrivé. */
  gagnant: Couleur | null;
  /** Joueurs qui ont fini leur course, dans l'ordre d'arrivée. */
  classement: Couleur[];
  /** Joueurs disqualifiés, dans l'ordre : ils sont classés derniers. */
  disqualifies: Couleur[];
  evenement: Evenement | null;
}
