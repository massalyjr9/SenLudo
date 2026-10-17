import { TAILLE_PISTE, caseDepart, cleCase } from './plateau.js';
import { coupsPossibles, jouer, joueurActif } from './moteur.js';
import type { Coup, Couleur, EtatPartie, Pion, Position } from './types.js';

/** Poids des priorités du bot, du plus important au moins important. */
export const POIDS_BOT = {
  victoire: 100_000,
  capture: 1_000,
  arrivee: 800,
  sortie: 600,
  liberation: 500,
  entreeMaison: 300,
  menace: -400,
  miseAAbri: 200,
  blocage: 100,
  progression: 1,
} as const;

/** Nombre de cases déjà parcourues par un pion depuis sa case de départ. */
function progression(pion: Pion): number {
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

/**
 * Vrai si un pion adverse peut atteindre cette case de la piste au prochain tour
 * avec une seule valeur de dé (de 1 à 6), ou en sortant de sa base.
 */
export function estMenace(etat: EtatPartie, position: Position, couleur: Couleur): boolean {
  if (position.type !== 'PISTE') return false;
  const cle = cleCase(position);
  const amis = etat.pions.filter((p) => p.couleur === couleur && cleCase(p.position) === cle);
  if (amis.length >= 2) return false;

  return etat.pions.some((p) => {
    if (p.couleur === couleur) return false;
    if (p.position.type === 'BASE') return caseDepart(p.couleur) === position.case;
    if (p.position.type !== 'PISTE') return false;
    const distance = (position.case - p.position.case + TAILLE_PISTE) % TAILLE_PISTE;
    return distance >= 1 && distance <= 6;
  });
}

export function noterCoup(etat: EtatPartie, coup: Coup): number {
  const couleur = joueurActif(etat);
  const pion = etat.pions.find((p) => p.id === coup.pionId)!;
  const apres = jouer(etat, coup);
  const pionApres = apres.pions.find((p) => p.id === coup.pionId)!;
  let note = 0;

  if (apres.gagnant === couleur) note += POIDS_BOT.victoire;
  note += coup.captures.length * POIDS_BOT.capture;
  if (coup.destination.type === 'ARRIVE') note += POIDS_BOT.arrivee;
  if (coup.type === 'SORTIR') note += POIDS_BOT.sortie;
  if (coup.type === 'LIBERER') note += POIDS_BOT.liberation;
  if (
    coup.destination.type === 'MAISON' &&
    coup.destination.couleur === couleur &&
    pion.position.type === 'PISTE'
  ) {
    note += POIDS_BOT.entreeMaison;
  }

  const menaceAvant = estMenace(etat, pion.position, couleur);
  const menaceApres = estMenace(apres, pionApres.position, couleur);
  if (menaceApres) note += POIDS_BOT.menace;
  else if (menaceAvant) note += POIDS_BOT.miseAAbri;

  const cle = cleCase(coup.destination);
  if (cle !== null && coup.destination.type === 'PISTE') {
    const amis = etat.pions.filter((p) => p.id !== pion.id && p.couleur === couleur && cleCase(p.position) === cle);
    if (amis.length > 0) note += POIDS_BOT.blocage;
  }

  note += (progression(pionApres) - progression(pion)) * POIDS_BOT.progression;
  return note;
}

/**
 * Force du bot. Facile et Normal jouent une partie de leurs coups au hasard ;
 * Difficile ne joue jamais au hasard et prévoit tous les dés de son tour.
 */
export type NiveauBot = 'FACILE' | 'NORMAL' | 'DIFFICILE';

export const NIVEAUX_BOT: readonly NiveauBot[] = ['FACILE', 'NORMAL', 'DIFFICILE'];

/** Part des coups joués au hasard à chaque niveau. */
const PART_HASARD: Record<NiveauBot, number> = { FACILE: 0.6, NORMAL: 0.25, DIFFICILE: 0 };

/** Coups joués d'affilée au plus quand le bot difficile prévoit son tour. */
const PROFONDEUR_DIFFICILE = 3;

/**
 * Meilleure somme de notes que le joueur peut obtenir avec les dés qu'il lui reste à jouer ce tour-ci.
 * Le bot normal choisit coup par coup ; celui-ci voit par exemple qu'avec 6 puis 1,
 * sortir un pion puis le pousser vaut mieux que l'inverse.
 */
function meilleureSuite(etat: EtatPartie, couleur: Couleur, profondeur: number): number {
  if (etat.phase !== 'JOUER' || joueurActif(etat) !== couleur || profondeur === 0) return 0;
  let meilleure = -Infinity;
  for (const coup of coupsPossibles(etat)) {
    meilleure = Math.max(meilleure, noterCoupDifficile(etat, coup, profondeur));
  }
  return meilleure;
}

/** Note du bot difficile : la note du coup, plus celle de la meilleure suite possible ce tour-ci. */
export function noterCoupDifficile(etat: EtatPartie, coup: Coup, profondeur = PROFONDEUR_DIFFICILE): number {
  const couleur = joueurActif(etat);
  return noterCoup(etat, coup) + meilleureSuite(jouer(etat, coup), couleur, profondeur - 1);
}

/** Coup choisi par le bot pour le joueur actif, ou null s'il n'y a rien à jouer. */
export function choisirCoupBot(
  etat: EtatPartie,
  aleatoire: () => number = Math.random,
  niveau: NiveauBot = 'DIFFICILE',
): Coup | null {
  const coups = coupsPossibles(etat);
  if (coups.length === 0) return null;
  if (PART_HASARD[niveau] > 0 && aleatoire() < PART_HASARD[niveau]) return coups[Math.floor(aleatoire() * coups.length)];

  const noter = niveau === 'DIFFICILE' ? (e: EtatPartie, c: Coup) => noterCoupDifficile(e, c) : noterCoup;
  let meilleurs: Coup[] = [];
  let meilleureNote = -Infinity;
  for (const coup of coups) {
    const note = noter(etat, coup);
    if (note > meilleureNote) {
      meilleureNote = note;
      meilleurs = [coup];
    } else if (note === meilleureNote) {
      meilleurs.push(coup);
    }
  }
  return meilleurs[Math.floor(aleatoire() * meilleurs.length)];
}
