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

export type TypeEvenement = 'SIX_PERDUS' | 'DES_PERDUS' | 'VICTOIRE';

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
  gagnant: Couleur | null;
  evenement: Evenement | null;
}
