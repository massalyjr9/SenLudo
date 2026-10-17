import { placesPour } from './configuration';

describe('Configuration d’une partie locale', () => {
  it('à 2 contre l’ordinateur, le bot est en face du joueur', () => {
    expect(placesPour({ mode: 'ORDINATEUR', nombre: 2, couleur: 'VERT', niveau: 'NORMAL' })).toEqual({
      ROUGE: 'ABSENT',
      VERT: 'HUMAIN',
      JAUNE: 'ABSENT',
      BLEU: 'BOT',
    });
  });

  it('à 4 contre l’ordinateur, trois bots', () => {
    const places = placesPour({ mode: 'ORDINATEUR', nombre: 4, couleur: 'JAUNE', niveau: 'NORMAL' });
    expect(Object.values(places).filter((p) => p === 'BOT')).toHaveLength(3);
    expect(places.JAUNE).toBe('HUMAIN');
  });

  it('entre amis, tout le monde est humain et la couleur choisie est ignorée', () => {
    expect(placesPour({ mode: 'AMIS', nombre: 3, couleur: 'BLEU', niveau: 'NORMAL' })).toEqual({
      ROUGE: 'HUMAIN',
      VERT: 'HUMAIN',
      JAUNE: 'HUMAIN',
      BLEU: 'ABSENT',
    });
  });
});
