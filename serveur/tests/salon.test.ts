import { describe, expect, it } from 'vitest';
import { cleCoup, coupsPossibles, joueurActif } from 'ludo-senegal-moteur';
import { Salon, nettoyerNom } from '../src/salon.js';

/** Dé truqué : renvoie les valeurs dans l'ordre, puis 1. */
function de(...valeurs: number[]) {
  return () => valeurs.shift() ?? 1;
}

function salonAvec(joueurs: string[], nombre = joueurs.length, tirage = de()) {
  const salon = new Salon('ABCDE', nombre, tirage);
  const participants = joueurs.map((nom) => {
    const r = salon.ajouter(nom);
    if (!r.ok) throw new Error(r.erreur);
    return r.valeur;
  });
  return { salon, participants };
}

describe('Salon', () => {
  it('attribue les couleurs face à face à 2 joueurs, et le premier est hôte', () => {
    const { salon, participants } = salonAvec(['Awa', 'Moussa']);
    expect(participants.map((p) => p.couleur)).toEqual(['ROUGE', 'JAUNE']);
    expect(salon.hote).toBe('ROUGE');
  });

  it('refuse un joueur de trop', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    expect(salon.ajouter('Fatou').ok).toBe(false);
  });

  it('seul l’hôte démarre, et il faut deux joueurs ou des bots', () => {
    const { salon } = salonAvec(['Awa'], 4);
    expect(salon.demarrer('ROUGE', false).ok).toBe(false);
    const avecBots = salon.demarrer('ROUGE', true);
    expect(avecBots.ok).toBe(true);
    expect(salon.etat?.joueurs).toEqual(['ROUGE', 'VERT', 'JAUNE', 'BLEU']);
    expect(salon.participants.filter((p) => p.bot)).toHaveLength(3);

    const autre = salonAvec(['Awa', 'Moussa']).salon;
    expect(autre.demarrer('JAUNE', false).ok).toBe(false);
  });

  it('une partie démarrée sans bots ne garde que les places occupées', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 4);
    salon.demarrer('ROUGE', false);
    expect(salon.etat?.joueurs).toEqual(['ROUGE', 'VERT']);
    expect(salon.ajouter('Fatou').ok).toBe(false);
  });

  it('le serveur tire le dé et refuse d’agir hors de son tour', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 2, de(6, 3));
    salon.demarrer('ROUGE', false);
    expect(salon.lancer('JAUNE').ok).toBe(false);
    expect(salon.lancer('ROUGE').ok).toBe(true);
    expect(salon.derniereAction).toEqual({ type: 'LANCER', valeur: 6 });
    salon.lancer('ROUGE');
    expect(salon.etat?.des).toEqual([6, 3]);
    expect(salon.lancer('ROUGE').ok).toBe(false);
  });

  it('valide les coups avec le moteur', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 2, de(6, 3));
    salon.demarrer('ROUGE', false);
    salon.lancer('ROUGE');
    salon.lancer('ROUGE');
    expect(salon.jouer('ROUGE', 'AVANCER|ROUGE-0|3|P3').ok).toBe(false);
    const sortie = coupsPossibles(salon.etat!).find((c) => c.type === 'SORTIR')!;
    expect(salon.jouer('JAUNE', cleCoup(sortie)).ok).toBe(false);
    expect(salon.jouer('ROUGE', cleCoup(sortie)).ok).toBe(true);
    expect(salon.derniereAction).toEqual({ type: 'COUP', coup: sortie });
  });

  it('un joueur déconnecté est remplacé par le bot, puis reprend sa place avec son jeton', () => {
    const { salon, participants } = salonAvec(['Awa', 'Moussa']);
    salon.demarrer('ROUGE', false);
    salon.deconnecter('ROUGE');
    expect(salon.tourAutomatique()).toBe(true);
    salon.jouerAutomatiquement();
    expect(salon.derniereAction?.type).toBe('LANCER');

    expect(salon.reprendre('mauvais-jeton')).toBeNull();
    expect(salon.reprendre(participants[0].jeton)?.couleur).toBe('ROUGE');
    expect(salon.tourAutomatique()).toBe(false);
  });

  it('quitter avant le départ libère la place et passe l’hôte au suivant', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    salon.quitter('ROUGE');
    expect(salon.participants.map((p) => p.couleur)).toEqual(['JAUNE']);
    expect(salon.hote).toBe('JAUNE');
  });

  it('quitter pendant la partie laisse un bot à sa place', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    salon.demarrer('ROUGE', false);
    salon.quitter('JAUNE');
    expect(salon.participant('JAUNE')?.bot).toBe(true);
  });

  it('une partie entre bots va jusqu’au bout', () => {
    const { salon } = salonAvec(['Awa'], 4, () => 1 + Math.floor(Math.random() * 6));
    salon.demarrer('ROUGE', true);
    salon.quitter('ROUGE');
    for (let i = 0; i < 100_000 && salon.etat!.phase !== 'TERMINEE'; i++) {
      expect(salon.tourAutomatique()).toBe(true);
      salon.jouerAutomatiquement();
    }
    expect(salon.etat!.phase).toBe('TERMINEE');
    expect(salon.etat!.gagnant).toBe(joueurActif(salon.etat!));
  });

  it('nettoie les noms', () => {
    expect(nettoyerNom('  Awa   Ndiaye ')).toBe('Awa Ndiaye');
    expect(nettoyerNom('A')).toBeNull();
    expect(nettoyerNom(42)).toBeNull();
    expect(nettoyerNom('x'.repeat(40))).toHaveLength(16);
  });
});
