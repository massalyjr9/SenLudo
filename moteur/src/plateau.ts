import type { Couleur, Pion, Position } from './types.js';

export const COULEURS: readonly Couleur[] = ['ROUGE', 'VERT', 'JAUNE', 'BLEU'];

export const TAILLE_PISTE = 52;
export const LONGUEUR_MAISON = 5;
export const PIONS_PAR_JOUEUR = 4;
export const MAX_SIX = 6;
/**
 * Quand aucun pion n'est en jeu, chaque tour raté faute de 6 augmente la chance d'en faire un au tour
 * suivant : après TOURS_SANS_SIX_MAX tours ratés d'affilée, le 6 est garanti.
 */
export const TOURS_SANS_SIX_MAX = 3;

export const CASE_DEPART: Readonly<Record<Couleur, number>> = {
  ROUGE: 0,
  VERT: 13,
  JAUNE: 26,
  BLEU: 39,
};

export function caseDepart(couleur: Couleur): number {
  return CASE_DEPART[couleur];
}

export function entreeMaison(couleur: Couleur): number {
  return (CASE_DEPART[couleur] + 50) % TAILLE_PISTE;
}

/** Couleur dont la maison s'ouvre sur cette case de la piste, ou null. */
export function maisonOuverteSur(numeroCase: number): Couleur | null {
  return COULEURS.find((c) => entreeMaison(c) === numeroCase) ?? null;
}

/** Clé texte d'une case du plateau (piste ou maison), null pour les autres positions. */
export function cleCase(position: Position): string | null {
  switch (position.type) {
    case 'PISTE':
      return `P${position.case}`;
    case 'MAISON':
      return `M-${position.couleur}-${position.pas}`;
    default:
      return null;
  }
}

export function cleePosition(position: Position): string {
  switch (position.type) {
    case 'BASE':
      return 'BASE';
    case 'ARRIVE':
      return 'ARRIVE';
    case 'PRISONNIER':
      return `PRISONNIER-${position.chez}`;
    default:
      return cleCase(position)!;
  }
}

export function memePosition(a: Position, b: Position): boolean {
  return cleePosition(a) === cleePosition(b);
}

/**
 * Cases atteignables en un pas depuis une position, pour un pion de la couleur donnée.
 * Depuis l'entrée d'une maison, deux chemins : la piste ou le couloir.
 * Le centre n'est accessible que depuis sa propre maison.
 */
export function casesSuivantes(position: Position, couleurPion: Couleur): Position[] {
  if (position.type === 'PISTE') {
    const suivantes: Position[] = [{ type: 'PISTE', case: (position.case + 1) % TAILLE_PISTE }];
    const maison = maisonOuverteSur(position.case);
    if (maison) suivantes.push({ type: 'MAISON', couleur: maison, pas: 1 });
    return suivantes;
  }
  if (position.type === 'MAISON') {
    if (position.pas < LONGUEUR_MAISON) {
      return [{ type: 'MAISON', couleur: position.couleur, pas: position.pas + 1 }];
    }
    return position.couleur === couleurPion ? [{ type: 'ARRIVE' }] : [];
  }
  return [];
}

/** Case atteinte par un intrus qui recule d'une case dans une maison adverse. */
export function casePrecedenteIntrus(position: { type: 'MAISON'; couleur: Couleur; pas: number }): Position {
  if (position.pas > 1) return { type: 'MAISON', couleur: position.couleur, pas: position.pas - 1 };
  return { type: 'PISTE', case: entreeMaison(position.couleur) };
}

/** Nombre de cases déjà parcourues par un pion depuis sa case de départ (56 une fois arrivé). */
export function progression(pion: Pion): number {
  const position = pion.position;
  switch (position.type) {
    case 'PISTE':
      return (position.case - caseDepart(pion.couleur) + TAILLE_PISTE) % TAILLE_PISTE;
    case 'MAISON':
      return position.couleur === pion.couleur ? 50 + position.pas : 0;
    case 'ARRIVE':
      return 56;
    default:
      return 0;
  }
}
