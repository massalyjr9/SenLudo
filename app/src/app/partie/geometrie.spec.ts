import { COULEURS, Coup, caseDepart, coupsPossibles, creerPartie, entreeMaison } from 'ludo-senegal-moteur';
import { CASES_PISTE, COIN_BASE, COULOIRS, coinEcran, destinationsDuPion, placerPions, pointDeCase, rotationPour } from './geometrie';

const estDansBase = (x: number, y: number) =>
  COULEURS.some((c) => x >= COIN_BASE[c].x && x < COIN_BASE[c].x + 6 && y >= COIN_BASE[c].y && y < COIN_BASE[c].y + 6);

describe('Géométrie du plateau', () => {
  it('la piste compte 52 cases distinctes, hors des bases et du centre', () => {
    expect(CASES_PISTE).toHaveLength(52);
    expect(new Set(CASES_PISTE.map((p) => `${p.x},${p.y}`)).size).toBe(52);
    for (const p of CASES_PISTE) {
      expect(estDansBase(p.x, p.y)).toBe(false);
      expect(p.x > 6 && p.x < 9 && p.y > 6 && p.y < 9).toBe(false);
    }
  });

  it('deux cases consécutives de la piste sont voisines (en diagonale aux coins de la croix)', () => {
    CASES_PISTE.forEach((p, i) => {
      const q = CASES_PISTE[(i + 1) % 52];
      expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBe(1);
    });
  });

  it('chaque case de départ touche la base de sa couleur', () => {
    for (const couleur of COULEURS) {
      const depart = CASES_PISTE[caseDepart(couleur)];
      const coin = COIN_BASE[couleur];
      const distanceX = Math.max(coin.x - depart.x, 0, depart.x - (coin.x + 6));
      const distanceY = Math.max(coin.y - depart.y, 0, depart.y - (coin.y + 6));
      expect(distanceX + distanceY).toBeLessThanOrEqual(1);
    }
  });

  it('le premier pas de chaque maison est voisin de sa case d’entrée', () => {
    for (const couleur of COULEURS) {
      const entree = CASES_PISTE[entreeMaison(couleur)];
      const pas1 = COULOIRS[couleur][0];
      expect(Math.abs(entree.x - pas1.x) + Math.abs(entree.y - pas1.y)).toBe(1);
    }
  });

  it('chaque pion reçoit une place, y compris en base', () => {
    const etat = creerPartie(['ROUGE', 'VERT', 'JAUNE', 'BLEU']);
    const places = placerPions(etat);
    expect(places).toHaveLength(16);
    expect(new Set(places.map((p) => `${p.point.x},${p.point.y}`)).size).toBe(16);
  });

  it('les pions d’une même case sont décalés pour rester visibles', () => {
    const etat = creerPartie(['ROUGE', 'VERT']);
    const pions = etat.pions.map((p) =>
      p.id === 'ROUGE-0' || p.id === 'ROUGE-1' ? { ...p, position: { type: 'PISTE' as const, case: 5 } } : p,
    );
    const places = placerPions({ ...etat, pions }).filter((p) => p.pion.position.type === 'PISTE');
    expect(places).toHaveLength(2);
    expect(places[0].pile).toBe(2);
    expect(places[0].point).not.toEqual(places[1].point);
    expect(pointDeCase({ type: 'PISTE', case: 5 })).toEqual(CASES_PISTE[5]);
  });

  it('la rotation place la base du joueur en bas à gauche', () => {
    expect(rotationPour('BLEU')).toBe(0);
    expect(new Set(COULEURS.map(rotationPour)).size).toBe(4);
    for (const couleur of COULEURS) expect(coinEcran(couleur, rotationPour(couleur))).toBe('BAS_GAUCHE');
  });

  it('sans rotation, chaque base reste dans son coin', () => {
    expect(COULEURS.map((c) => coinEcran(c, 0))).toEqual(['HAUT_GAUCHE', 'HAUT_DROITE', 'BAS_DROITE', 'BAS_GAUCHE']);
  });
});

/** Coups du pion ROUGE-0 placé sur la piste, avec les dés donnés. */
function coupsDuPion(caseRouge: number, des: number[], autres: Record<string, Coup['destination']> = {}): Coup[] {
  const etat = creerPartie(['ROUGE', 'VERT']);
  const pions: Record<string, Coup['destination']> = { 'ROUGE-0': { type: 'PISTE', case: caseRouge }, ...autres };
  return coupsPossibles({
    ...etat,
    phase: 'JOUER',
    des,
    pions: etat.pions.map((p) => (pions[p.id] ? { ...p, position: pions[p.id] } : p)),
  }).filter((c) => c.pionId === 'ROUGE-0');
}

describe('Cases d’arrivée proposées', () => {
  it('avec 6 et 3, chaque dé a sa propre case, marquée de sa valeur', () => {
    const destinations = destinationsDuPion(coupsDuPion(5, [6, 3]), 'ROUGE');
    expect(destinations.map((d) => d.valeur).sort()).toEqual(['3', '6']);
    expect(destinations.every((d) => d.coups.length === 1)).toBe(true);
    expect(destinations.map((d) => d.point)).toEqual(expect.arrayContaining([pointDeCase({ type: 'PISTE', case: 11 }), pointDeCase({ type: 'PISTE', case: 8 })]));
  });

  it('signale la case où une capture est possible', () => {
    const destinations = destinationsDuPion(coupsDuPion(5, [6, 3], { 'VERT-0': { type: 'PISTE', case: 8 } }), 'ROUGE');
    expect(destinations.find((d) => d.valeur === '3')?.capture).toBe(true);
    expect(destinations.find((d) => d.valeur === '6')?.capture).toBe(false);
  });

  it('sépare « Rentrer à la maison » et « Refaire un tour » sur deux cases', () => {
    const destinations = destinationsDuPion(coupsDuPion(48, [4]), 'ROUGE');
    expect(destinations).toHaveLength(2);
    expect(destinations.every((d) => d.coups.length === 1)).toBe(true);
  });
});
