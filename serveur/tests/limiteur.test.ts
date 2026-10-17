import { describe, expect, it } from 'vitest';
import { Limiteur } from '../src/limiteur.js';

describe('Limiteur de débit', () => {
  it('permet jusqu’au maximum puis refuse dans la même fenêtre', () => {
    const limiteur = new Limiteur(3, 1000);
    expect(limiteur.permettre('a', 0)).toBe(true);
    expect(limiteur.permettre('a', 100)).toBe(true);
    expect(limiteur.permettre('a', 200)).toBe(true);
    expect(limiteur.permettre('a', 300)).toBe(false);
  });

  it('repart à zéro à la fenêtre suivante', () => {
    const limiteur = new Limiteur(2, 1000);
    expect(limiteur.permettre('a', 0)).toBe(true);
    expect(limiteur.permettre('a', 500)).toBe(true);
    expect(limiteur.permettre('a', 900)).toBe(false);
    expect(limiteur.permettre('a', 1000)).toBe(true);
  });

  it('compte chaque clé séparément', () => {
    const limiteur = new Limiteur(1, 1000);
    expect(limiteur.permettre('a', 0)).toBe(true);
    expect(limiteur.permettre('b', 0)).toBe(true);
    expect(limiteur.permettre('a', 0)).toBe(false);
  });

  it('oublie une clé et nettoie les fenêtres expirées', () => {
    const limiteur = new Limiteur(1, 1000);
    limiteur.permettre('a', 0);
    limiteur.permettre('b', 0);
    expect(limiteur.taille).toBe(2);
    limiteur.oublier('a');
    expect(limiteur.taille).toBe(1);
    limiteur.nettoyer(2000);
    expect(limiteur.taille).toBe(0);
  });
});
