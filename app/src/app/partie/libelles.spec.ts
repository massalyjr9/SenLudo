import { Coup, coupsPossibles, creerPartie } from 'ludo-senegal-moteur';
import { libelleCoup } from './libelles';

function coupsAvec(pions: Record<string, Coup['destination']>, des: number[]): Coup[] {
  const etat = creerPartie(['ROUGE', 'VERT']);
  return coupsPossibles({
    ...etat,
    phase: 'JOUER',
    des,
    pions: etat.pions.map((p) => (pions[p.id] ? { ...p, position: pions[p.id] } : p)),
  });
}

describe('Libellés des coups', () => {
  it('distingue « Rentrer » de « Refaire un tour » devant sa maison', () => {
    const coups = coupsAvec({ 'ROUGE-0': { type: 'PISTE', case: 48 } }, [4]);
    const libelles = coups.map((c) => libelleCoup(c, 'ROUGE', coups));
    expect(libelles).toContain('Rentrer à la maison (4)');
    expect(libelles).toContain('Refaire un tour (4)');
  });

  it('annonce l’entrée chez l’adversaire et la capture', () => {
    const coups = coupsAvec({ 'ROUGE-0': { type: 'PISTE', case: 9 }, 'VERT-0': { type: 'MAISON', couleur: 'VERT', pas: 2 } }, [4]);
    const entrer = coups.find((c) => c.destination.type === 'MAISON')!;
    expect(libelleCoup(entrer, 'ROUGE', coups)).toBe('Entrer dans la maison verte (4) et capturer');
  });

  it('nomme sortir, écraser et arriver', () => {
    const sortir = coupsAvec({}, [6, 1]).find((c) => c.type === 'SORTIR')!;
    expect(libelleCoup(sortir, 'ROUGE')).toBe('Sortir (6)');

    const ecraser = coupsAvec(
      { 'ROUGE-0': { type: 'PISTE', case: 21 }, 'VERT-0': { type: 'PISTE', case: 22 }, 'VERT-1': { type: 'PISTE', case: 22 } },
      [6, 6, 1],
    ).find((c) => c.type === 'ECRASER')!;
    expect(libelleCoup(ecraser, 'ROUGE')).toBe('Écraser le blocage (6 + 6)');

    const arriver = coupsAvec({ 'ROUGE-0': { type: 'MAISON', couleur: 'ROUGE', pas: 5 } }, [1])[0];
    expect(libelleCoup(arriver, 'ROUGE')).toBe('Arriver au centre (1)');
  });
});
