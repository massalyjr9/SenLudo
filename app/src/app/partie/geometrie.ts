import { COULEURS, Coup, Couleur, EtatPartie, Pion, Position, cleCase, cleePosition } from 'ludo-senegal-moteur';

/** Plateau de 15 x 15 cases. Les coordonnées sont en unités de case, (0, 0) en haut à gauche. */
export const TAILLE_PLATEAU = 15;

export interface Point {
  x: number;
  y: number;
}

/** Les 52 cases de la piste, dans l'ordre du moteur (la case 0 est le départ du rouge). */
export const CASES_PISTE: readonly Point[] = (() => {
  const cases: [number, number][] = [];
  const ligne = (y: number, de: number, a: number) => {
    const pas = de <= a ? 1 : -1;
    for (let x = de; x !== a + pas; x += pas) cases.push([x, y]);
  };
  const colonne = (x: number, de: number, a: number) => {
    const pas = de <= a ? 1 : -1;
    for (let y = de; y !== a + pas; y += pas) cases.push([x, y]);
  };
  ligne(6, 1, 5);
  colonne(6, 5, 0);
  ligne(0, 7, 8);
  colonne(8, 1, 5);
  ligne(6, 9, 14);
  colonne(14, 7, 8);
  ligne(8, 13, 9);
  colonne(8, 9, 14);
  ligne(14, 7, 6);
  colonne(6, 13, 9);
  ligne(8, 5, 0);
  colonne(0, 7, 6);
  return cases.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }));
})();

/** Coin haut gauche de la base (6 x 6 cases) de chaque couleur. */
export const COIN_BASE: Readonly<Record<Couleur, Point>> = {
  ROUGE: { x: 0, y: 0 },
  VERT: { x: 9, y: 0 },
  JAUNE: { x: 9, y: 9 },
  BLEU: { x: 0, y: 9 },
};

/** Les 5 cases du couloir de chaque maison, du pas 1 au pas 5. */
export const COULOIRS: Readonly<Record<Couleur, readonly Point[]>> = {
  ROUGE: [1, 2, 3, 4, 5].map((x) => ({ x: x + 0.5, y: 7.5 })),
  VERT: [1, 2, 3, 4, 5].map((y) => ({ x: 7.5, y: y + 0.5 })),
  JAUNE: [13, 12, 11, 10, 9].map((x) => ({ x: x + 0.5, y: 7.5 })),
  BLEU: [13, 12, 11, 10, 9].map((y) => ({ x: 7.5, y: y + 0.5 })),
};

/** Triangle central de chaque couleur, et son centre de gravité. */
export const TRIANGLES: Readonly<Record<Couleur, readonly Point[]>> = {
  ROUGE: [{ x: 6, y: 6 }, { x: 7.5, y: 7.5 }, { x: 6, y: 9 }],
  VERT: [{ x: 6, y: 6 }, { x: 9, y: 6 }, { x: 7.5, y: 7.5 }],
  JAUNE: [{ x: 9, y: 6 }, { x: 9, y: 9 }, { x: 7.5, y: 7.5 }],
  BLEU: [{ x: 6, y: 9 }, { x: 7.5, y: 7.5 }, { x: 9, y: 9 }],
};

const CENTRE_ARRIVEE: Readonly<Record<Couleur, Point>> = {
  ROUGE: { x: 6.55, y: 7.5 },
  VERT: { x: 7.5, y: 6.55 },
  JAUNE: { x: 8.45, y: 7.5 },
  BLEU: { x: 7.5, y: 8.45 },
};

/** Emplacements des 4 pions dans leur base. */
export function emplacementsBase(couleur: Couleur): Point[] {
  const coin = COIN_BASE[couleur];
  return [
    { x: coin.x + 2, y: coin.y + 2 },
    { x: coin.x + 4, y: coin.y + 2 },
    { x: coin.x + 2, y: coin.y + 4 },
    { x: coin.x + 4, y: coin.y + 4 },
  ];
}

/** Emplacement du n-ième prisonnier retenu dans la base d'une couleur (deux rangées de 7). */
export function emplacementPrisonnier(chez: Couleur, rang: number): Point {
  const coin = COIN_BASE[chez];
  const rangee = Math.floor(rang / 7);
  const colonne = rang % 7;
  return { x: coin.x + 1.35 + colonne * 0.55, y: coin.y + (rangee === 0 ? 5.0 : 1.0) };
}

/** Centre de la case occupée par une position de piste ou de maison, null sinon. */
export function pointDeCase(position: Position): Point | null {
  if (position.type === 'PISTE') return CASES_PISTE[position.case];
  if (position.type === 'MAISON') return COULOIRS[position.couleur][position.pas - 1];
  return null;
}

export function pointArrivee(couleur: Couleur): Point {
  return CENTRE_ARRIVEE[couleur];
}

export interface PionPlace {
  pion: Pion;
  point: Point;
  rayon: number;
  /** Nombre de pions sur la même case (blocage si 2 ou plus). */
  pile: number;
}

const DECALAGES: Record<number, Point[]> = {
  1: [{ x: 0, y: 0 }],
  2: [{ x: -0.2, y: 0 }, { x: 0.2, y: 0 }],
  3: [{ x: -0.2, y: -0.18 }, { x: 0.2, y: -0.18 }, { x: 0, y: 0.2 }],
  4: [{ x: -0.2, y: -0.2 }, { x: 0.2, y: -0.2 }, { x: -0.2, y: 0.2 }, { x: 0.2, y: 0.2 }],
};

const RAYON_SEUL = 0.36;
const RAYON_GROUPE = 0.27;

/**
 * Calcule où dessiner chaque pion. `surcharges` permet de déplacer un pion
 * pendant une animation sans toucher à l'état.
 */
export function placerPions(etat: EtatPartie, surcharges: Record<string, Position> = {}): PionPlace[] {
  const pions = etat.pions.map((p) => (surcharges[p.id] ? { ...p, position: surcharges[p.id] } : p));
  const places: PionPlace[] = [];

  const parCase = new Map<string, Pion[]>();
  for (const pion of pions) {
    const cle = cleCase(pion.position);
    if (cle !== null) parCase.set(cle, [...(parCase.get(cle) ?? []), pion]);
  }
  for (const groupe of parCase.values()) {
    const centre = pointDeCase(groupe[0].position)!;
    const decalages = DECALAGES[Math.min(groupe.length, 4)];
    groupe.forEach((pion, i) => {
      const d = decalages[Math.min(i, decalages.length - 1)];
      places.push({
        pion,
        point: { x: centre.x + d.x, y: centre.y + d.y },
        rayon: groupe.length === 1 ? RAYON_SEUL : RAYON_GROUPE,
        pile: groupe.length,
      });
    });
  }

  for (const couleur of COULEURS) {
    const enBase = pions.filter((p) => p.couleur === couleur && p.position.type === 'BASE');
    const emplacements = emplacementsBase(couleur);
    const numero = (p: Pion) => Number(p.id.split('-')[1]);
    enBase.forEach((pion) => {
      places.push({ pion, point: emplacements[numero(pion) % 4], rayon: RAYON_SEUL, pile: 1 });
    });

    const arrives = pions.filter((p) => p.couleur === couleur && p.position.type === 'ARRIVE');
    const centre = CENTRE_ARRIVEE[couleur];
    arrives.forEach((pion, i) => {
      const d = DECALAGES[4][i];
      places.push({ pion, point: { x: centre.x + d.x * 0.8, y: centre.y + d.y * 0.8 }, rayon: 0.2, pile: 1 });
    });

    const prisonniers = pions.filter((p) => p.position.type === 'PRISONNIER' && p.position.chez === couleur);
    prisonniers.forEach((pion, i) => {
      places.push({ pion, point: emplacementPrisonnier(couleur, i), rayon: 0.22, pile: 1 });
    });
  }

  return places;
}

/** Point où mettre en évidence une destination de coup. */
export function pointDestination(position: Position, couleurPion: Couleur): Point | null {
  if (position.type === 'ARRIVE') return CENTRE_ARRIVEE[couleurPion];
  if (position.type === 'BASE') {
    const coin = COIN_BASE[couleurPion];
    return { x: coin.x + 3, y: coin.y + 3 };
  }
  return pointDeCase(position);
}

/** Case d'arrivée proposée au joueur pour le pion qu'il a touché. */
export interface Destination {
  cle: string;
  point: Point;
  /** Coups qui mènent à cette case : un seul dans presque tous les cas. */
  coups: Coup[];
  /** Dés utilisés, affichés dans la case (« 6 », « 6+6 »). */
  valeur: string;
  capture: boolean;
}

/** Regroupe les coups d'un pion par case d'arrivée, pour les montrer sur le plateau. */
export function destinationsDuPion(coups: Coup[], couleurPion: Couleur): Destination[] {
  const parCle = new Map<string, Destination>();
  for (const coup of coups) {
    const point = pointDestination(coup.destination, couleurPion);
    if (!point) continue;
    const cle = cleePosition(coup.destination);
    const existante = parCle.get(cle);
    if (existante) {
      existante.coups.push(coup);
      existante.capture ||= coup.captures.length > 0;
    } else {
      parCle.set(cle, { cle, point, coups: [coup], valeur: coup.des.join('+'), capture: coup.captures.length > 0 });
    }
  }
  return [...parCle.values()];
}

/** Rotation (en degrés) qui place la base d'une couleur en bas à gauche de l'écran. */
export function rotationPour(couleur: Couleur): number {
  const quarts: Record<Couleur, number> = { BLEU: 0, ROUGE: -90, VERT: 180, JAUNE: 90 };
  return quarts[couleur];
}

export type Coin = 'HAUT_GAUCHE' | 'HAUT_DROITE' | 'BAS_DROITE' | 'BAS_GAUCHE';

const COINS: readonly Coin[] = ['HAUT_GAUCHE', 'HAUT_DROITE', 'BAS_DROITE', 'BAS_GAUCHE'];
const COIN_SANS_ROTATION: Readonly<Record<Couleur, number>> = { ROUGE: 0, VERT: 1, JAUNE: 2, BLEU: 3 };

/** Coin de l'écran où se trouve la base d'une couleur, une fois le plateau tourné. */
export function coinEcran(couleur: Couleur, rotation: number): Coin {
  const quarts = Math.round(rotation / 90);
  return COINS[(((COIN_SANS_ROTATION[couleur] + quarts) % 4) + 4) % 4];
}
