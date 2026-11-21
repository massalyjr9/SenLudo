import { describe, expect, it } from 'vitest';
import { NIVEAUX_BOT, choisirCoupBot, estMenace } from '../src/bot.js';
import { coupsPossibles, jouer, joueurActif } from '../src/moteur.js';
import { arrive, maison, piste, position, positionDe } from './outils.js';

const premier = () => 0;

describe('Bot', () => {
  it('ne propose rien quand aucun coup n’est possible', () => {
    expect(choisirCoupBot(position({}))).toBeNull();
  });

  it('préfère capturer plutôt qu’avancer', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5), 'ROUGE-1': piste(27), 'VERT-0': piste(30) }, des: [3] });
    expect(choisirCoupBot(etat, premier)?.pionId).toBe('ROUGE-1');
  });

  it('préfère écraser un blocage', () => {
    const etat = position({
      pions: { 'ROUGE-0': piste(21), 'ROUGE-1': piste(40), 'VERT-0': piste(22), 'VERT-1': piste(22) },
      des: [6, 6, 1],
    });
    expect(choisirCoupBot(etat, premier)?.type).toBe('ECRASER');
  });

  it('préfère arriver au centre', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 3), 'ROUGE-1': piste(30) }, des: [3] });
    expect(choisirCoupBot(etat, premier)?.destination).toEqual(arrive());
  });

  it('préfère sortir un pion plutôt que d’en avancer un autre de 6', () => {
    let etat = position({ pions: { 'ROUGE-0': piste(20) }, des: [6, 1] });
    // Le bot difficile peut jouer le 1 avant le 6 : on regarde la fin du tour.
    while (etat.phase === 'JOUER' && joueurActif(etat) === 'ROUGE') etat = jouer(etat, choisirCoupBot(etat, premier)!);
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(21));
    expect(etat.pions.filter((p) => p.couleur === 'ROUGE' && p.position.type === 'PISTE')).toHaveLength(2);
  });

  it('préfère rentrer dans sa maison plutôt que refaire un tour', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(48) }, des: [4] });
    expect(choisirCoupBot(etat, premier)?.destination).toEqual(maison('ROUGE', 2));
  });

  it('évite de finir à portée d’un adversaire', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(2), 'ROUGE-1': piste(30), 'VERT-0': piste(32) }, des: [3] });
    expect(estMenace(etat, piste(33), 'ROUGE')).toBe(true);
    expect(choisirCoupBot(etat, premier)?.pionId).toBe('ROUGE-0');
  });

  it('considère la case de départ adverse comme menacée tant que l’adversaire a un pion en base', () => {
    const etat = position({ pions: {} });
    expect(estMenace(etat, piste(13), 'ROUGE')).toBe(true);
  });

  it('un blocage n’est pas considéré comme menacé', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(33), 'ROUGE-1': piste(33), 'VERT-0': piste(30) } });
    expect(estMenace(etat, piste(33), 'ROUGE')).toBe(false);
  });

  it('à tous les niveaux, joue un coup permis', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5), 'ROUGE-1': piste(27), 'VERT-0': piste(30) }, des: [3] });
    for (const niveau of NIVEAUX_BOT) {
      expect(coupsPossibles(etat)).toContainEqual(choisirCoupBot(etat, Math.random, niveau));
    }
  });

  it('le bot facile joue parfois au hasard, même quand une capture est possible', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5), 'ROUGE-1': piste(27), 'VERT-0': piste(30) }, des: [3] });
    const tirages = [0, 0];
    const coup = choisirCoupBot(etat, () => tirages.shift() ?? 0, 'FACILE');
    expect(coup?.pionId).toBe(coupsPossibles(etat)[0].pionId);
    expect(coup?.captures).toEqual([]);
  });

  it('le bot difficile ne joue jamais au hasard', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5), 'ROUGE-1': piste(27), 'VERT-0': piste(30) }, des: [3] });
    expect(choisirCoupBot(etat, premier, 'DIFFICILE')?.pionId).toBe('ROUGE-1');
  });

  it('n’entre pas dans une maison adverse vide quand il peut avancer', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(9) }, des: [4] });
    expect(coupsPossibles(etat).some((c) => c.destination.type === 'MAISON')).toBe(true);
    for (const niveau of ['NORMAL', 'DIFFICILE'] as const) {
      // Une valeur aléatoire haute écarte la part de hasard du niveau Normal.
      expect(choisirCoupBot(etat, () => 0.99, niveau)?.destination).toEqual(piste(13));
    }
  });

  it('renonce plutôt que d’entrer se coincer dans une maison adverse vide', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(7), 'VERT-0': piste(12), 'VERT-1': piste(12) }, des: [5] });
    for (const niveau of ['NORMAL', 'DIFFICILE'] as const) {
      expect(choisirCoupBot(etat, () => 0.99, niveau)?.type).toBe('PASSER');
    }
  });
});
