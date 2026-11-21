import {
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
  TOURS_SANS_SIX_MAX,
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
    toursSansSix: {},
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

/**
 * Vrai si les adversaires posés sur cette case forment un blocage contre `couleur`.
 * Des intrus dans la maison d'un autre ne forment jamais de blocage : on les capture tous en tombant dessus.
 */
function estBloque(etat: EtatPartie, position: Position, couleur: Couleur): boolean {
  return adversairesSur(etat, position, couleur).filter((p) => !estIntrus(p)).length >= 2;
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
  return { ...etat, tour, phase: 'LANCER', des: [], relance: false };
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

export function lancerDe(etat: EtatPartie, valeur: number): EtatPartie {
  if (etat.phase !== 'LANCER') throw new Error('Ce n’est pas le moment de lancer le dé');
  if (!Number.isInteger(valeur) || valeur < 1 || valeur > 6) throw new Error('Valeur de dé invalide');

  const des = [...etat.des, valeur];
  const couleur = joueurActif(etat);
  const toursSansSix = compterTourSansSix(etat, couleur, valeur);

  if (valeur === 6) {
    if (des.length === MAX_SIX) {
      return passerLaMain({ ...etat, des, toursSansSix, evenement: { type: 'SIX_PERDUS', couleur } });
    }
    return { ...etat, des, toursSansSix, evenement: null };
  }

  const suivant: EtatPartie = { ...etat, des, toursSansSix, phase: 'JOUER', evenement: null };
  if (coupsPossibles(suivant).length === 0) {
    return passerLaMain({ ...suivant, evenement: { type: 'DES_PERDUS', couleur } });
  }
  return suivant;
}

/** Un 6 remet le compteur à zéro ; un premier lancer sans 6, sans pion en jeu, compte un tour raté. */
function compterTourSansSix(etat: EtatPartie, couleur: Couleur, valeur: number): EtatPartie['toursSansSix'] {
  if (valeur === 6) return { ...etat.toursSansSix, [couleur]: 0 };
  if (etat.des.length > 0 || aPionEnJeu(etat, couleur)) return etat.toursSansSix;
  return { ...etat.toursSansSix, [couleur]: (etat.toursSansSix[couleur] ?? 0) + 1 };
}

/**
 * Tire le dé du joueur actif. Sans pion en jeu, la chance de faire 6 au premier lancer du tour
 * monte avec les tours ratés d'affilée : 1/6 au départ, puis certaine après TOURS_SANS_SIX_MAX tours.
 * Les autres valeurs restent aussi probables entre elles.
 */
export function tirerDe(etat: EtatPartie, aleatoire: () => number = Math.random): number {
  const couleur = joueurActif(etat);
  const rates = etat.des.length === 0 && !aPionEnJeu(etat, couleur) ? (etat.toursSansSix[couleur] ?? 0) : 0;
  const chanceSix = 1 / 6 + (5 / 6) * (Math.min(rates, TOURS_SANS_SIX_MAX) / TOURS_SANS_SIX_MAX);
  if (aleatoire() < chanceSix) return 6;
  return 1 + Math.floor(aleatoire() * 5);
}

/** Vrai si le joueur a un pion sur la piste ou dans une maison : tous les autres attendent un 6. */
export function aPionEnJeu(etat: EtatPartie, couleur: Couleur): boolean {
  return etat.pions.some((p) => p.couleur === couleur && (p.position.type === 'PISTE' || p.position.type === 'MAISON'));
}

export function lancerDeAleatoire(etat: EtatPartie, aleatoire: () => number = Math.random): EtatPartie {
  return lancerDe(etat, tirerDe(etat, aleatoire));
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
 * On peut finir dans la maison d'un adversaire encore en course, pour y capturer un pion ou l'y attendre.
 */
function trajetsAvancer(etat: EtatPartie, pion: Pion, valeur: number): Trajet[] {
  const trajets: Trajet[] = [];
  const enCourse = joueursEnCourse(etat);
  const explorer = (position: Position, chemin: Position[]) => {
    const restant = valeur - chemin.length;
    for (const suivante of casesSuivantes(position, pion.couleur)) {
      const nouveauChemin = [...chemin, suivante];
      if (suivante.type === 'ARRIVE') {
        if (restant === 1) trajets.push({ chemin: nouveauChemin, captures: [] });
        continue;
      }
      if (estBloque(etat, suivante, pion.couleur)) continue;
      const adversaires = adversairesSur(etat, suivante, pion.couleur);
      if (restant === 1) {
        // Maison vide d'une couleur absente ou qui a fini : y entrer enfermerait le pion pour rien.
        const maisonAdverse = suivante.type === 'MAISON' && suivante.couleur !== pion.couleur;
        if (maisonAdverse && adversaires.length === 0 && !enCourse.includes(suivante.couleur)) continue;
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
      if (!estBloque(etat, destination, pion.couleur)) {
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
        // Chez l'adversaire : un 6 fait reculer d'une case. Les valeurs de 1 à 5 font avancer dans le couloir
        // seulement pour capturer, sans jamais arriver au centre (casesSuivantes s'arrête au dernier pas).
        // Sans cette limite, l'obligation de jouer repousserait l'intrus au fond et il ne ressortirait plus.
        if (nombreDeSix > 0) {
          const destination = casePrecedenteIntrus(position);
          const adversaires = adversairesSur(etat, destination, pion.couleur);
          if (!estBloque(etat, destination, pion.couleur)) {
            coups.push({ type: 'RECULER', pionId: pion.id, des: [6], destination, captures: adversaires.map((p) => p.id) });
          }
        }
        for (const valeur of valeurs) {
          if (valeur === 6) continue;
          for (const trajet of trajetsAvancer(etat, pion, valeur)) {
            if (trajet.captures.length === 0) continue;
            const destination = trajet.chemin[trajet.chemin.length - 1];
            coups.push({ type: 'AVANCER', pionId: pion.id, des: [valeur], destination, captures: trajet.captures });
          }
        }
        return coups;
      }
      // À un pas du centre, un 6 fait redescendre le pion de 5 pas, sur la case d'entrée de sa maison.
      if (position.pas === LONGUEUR_MAISON && nombreDeSix > 0) {
        const destination: Position = { type: 'PISTE', case: entreeMaison(pion.couleur) };
        const adversaires = adversairesSur(etat, destination, pion.couleur);
        if (!estBloque(etat, destination, pion.couleur)) {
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
    if (!estBloque(etat, suivante, pion.couleur)) continue;
    const blocage = adversairesSur(etat, suivante, pion.couleur);
    if (nombreDeSix >= blocage.length) {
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
  const coups = etat.pions.filter((p) => p.couleur === couleur).flatMap((p) => coupsDuPion(etat, p));
  // Entrer sans capturer chez un adversaire n'est jamais obligatoire : si c'est tout ce qui reste
  // (par exemple un blocage juste après l'entrée de sa maison), le joueur peut renoncer à ses valeurs.
  if (coups.length > 0 && coups.every((c) => estAttenteMaisonAdverse(etat, c))) {
    coups.push({ type: 'PASSER', pionId: '', des: [...etat.des], destination: { type: 'BASE' }, captures: [] });
  }
  return coups;
}

/** Vrai pour un pion de la piste qui entre dans la maison d'un adversaire sans y capturer. */
export function estAttenteMaisonAdverse(etat: EtatPartie, coup: Coup): boolean {
  const pion = etat.pions.find((p) => p.id === coup.pionId);
  return (
    pion !== undefined &&
    pion.position.type === 'PISTE' &&
    coup.destination.type === 'MAISON' &&
    coup.destination.couleur !== pion.couleur &&
    coup.captures.length === 0
  );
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
  // Passer ou entrer chez l'adversaire : c'est au joueur de décider.
  if (coups.length === 0 || coups.some((c) => c.type === 'PASSER')) return null;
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
  if (autorise.type === 'PASSER') {
    const apres: EtatPartie = { ...etat, des: [], relance: false, evenement: null };
    if (etat.relance) return { ...apres, phase: 'LANCER', evenement: { type: 'RELANCE', couleur } };
    return passerLaMain({ ...apres, evenement: { type: 'DES_PERDUS', couleur } });
  }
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
  if (relance) return { ...apres, phase: 'LANCER', des: [], relance: false, evenement: { type: 'RELANCE', couleur } };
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
