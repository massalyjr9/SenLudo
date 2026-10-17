import { creerPartie } from '../src/moteur.js';
import type { Coup, Couleur, EtatPartie, Position } from '../src/types.js';

export const base = (): Position => ({ type: 'BASE' });
export const piste = (numero: number): Position => ({ type: 'PISTE', case: numero });
export const maison = (couleur: Couleur, pas: number): Position => ({ type: 'MAISON', couleur, pas });
export const arrive = (): Position => ({ type: 'ARRIVE' });
export const prisonnier = (chez: Couleur): Position => ({ type: 'PRISONNIER', chez });

/**
 * Construit une position de test : tous les pions en base sauf ceux précisés,
 * le joueur `actif` doit jouer les valeurs `des`.
 */
export function position(options: {
  joueurs?: Couleur[];
  pions?: Record<string, Position>;
  actif?: Couleur;
  des?: number[];
}): EtatPartie {
  const etat = creerPartie(options.joueurs ?? ['ROUGE', 'VERT']);
  const pions = etat.pions.map((p) => (options.pions?.[p.id] ? { ...p, position: options.pions[p.id] } : p));
  const tour = options.actif ? etat.joueurs.indexOf(options.actif) : 0;
  const des = options.des ?? [];
  return { ...etat, pions, tour, des, phase: des.length > 0 ? 'JOUER' : 'LANCER' };
}

export function positionDe(etat: EtatPartie, id: string): Position {
  return etat.pions.find((p) => p.id === id)!.position;
}

export function coupsDe(coups: Coup[], pionId: string): Coup[] {
  return coups.filter((c) => c.pionId === pionId);
}

/** Générateur pseudo-aléatoire reproductible (mulberry32), pour des tests stables. */
export function generateur(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
