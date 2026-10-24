import {
  ESSAIS_MAX_SANS_PION,
  LONGUEUR_MAISON,
  MAX_SIX,
  PIONS_PAR_JOUEUR,
  caseDepart,
  casePrecedenteIntrus,
  casesSuivantes,
  cleCase,
  cleePosition,
  entreeMaison,
  progression,
} from './plateau.js';
import type { Coup, Couleur, EtatPartie, Pion, Position } from './types.js';

// ---------------------------------------------------------------------------
// Création et lecture de l'état
// ---------------------------------------------------------------------------

export function creerPartie(joueurs: Couleur[]): EtatPartie {
  if (joueurs.length < 2 || joueurs.length > 4) {
    throw new Error('Une partie se joue de 2 à 4 joueurs');
  }
  if (new Set(joueurs).size !== joueurs.length) {
    throw new Error('Chaque couleur ne peut être prise qu’une fois');
  }
  const pions: Pion[] = joueurs.flatMap((couleur) =>
    Array.from({ length: PIONS_PAR_JOUEUR }, (_, i) => ({
      id: `${couleur}-${i}`,
      couleur,
      position: { type: 'BASE' } as Position,
    })),
  );
  return {
    joueurs: [...joueurs],
    pions,
    tour: 0,
    phase: 'LANCER',
    des: [],
    relance: false,
    essais: 0,
    gagnant: null,
    classement: [],
    disqualifies: [],
    evenement: null,
  };
}

export function joueurActif(etat: EtatPartie): Couleur {
  return etat.joueurs[etat.tour];
}

/** Joueurs encore en course : ni arrivés, ni disqualifiés. */
export function joueursEnCourse(etat: EtatPartie): Couleur[] {
  return etat.joueurs.filter((c) => !etat.classement.includes(c) && !etat.disqualifies.includes(c));
}

/** Classement complet : ordre d'arrivée, puis les disqualifiés, le dernier disqualifié avant le premier. */
export function classementFinal(etat: EtatPartie): Couleur[] {
  return [...etat.classement, ...joueursEnCourse(etat), ...[...etat.disqualifies].reverse()];
}

/** Pions d'une autre couleur que `couleur` posés sur la même case que `position`. */
function adversairesSur(etat: EtatPartie, position: Position, couleur: Couleur): Pion[] {
  const cle = cleCase(position);
  if (cle === null) return [];
  return etat.pions.filter((p) => p.couleur !== couleur && cleCase(p.position) === cle);
}

function estIntrus(pion: Pion): boolean {
  return pion.position.type === 'MAISON' && pion.position.couleur !== pion.couleur;
}

function compter(valeurs: number[], valeur: number): number {
  return valeurs.filter((v) => v === valeur).length;
}

// ---------------------------------------------------------------------------
// Dé
// ---------------------------------------------------------------------------

/** Donne le dé au joueur suivant encore en course. */
function passerLaMain(etat: EtatPartie): EtatPartie {
  const enCourse = joueursEnCourse(etat);
  let tour = etat.tour;
  do {
    tour = (tour + 1) % etat.joueurs.length;
  } while (!enCourse.includes(etat.joueurs[tour]) && tour !== etat.tour);
  return { ...etat, tour, phase: 'LANCER', des: [], relance: false, essais: 0 };
}

/** La partie s'arrête quand il ne reste qu'un joueur en course : il prend la place suivante. */
function continuerOuTerminer(etat: EtatPartie): EtatPartie {
  const enCourse = joueursEnCourse(etat);
  if (enCourse.length > 1) return passerLaMain(etat);
  const classement = [...etat.classement, ...enCourse];
  return { ...etat, classement, gagnant: etat.gagnant ?? classement[0] ?? null, phase: 'TERMINEE', des: [] };
}

/**
 * Retire un joueur de la partie : ses pions quittent le plateau et les pions qu'il retenait
 * prisonniers rentrent dans leur base. Il sera classé après tous les autres.
 */
export function disqualifier(etat: EtatPartie, couleur: Couleur): EtatPartie {
  if (etat.phase === 'TERMINEE' || !joueursEnCourse(etat).includes(couleur)) return etat;
  const pions = etat.pions
    .filter((p) => p.couleur !== couleur)
    .map((p): Pion => (p.position.type === 'PRISONNIER' && p.position.chez === couleur ? { ...p, position: { type: 'BASE' } } : p));
  const apres: EtatPartie = {
    ...etat,
    pions,
    disqualifies: [...etat.disqualifies, couleur],
    evenement: { type: 'DISQUALIFIE', couleur },
  };
  if (joueursEnCourse(apres).length <= 1) return continuerOuTerminer(apres);
  return joueurActif(etat) === couleur ? passerLaMain(apres) : apres;
}

/**
 * Arrête la partie avant son terme (plus aucun humain en course) : les joueurs restants
 * sont classés selon le chemin parcouru par leurs pions.
 */
export function terminerPartie(etat: EtatPartie): EtatPartie {
  if (etat.phase === 'TERMINEE') return etat;
  const parcouru = (couleur: Couleur) =>
    etat.pions.filter((p) => p.couleur === couleur).reduce((total, p) => total + progression(p), 0);
  const restants = joueursEnCourse(etat).sort((a, b) => parcouru(b) - parcouru(a));
  const classement = [...etat.classement, ...restants];
  return { ...etat, classement, gagnant: etat.gagnant ?? classement[0] ?? null, phase: 'TERMINEE', des: [], evenement: null };
}

export function lancerDe(etat: EtatPartie, valeur: number, aleatoire: () => number = Math.random): EtatPartie {
  if (etat.phase !== 'LANCER') throw new Error('Ce n’est pas le moment de lancer le dé');
  if (!Number.isInteger(valeur) || valeur < 1 || valeur > 6) throw new Error('Valeur de dé invalide');

  const des = [...etat.des, valeur];
  const couleur = joueurActif(etat);

  if (valeur === 6) {
    if (des.length === MAX_SIX) {
      return passerLaMain({ ...etat, des, evenement: { type: 'SIX_PERDUS', couleur } });
    }
    return { ...etat, des, evenement: null };
  }

  // Aucun pion en jeu : le joueur a de 1 à ESSAIS_MAX_SANS_PION lancers pour faire le 6 qui le sort.
  if (etat.des.length === 0 && !aPionEnJeu(etat, couleur) && encoreUnEssai(etat.essais + 1, aleatoire)) {
    return { ...etat, essais: etat.essais + 1, evenement: null };
  }

  const suivant: EtatPartie = { ...etat, des, phase: 'JOUER', evenement: null };
  if (coupsPossibles(suivant).length === 0) {
    return passerLaMain({ ...suivant, evenement: { type: 'DES_PERDUS', couleur } });
  }
  return suivant;
}

/**
 * Après `rates` lancers ratés, le joueur en a-t-il un de plus ? Rien n'est tiré d'avance :
 * la chance de continuer, (max - rates) / (max - rates + 1), rend le nombre total d'essais
 * équiprobable entre 1 et le maximum, sans le garder dans l'état envoyé aux joueurs.
 */
function encoreUnEssai(rates: number, aleatoire: () => number): boolean {
  const restants = ESSAIS_MAX_SANS_PION - rates;
  return restants > 0 && aleatoire() < restants / (restants + 1);
}

/** Vrai si le joueur a un pion sur la piste ou dans une maison : tous les autres attendent un 6. */
export function aPionEnJeu(etat: EtatPartie, couleur: Couleur): boolean {
  return etat.pions.some((p) => p.couleur === couleur && (p.position.type === 'PISTE' || p.position.type === 'MAISON'));
}

export function lancerDeAleatoire(etat: EtatPartie, aleatoire: () => number = Math.random): EtatPartie {
  return lancerDe(etat, 1 + Math.floor(aleatoire() * 6), aleatoire);
}

// ---------------------------------------------------------------------------
// Coups possibles
// ---------------------------------------------------------------------------

interface Trajet {
  chemin: Position[];
  captures: string[];
}

/**
 * Tous les trajets d'exactement `valeur` cases pour un pion sur la piste ou dans sa maison.
 * Un trajet est abandonné dès qu'il rencontre un blocage adverse.
 * On n'entre dans une maison adverse que pour finir sur un pion adverse.
 */
function trajetsAvancer(etat: EtatPartie, pion: Pion, valeur: number): Trajet[] {
  const trajets: Trajet[] = [];
  const explorer = (position: Position, chemin: Position[]) => {
    const restant = valeur - chemin.length;
    for (const suivante of casesSuivantes(position, pion.couleur)) {
      const nouveauChemin = [...chemin, suivante];
      if (suivante.type === 'ARRIVE') {
        if (restant === 1) trajets.push({ chemin: nouveauChemin, captures: [] });
        continue;
      }
      const adversaires = adversairesSur(etat, suivante, pion.couleur);
      if (adversaires.length >= 2) continue;
      if (restant === 1) {
        const maisonAdverse = suivante.type === 'MAISON' && suivante.couleur !== pion.couleur;
        if (maisonAdverse && adversaires.length === 0) continue;
        trajets.push({ chemin: nouveauChemin, captures: adversaires.map((p) => p.id) });
      } else {
        explorer(suivante, nouveauChemin);
      }
    }
  };
  explorer(pion.position, []);
  return trajets;
}

function coupsDuPion(etat: EtatPartie, pion: Pion): Coup[] {
  const valeurs = [...new Set(etat.des)];
  const nombreDeSix = compter(etat.des, 6);
  const coups: Coup[] = [];
  const position = pion.position;

  switch (position.type) {
    case 'ARRIVE':
      return coups;

    case 'BASE': {
      if (nombreDeSix === 0) return coups;
      const destination: Position = { type: 'PISTE', case: caseDepart(pion.couleur) };
      const adversaires = adversairesSur(etat, destination, pion.couleur);
      if (adversaires.length < 2) {
        coups.push({ type: 'SORTIR', pionId: pion.id, des: [6], destination, captures: adversaires.map((p) => p.id) });
      }
      return coups;
    }

    case 'PRISONNIER':
      if (nombreDeSix > 0) {
        coups.push({ type: 'LIBERER', pionId: pion.id, des: [6], destination: { type: 'BASE' }, captures: [] });
      }
      return coups;

    case 'MAISON':
      if (estIntrus(pion)) {
        if (nombreDeSix === 0) return coups;
        const destination = casePrecedenteIntrus(position);
        const adversaires = adversairesSur(etat, destination, pion.couleur);
        if (adversaires.length < 2) {
          coups.push({ type: 'RECULER', pionId: pion.id, des: [6], destination, captures: adversaires.map((p) => p.id) });
        }
        return coups;
      }
      // À un pas du centre, un 6 fait redescendre le pion de 5 pas, sur la case d'entrée de sa maison.
      if (position.pas === LONGUEUR_MAISON && nombreDeSix > 0) {
        const destination: Position = { type: 'PISTE', case: entreeMaison(pion.couleur) };
        const adversaires = adversairesSur(etat, destination, pion.couleur);
        if (adversaires.length < 2) {
          coups.push({ type: 'RECULER', pionId: pion.id, des: [6], destination, captures: adversaires.map((p) => p.id) });
        }
      }
      break;

    case 'PISTE':
      break;
  }

  for (const valeur of valeurs) {
    for (const trajet of trajetsAvancer(etat, pion, valeur)) {
      coups.push({
        type: 'AVANCER',
        pionId: pion.id,
        des: [valeur],
        destination: trajet.chemin[trajet.chemin.length - 1],
        captures: trajet.captures,
      });
    }
  }

  for (const suivante of casesSuivantes(position, pion.couleur)) {
    const blocage = adversairesSur(etat, suivante, pion.couleur);
    if (blocage.length >= 2 && nombreDeSix >= blocage.length) {
      coups.push({
        type: 'ECRASER',
        pionId: pion.id,
        des: blocage.map(() => 6),
        destination: suivante,
        captures: blocage.map((p) => p.id),
      });
    }
  }

  return coups;
}

export function coupsPossibles(etat: EtatPartie): Coup[] {
  if (etat.phase !== 'JOUER') return [];
  const couleur = joueurActif(etat);
  return etat.pions.filter((p) => p.couleur === couleur).flatMap((p) => coupsDuPion(etat, p));
}

export function cleCoup(coup: Coup): string {
  return `${coup.type}|${coup.pionId}|${coup.des.join(',')}|${cleePosition(coup.destination)}`;
}

/**
 * Coup à jouer sans demander au joueur, quand il n'a pas de vrai choix. Deux cas :
 * - tous les coups possibles reviennent au même (par exemple sortir l'un des pions en base,
 *   qui sont interchangeables) : le pion est tiré au hasard parmi les pions équivalents ;
 * - quel que soit l'ordre choisi, le tour finit de la même façon (par exemple un dernier pion
 *   avec 6 puis 3 : il avance de 9 dans tous les cas).
 * Renvoie null s'il y a un choix à faire.
 */
export function coupAutomatique(etat: EtatPartie, aleatoire: () => number = Math.random): Coup | null {
  const coups = coupsPossibles(etat);
  if (coups.length === 0) return null;
  const depart = (coup: Coup) => etat.pions.find((p) => p.id === coup.pionId)!.position;
  const equivalence = (coup: Coup) =>
    `${coup.type}|${cleePosition(depart(coup))}|${coup.des.join(',')}|${cleePosition(coup.destination)}`;
  const reference = equivalence(coups[0]);
  if (coups.every((c) => equivalence(c) === reference)) return coups[Math.floor(aleatoire() * coups.length)];

  const fins = new Set<string>();
  const budget = { restant: LIMITE_EXPLORATION };
  if (!explorerFinsDuTour(etat, joueurActif(etat), fins, budget) || fins.size !== 1) return null;
  return coups[0];
}

/** Au-delà de ce nombre de positions explorées, on considère que le joueur a un vrai choix. */
const LIMITE_EXPLORATION = 2000;

/** Résultat d'un tour, sans tenir compte des numéros de pions (deux pions d'une couleur sont interchangeables). */
function cleFinDeTour(etat: EtatPartie): string {
  const pions = etat.pions.map((p) => `${p.couleur}:${cleePosition(p.position)}`).sort().join(',');
  return `${pions}|${etat.tour}|${etat.phase}|${etat.relance}|${etat.classement.join(',')}`;
}

/** Ajoute à `fins` toutes les façons dont le tour peut finir. Renvoie false si l'exploration est trop longue. */
function explorerFinsDuTour(etat: EtatPartie, couleur: Couleur, fins: Set<string>, budget: { restant: number }): boolean {
  if (--budget.restant < 0) return false;
  if (etat.phase !== 'JOUER' || joueurActif(etat) !== couleur) {
    fins.add(cleFinDeTour(etat));
    return true;
  }
  for (const coup of coupsPossibles(etat)) {
    if (!explorerFinsDuTour(jouer(etat, coup), couleur, fins, budget)) return false;
    // Deux fins différentes : le joueur a un vrai choix, inutile de chercher plus loin.
    if (fins.size > 1) return true;
  }
  return true;
}

/**
 * Suite des positions traversées par le pion pendant un coup, destination comprise.
 * Sert à animer le déplacement case par case.
 */
export function cheminCoup(etat: EtatPartie, coup: Coup): Position[] {
  const pion = etat.pions.find((p) => p.id === coup.pionId);
  if (!pion) return [coup.destination];
  const position = pion.position;
  if (coup.type === 'RECULER' && position.type === 'MAISON' && position.couleur === pion.couleur) {
    // Redescente depuis le haut de sa maison : case par case jusqu'à l'entrée.
    const couloir = Array.from({ length: position.pas - 1 }, (_, i): Position => ({ ...position, pas: position.pas - 1 - i }));
    return [...couloir, coup.destination];
  }
  if (coup.type !== 'AVANCER') return [coup.destination];
  const cible = cleePosition(coup.destination);
  const trajet = trajetsAvancer(etat, pion, coup.des[0]).find(
    (t) => cleePosition(t.chemin[t.chemin.length - 1]) === cible,
  );
  return trajet ? trajet.chemin : [coup.destination];
}

// ---------------------------------------------------------------------------
// Jouer un coup
// ---------------------------------------------------------------------------

function retirerDes(des: number[], aRetirer: number[]): number[] {
  const restant = [...des];
  for (const valeur of aRetirer) {
    const index = restant.indexOf(valeur);
    if (index >= 0) restant.splice(index, 1);
  }
  return restant;
}

export function jouer(etat: EtatPartie, coup: Coup): EtatPartie {
  const cle = cleCoup(coup);
  const autorise = coupsPossibles(etat).find((c) => cleCoup(c) === cle);
  if (!autorise) throw new Error('Coup interdit');

  const couleur = joueurActif(etat);
  const idsCaptures = new Set(autorise.captures);
  const pions = etat.pions.map((p): Pion => {
    if (p.id === autorise.pionId) return { ...p, position: autorise.destination };
    if (idsCaptures.has(p.id)) return { ...p, position: { type: 'PRISONNIER', chez: couleur } };
    return p;
  });

  const des = retirerDes(etat.des, autorise.des);
  const relance = etat.relance || donneRelance(autorise);
  const apres: EtatPartie = { ...etat, pions, des, relance, evenement: null };

  const fini = pions.filter((p) => p.couleur === couleur).every((p) => p.position.type === 'ARRIVE');
  if (fini) {
    const premier = etat.classement.length === 0;
    return continuerOuTerminer({
      ...apres,
      classement: [...etat.classement, couleur],
      gagnant: etat.gagnant ?? couleur,
      evenement: { type: premier ? 'VICTOIRE' : 'CLASSE', couleur },
    });
  }

  if (des.length > 0 && coupsPossibles(apres).length > 0) return apres;
  if (relance) return { ...apres, phase: 'LANCER', des: [], relance: false, essais: 0, evenement: { type: 'RELANCE', couleur } };
  if (des.length === 0) return passerLaMain(apres);
  return passerLaMain({ ...apres, evenement: { type: 'DES_PERDUS', couleur } });
}

/**
 * Un pion arrivé au centre, ou une capture faite avec une valeur autre que 6, fait relancer
 * une fois toutes les valeurs jouées. Un 6 fait déjà relancer de lui-même.
 */
function donneRelance(coup: Coup): boolean {
  if (coup.destination.type === 'ARRIVE') return true;
  return coup.captures.length > 0 && coup.des.some((valeur) => valeur !== 6);
}
