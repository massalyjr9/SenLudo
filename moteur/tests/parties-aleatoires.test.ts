import { describe, expect, it } from 'vitest';
import { choisirCoupBot } from '../src/bot.js';
import { cleCase } from '../src/plateau.js';
import { coupsPossibles, creerPartie, jouer, lancerDeAleatoire } from '../src/moteur.js';
import type { Couleur, EtatPartie } from '../src/types.js';
import { generateur } from './outils.js';

const LIMITE_ACTIONS = 200_000;

function verifierInvariants(etat: EtatPartie) {
  for (const couleur of etat.joueurs) {
    expect(etat.pions.filter((p) => p.couleur === couleur)).toHaveLength(4);
  }
  const couleursParCase = new Map<string, Set<Couleur>>();
  for (const pion of etat.pions) {
    const cle = cleCase(pion.position);
    if (cle === null) continue;
    const couleurs = couleursParCase.get(cle) ?? new Set<Couleur>();
    couleurs.add(pion.couleur);
    couleursParCase.set(cle, couleurs);
  }
  for (const couleurs of couleursParCase.values()) expect(couleurs.size).toBe(1);

  if (etat.phase === 'LANCER') {
    expect(etat.des.every((d) => d === 6)).toBe(true);
    expect(etat.des.length).toBeLessThan(6);
  }
  if (etat.phase === 'JOUER') expect(coupsPossibles(etat).length).toBeGreaterThan(0);
}

type Strategie = 'HASARD' | 'BOT';

function jouerPartie(joueurs: Couleur[], strategies: Strategie[], graine: number): EtatPartie {
  const aleatoire = generateur(graine);
  let etat = creerPartie(joueurs);
  for (let i = 0; i < LIMITE_ACTIONS && etat.phase !== 'TERMINEE'; i++) {
    if (etat.phase === 'LANCER') {
      etat = lancerDeAleatoire(etat, aleatoire);
    } else {
      const coups = coupsPossibles(etat);
      const coup =
        strategies[etat.tour] === 'BOT'
          ? choisirCoupBot(etat, aleatoire)!
          : coups[Math.floor(aleatoire() * coups.length)];
      etat = jouer(etat, coup);
    }
    verifierInvariants(etat);
  }
  return etat;
}

describe('Parties complètes jouées au hasard', () => {
  for (let graine = 1; graine <= 60; graine++) {
    const joueurs: Couleur[] = graine % 2 === 0 ? ['ROUGE', 'JAUNE'] : ['ROUGE', 'VERT', 'JAUNE', 'BLEU'];
    it(`partie ${graine} à ${joueurs.length} joueurs`, () => {
      const fin = jouerPartie(joueurs, joueurs.map(() => 'HASARD'), graine);
      expect(fin.phase).toBe('TERMINEE');
      expect(fin.gagnant).toBe(fin.classement[0]);
      expect([...fin.classement].sort()).toEqual([...joueurs].sort());
      expect(['VICTOIRE', 'CLASSE']).toContain(fin.evenement?.type);
    });
  }
});

describe('Parties complètes entre bots', () => {
  for (let graine = 1; graine <= 10; graine++) {
    it(`partie de bots ${graine}`, () => {
      const joueurs: Couleur[] = ['ROUGE', 'VERT', 'JAUNE', 'BLEU'];
      const fin = jouerPartie(joueurs, joueurs.map(() => 'BOT'), 1000 + graine);
      expect(fin.phase).toBe('TERMINEE');
    });
  }

  it('le bot bat nettement un joueur qui joue au hasard', () => {
    let victoiresBot = 0;
    const parties = 40;
    for (let graine = 1; graine <= parties; graine++) {
      const botEnPremier = graine % 2 === 0;
      const strategies: Strategie[] = botEnPremier ? ['BOT', 'HASARD'] : ['HASARD', 'BOT'];
      const fin = jouerPartie(['ROUGE', 'JAUNE'], strategies, 5000 + graine);
      const couleurBot = botEnPremier ? 'ROUGE' : 'JAUNE';
      if (fin.gagnant === couleurBot) victoiresBot++;
    }
    expect(victoiresBot).toBeGreaterThan(parties * 0.7);
  });
});
