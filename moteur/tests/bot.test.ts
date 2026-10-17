import { describe, expect, it } from 'vitest';
import { choisirCoupBot, estMenace } from '../src/bot.js';
import { arrive, maison, piste, position } from './outils.js';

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
    const etat = position({ pions: { 'ROUGE-0': piste(20) }, des: [6, 1] });
    expect(choisirCoupBot(etat, premier)?.type).toBe('SORTIR');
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
});
