import { describe, expect, it } from 'vitest';
import { FileAttente } from '../src/file-attente.js';

describe('File d’attente des parties rapides', () => {
  it('forme une partie dès que quatre joueurs attendent, dans l’ordre d’arrivée', () => {
    const file = new FileAttente(4, 45_000);
    ['a', 'b', 'c'].forEach((id, i) => file.ajouter(id, id.toUpperCase() + 'wa', i));
    expect(file.prendreGroupe(10)).toBeNull();
    file.ajouter('d', 'Dwa', 10);
    file.ajouter('e', 'Ewa', 11);
    expect(file.prendreGroupe(12)?.map((a) => a.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(file.ids()).toEqual(['e']);
  });

  it('après l’attente maximale, part avec au moins deux joueurs, jamais seul', () => {
    const file = new FileAttente(4, 45_000);
    file.ajouter('a', 'Awa', 0);
    expect(file.prendreGroupe(60_000)).toBeNull();
    file.ajouter('b', 'Bintou', 50_000);
    expect(file.prendreGroupe(44_999)).toBeNull();
    expect(file.prendreGroupe(45_000)?.map((a) => a.id)).toEqual(['a', 'b']);
    expect(file.longueur).toBe(0);
  });

  it('un joueur qui revient ne prend pas deux places, et peut quitter la file', () => {
    const file = new FileAttente(4, 45_000);
    file.ajouter('a', 'Awa', 0);
    file.ajouter('a', 'Awa N', 5);
    expect(file.longueur).toBe(1);
    expect(file.retirer('a')).toBe(true);
    expect(file.retirer('a')).toBe(false);
    expect(file.contient('a')).toBe(false);
  });
});
