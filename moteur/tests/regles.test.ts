import { describe, expect, it } from 'vitest';
import {
  cheminCoup,
  classementFinal,
  cleCoup,
  coupAutomatique,
  coupsPossibles,
  creerPartie,
  disqualifier,
  jouer,
  joueurActif,
  joueursEnCourse,
  lancerDe,
  terminerPartie,
} from '../src/moteur.js';
import { ESSAIS_MAX_SANS_PION } from '../src/plateau.js';
import type { Coup } from '../src/types.js';
import { arrive, coupsDe, generateur, maison, piste, position, positionDe, prisonnier } from './outils.js';

function lancerSerie(valeurs: number[]) {
  return valeurs.reduce((etat, v) => lancerDe(etat, v), creerPartie(['ROUGE', 'VERT']));
}

function trouver(coups: Coup[], predicat: (c: Coup) => boolean): Coup {
  const coup = coups.find(predicat);
  if (!coup) throw new Error('Coup attendu introuvable');
  return coup;
}

describe('Création de la partie', () => {
  it('place tous les pions en base, le premier joueur doit lancer', () => {
    const etat = creerPartie(['ROUGE', 'VERT', 'JAUNE', 'BLEU']);
    expect(etat.pions).toHaveLength(16);
    expect(etat.pions.every((p) => p.position.type === 'BASE')).toBe(true);
    expect(etat.phase).toBe('LANCER');
    expect(joueurActif(etat)).toBe('ROUGE');
  });

  it('refuse moins de 2 joueurs, plus de 4 ou une couleur en double', () => {
    expect(() => creerPartie(['ROUGE'])).toThrow();
    expect(() => creerPartie(['ROUGE', 'ROUGE'])).toThrow();
    expect(() => creerPartie(['ROUGE', 'VERT', 'JAUNE', 'BLEU', 'ROUGE'])).toThrow();
  });
});

describe('Le dé', () => {
  it('un 6 oblige à relancer sans se déplacer', () => {
    const etat = lancerSerie([6]);
    expect(etat.phase).toBe('LANCER');
    expect(etat.des).toEqual([6]);
    expect(joueurActif(etat)).toBe('ROUGE');
  });

  it('la série s’arrête au premier résultat qui n’est pas un 6 (6, 6, 3)', () => {
    const etat = lancerSerie([6, 6, 3]);
    expect(etat.phase).toBe('JOUER');
    expect(etat.des).toEqual([6, 6, 3]);
    expect(joueurActif(etat)).toBe('ROUGE');
  });

  it('six 6 d’affilée sont perdus et la main passe', () => {
    const etat = lancerSerie([6, 6, 6, 6, 6, 6]);
    expect(etat.evenement).toEqual({ type: 'SIX_PERDUS', couleur: 'ROUGE' });
    expect(joueurActif(etat)).toBe('VERT');
    expect(etat.phase).toBe('LANCER');
    expect(etat.des).toEqual([]);
  });

  it('refuse un lancer hors de la phase LANCER ou une valeur invalide', () => {
    expect(() => lancerDe(lancerSerie([6, 3]), 2)).toThrow();
    expect(() => lancerDe(creerPartie(['ROUGE', 'VERT']), 7)).toThrow();
    expect(() => lancerDe(creerPartie(['ROUGE', 'VERT']), 0)).toThrow();
  });

  it('sans coup possible, les valeurs sont perdues et la main passe', () => {
    // Le seul pion en jeu est bloqué : un blocage vert l'empêche d'avancer de 4.
    const etat = lancerDe(position({ pions: { 'ROUGE-0': piste(10), 'VERT-0': piste(12), 'VERT-1': piste(12) } }), 4);
    expect(etat.evenement).toEqual({ type: 'DES_PERDUS', couleur: 'ROUGE' });
    expect(joueurActif(etat)).toBe('VERT');
  });
});

describe('Essais en plus quand aucun pion n’est en jeu', () => {
  // Tirages forcés : 0 accorde toujours un essai de plus, 0.99 n'en accorde jamais.
  const toujours = () => 0;
  const jamais = () => 0.99;
  const depart = () => creerPartie(['ROUGE', 'VERT']);

  it('pions tous en base : un lancer raté peut être suivi d’un autre essai', () => {
    const premier = lancerDe(depart(), 4, toujours);
    expect(premier.phase).toBe('LANCER');
    expect(joueurActif(premier)).toBe('ROUGE');
    expect(premier.des).toEqual([]);
    expect(premier.essais).toBe(1);

    const fin = lancerDe(premier, 2, jamais);
    expect(fin.evenement).toEqual({ type: 'DES_PERDUS', couleur: 'ROUGE' });
    expect(joueurActif(fin)).toBe('VERT');
    expect(fin.essais).toBe(0);
  });

  it('jamais plus de 5 lancers, même avec les tirages les plus favorables', () => {
    let etat = depart();
    for (let i = 1; i < ESSAIS_MAX_SANS_PION; i++) etat = lancerDe(etat, 4, toujours);
    expect(joueurActif(etat)).toBe('ROUGE');
    expect(joueurActif(lancerDe(etat, 4, toujours))).toBe('VERT');
  });

  it('le nombre d’essais est tiré entre 1 et 5, chacun aussi souvent', () => {
    const aleatoire = generateur(7);
    const compte = [0, 0, 0, 0, 0, 0];
    const tours = 20000;
    for (let t = 0; t < tours; t++) {
      let etat = depart();
      let lancers = 0;
      while (joueurActif(etat) === 'ROUGE') {
        etat = lancerDe(etat, 4, aleatoire);
        lancers++;
      }
      compte[lancers]++;
    }
    expect(compte[0]).toBe(0);
    for (let n = 1; n <= ESSAIS_MAX_SANS_PION; n++) expect(compte[n] / tours).toBeCloseTo(0.2, 1);
  });

  it('un 6 à l’essai suivant lance une série normale', () => {
    const etat = [3, 6, 4].reduce((e, v) => lancerDe(e, v, toujours), depart());
    expect(etat.phase).toBe('JOUER');
    expect(etat.des).toEqual([6, 4]);
    expect(coupsPossibles(etat).some((c) => c.type === 'SORTIR')).toBe(true);
  });

  it('compte aussi les pions prisonniers ou arrivés comme hors jeu', () => {
    const etat = lancerDe(position({ pions: { 'ROUGE-0': arrive(), 'ROUGE-1': prisonnier('VERT') } }), 4, toujours);
    expect(etat.phase).toBe('LANCER');
    expect(joueurActif(etat)).toBe('ROUGE');
  });

  it('un seul lancer dès qu’un pion est sur la piste ou dans une maison', () => {
    const surPiste = position({ pions: { 'ROUGE-0': piste(10), 'VERT-0': piste(12), 'VERT-1': piste(12) } });
    expect(joueurActif(lancerDe(surPiste, 4, toujours))).toBe('VERT');
    const intrus = position({ pions: { 'ROUGE-0': maison('VERT', 3) } });
    expect(joueurActif(lancerDe(intrus, 4, toujours))).toBe('VERT');
  });

  it('pas d’essai en plus après une série de 6 : 6 puis 4 se joue', () => {
    const etat = [6, 4].reduce((e, v) => lancerDe(e, v, toujours), depart());
    expect(etat.phase).toBe('JOUER');
    expect(etat.essais).toBe(0);
  });

  it('la relance après un pion arrivé au centre repart de zéro essai', () => {
    const etat = { ...position({ pions: { 'ROUGE-0': maison('ROUGE', 5) }, des: [1] }), essais: 4 };
    const apres = jouer(etat, coupsPossibles(etat)[0]);
    expect(apres.evenement).toEqual({ type: 'RELANCE', couleur: 'ROUGE' });
    expect(apres.essais).toBe(0);
    expect(joueurActif(lancerDe(apres, 2, toujours))).toBe('ROUGE');
  });
});

describe('Sortir et avancer', () => {
  it('il faut un 6 pour sortir un pion sur sa case de départ', () => {
    const etat = position({ des: [6, 2] });
    const sortie = trouver(coupsPossibles(etat), (c) => c.type === 'SORTIR' && c.pionId === 'ROUGE-0');
    expect(sortie.destination).toEqual(piste(0));
    expect(coupsPossibles(position({ des: [5] }))).toEqual([]);
  });

  it('le joueur répartit les valeurs entre ses pions, un même pion peut toutes les prendre', () => {
    let etat = position({ pions: { 'ROUGE-0': piste(5) }, des: [6, 3] });
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0' && c.des[0] === 3));
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(8));
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0' && c.des[0] === 6));
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(14));
    expect(joueurActif(etat)).toBe('VERT');
  });

  it('les valeurs peuvent aussi aller à des pions différents', () => {
    let etat = position({ pions: { 'ROUGE-0': piste(5) }, des: [6, 3] });
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.type === 'SORTIR' && c.pionId === 'ROUGE-1'));
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0'));
    expect(positionDe(etat, 'ROUGE-1')).toEqual(piste(0));
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(8));
  });

  it('un pion avance exactement de la valeur choisie', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(20) }, des: [5] });
    expect(coupsDe(coupsPossibles(etat), 'ROUGE-0').map((c) => c.destination)).toEqual([piste(25)]);
  });

  it('refuse un coup qui n’est pas dans les coups possibles', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5) }, des: [3] });
    const triche: Coup = { type: 'AVANCER', pionId: 'ROUGE-0', des: [3], destination: piste(9), captures: [] };
    expect(() => jouer(etat, triche)).toThrow('Coup interdit');
  });

  it('jouer ne modifie pas l’état d’origine', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(5) }, des: [3] });
    const copie = JSON.parse(JSON.stringify(etat));
    jouer(etat, coupsPossibles(etat)[0]);
    expect(etat).toEqual(copie);
  });

  it('cleCoup identifie un coup de façon stable', () => {
    const coup: Coup = { type: 'AVANCER', pionId: 'ROUGE-0', des: [3], destination: piste(8), captures: [] };
    expect(cleCoup(coup)).toBe('AVANCER|ROUGE-0|3|P8');
    expect(cleCoup({ ...coup })).toBe(cleCoup(coup));
  });

  it('cheminCoup donne les cases traversées, destination comprise', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(48) }, des: [4] });
    const rentrer = trouver(coupsPossibles(etat), (c) => c.destination.type === 'MAISON');
    expect(cheminCoup(etat, rentrer)).toEqual([piste(49), piste(50), maison('ROUGE', 1), maison('ROUGE', 2)]);
  });
});

describe('Capture et prison', () => {
  it('tomber pile sur un pion adverse le capture', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(10), 'VERT-0': piste(30) }, des: [3] });
    const autre = position({ pions: { 'ROUGE-0': piste(27), 'VERT-0': piste(30) }, des: [3] });
    const coup = coupsDe(coupsPossibles(autre), 'ROUGE-0')[0];
    expect(coup.captures).toEqual(['VERT-0']);
    expect(coupsDe(coupsPossibles(etat), 'ROUGE-0')[0].captures).toEqual([]);
  });

  it('le pion capturé est prisonnier dans la base de celui qui l’a capturé', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(27), 'VERT-0': piste(30) }, des: [3] });
    const apres = jouer(etat, coupsPossibles(etat).find((c) => c.pionId === 'ROUGE-0')!);
    expect(positionDe(apres, 'VERT-0')).toEqual(prisonnier('ROUGE'));
    expect(positionDe(apres, 'ROUGE-0')).toEqual(piste(30));
  });

  it('dépasser un pion adverse ne le capture pas', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(27), 'VERT-0': piste(29) }, des: [4] });
    const apres = jouer(etat, coupsDe(coupsPossibles(etat), 'ROUGE-0')[0]);
    expect(positionDe(apres, 'VERT-0')).toEqual(piste(29));
    expect(positionDe(apres, 'ROUGE-0')).toEqual(piste(31));
  });

  it('il n’y a pas de case protégée : capture sur la case de départ en sortant', () => {
    const etat = position({ pions: { 'VERT-0': piste(0) }, des: [6, 2] });
    const sortie = trouver(coupsPossibles(etat), (c) => c.type === 'SORTIR');
    expect(sortie.captures).toEqual(['VERT-0']);
  });

  it('une capture faite avec une valeur autre que 6 fait relancer', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(27), 'VERT-0': piste(30) }, des: [3] });
    const apres = jouer(etat, coupsDe(coupsPossibles(etat), 'ROUGE-0')[0]);
    expect(joueurActif(apres)).toBe('ROUGE');
    expect(apres.phase).toBe('LANCER');
    expect(apres.des).toEqual([]);
    expect(apres.relance).toBe(false);
    expect(apres.evenement).toEqual({ type: 'RELANCE', couleur: 'ROUGE' });
  });

  it('une capture faite avec un 6 ne donne pas de relance en plus', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(24), 'VERT-0': piste(30) }, des: [6] });
    const apres = jouer(etat, trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0' && c.captures.length > 0));
    expect(joueurActif(apres)).toBe('VERT');
  });

  it('la relance se prend après avoir joué les valeurs restantes', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(28), 'ROUGE-1': piste(10), 'VERT-0': piste(30) }, des: [6, 2] });
    const apresCapture = jouer(etat, trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0' && c.des[0] === 2));
    expect(apresCapture.phase).toBe('JOUER');
    expect(apresCapture.relance).toBe(true);
    expect(apresCapture.des).toEqual([6]);
    const fin = jouer(apresCapture, coupsDe(coupsPossibles(apresCapture), 'ROUGE-1')[0]);
    expect(joueurActif(fin)).toBe('ROUGE');
    expect(fin.phase).toBe('LANCER');
  });

  it('avec un 6, le prisonnier peut être libéré au lieu de jouer un autre pion', () => {
    const etat = position({
      pions: { 'VERT-0': prisonnier('ROUGE'), 'VERT-1': piste(20) },
      actif: 'VERT',
      des: [6, 1],
    });
    const coups = coupsPossibles(etat);
    expect(coups.some((c) => c.type === 'LIBERER' && c.pionId === 'VERT-0')).toBe(true);
    expect(coups.some((c) => c.type === 'AVANCER' && c.pionId === 'VERT-1' && c.des[0] === 6)).toBe(true);
  });

  it('le pion libéré revient dans sa base et il faut un autre 6 pour le sortir', () => {
    let etat = position({ pions: { 'VERT-0': prisonnier('ROUGE'), 'VERT-1': piste(20), 'VERT-2': piste(30), 'VERT-3': piste(40) }, actif: 'VERT', des: [6, 1] });
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.type === 'LIBERER'));
    expect(positionDe(etat, 'VERT-0')).toEqual({ type: 'BASE' });
    expect(coupsDe(coupsPossibles(etat), 'VERT-0')).toEqual([]);

    let deuxSix = position({ pions: { 'VERT-0': prisonnier('ROUGE') }, actif: 'VERT', des: [6, 6, 1] });
    deuxSix = jouer(deuxSix, trouver(coupsPossibles(deuxSix), (c) => c.type === 'LIBERER'));
    const sortie = trouver(coupsPossibles(deuxSix), (c) => c.type === 'SORTIR' && c.pionId === 'VERT-0');
    expect(sortie.destination).toEqual(piste(13));
  });
});

describe('Blocage', () => {
  it('un adversaire ne peut ni s’arrêter sur un blocage ni le dépasser', () => {
    const pions = { 'ROUGE-0': piste(20), 'VERT-0': piste(22), 'VERT-1': piste(22) };
    expect(coupsDe(coupsPossibles(position({ pions, des: [2] })), 'ROUGE-0')).toEqual([]);
    expect(coupsDe(coupsPossibles(position({ pions, des: [4] })), 'ROUGE-0')).toEqual([]);
    expect(coupsDe(coupsPossibles(position({ pions, des: [1] })), 'ROUGE-0')).toHaveLength(1);
  });

  it('on ne peut pas sortir sur un blocage adverse posé sur sa case de départ', () => {
    const etat = position({ pions: { 'VERT-0': piste(0), 'VERT-1': piste(0) }, des: [6, 1] });
    expect(coupsPossibles(etat).some((c) => c.type === 'SORTIR')).toBe(false);
  });

  it('un blocage ne gêne pas les pions de sa propre couleur', () => {
    const pions = { 'ROUGE-0': piste(20), 'ROUGE-1': piste(22), 'ROUGE-2': piste(22) };
    expect(coupsDe(coupsPossibles(position({ pions, des: [2] })), 'ROUGE-0')[0].destination).toEqual(piste(22));
    expect(coupsDe(coupsPossibles(position({ pions, des: [4] })), 'ROUGE-0')[0].destination).toEqual(piste(24));
  });

  it('un blocage de 2 pions s’écrase avec deux 6, depuis la case juste derrière', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(21), 'VERT-0': piste(22), 'VERT-1': piste(22) }, des: [6, 6, 1] });
    const ecraser = trouver(coupsPossibles(etat), (c) => c.type === 'ECRASER');
    expect(ecraser.des).toEqual([6, 6]);
    expect(ecraser.captures.sort()).toEqual(['VERT-0', 'VERT-1']);
    const apres = jouer(etat, ecraser);
    expect(positionDe(apres, 'ROUGE-0')).toEqual(piste(22));
    expect(positionDe(apres, 'VERT-0')).toEqual(prisonnier('ROUGE'));
    expect(positionDe(apres, 'VERT-1')).toEqual(prisonnier('ROUGE'));
    expect(apres.des).toEqual([1]);
  });

  it('un blocage de 3 pions demande trois 6', () => {
    const pions = { 'ROUGE-0': piste(21), 'VERT-0': piste(22), 'VERT-1': piste(22), 'VERT-2': piste(22) };
    expect(coupsPossibles(position({ pions, des: [6, 6, 2] })).some((c) => c.type === 'ECRASER')).toBe(false);
    const ecraser = trouver(coupsPossibles(position({ pions, des: [6, 6, 6, 2] })), (c) => c.type === 'ECRASER');
    expect(ecraser.des).toEqual([6, 6, 6]);
    expect(ecraser.captures).toHaveLength(3);
  });

  it('un blocage de 4 pions demande quatre 6', () => {
    const pions = { 'ROUGE-0': piste(21), 'VERT-0': piste(22), 'VERT-1': piste(22), 'VERT-2': piste(22), 'VERT-3': piste(22) };
    expect(coupsPossibles(position({ pions, des: [6, 6, 6, 2] })).some((c) => c.type === 'ECRASER')).toBe(false);
    const ecraser = trouver(coupsPossibles(position({ pions, des: [6, 6, 6, 6, 2] })), (c) => c.type === 'ECRASER');
    expect(ecraser.des).toEqual([6, 6, 6, 6]);
    expect(ecraser.captures).toHaveLength(4);
  });

  it('pour écraser, il faut être à 1 case derrière le blocage', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(20), 'VERT-0': piste(22), 'VERT-1': piste(22) }, des: [6, 6, 1] });
    expect(coupsPossibles(etat).some((c) => c.type === 'ECRASER')).toBe(false);
  });
});

describe('Arrivée devant la maison', () => {
  it('devant sa maison, le pion choisit entre rentrer et refaire un tour', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(48) }, des: [4] });
    const destinations = coupsDe(coupsPossibles(etat), 'ROUGE-0').map((c) => c.destination);
    expect(destinations).toContainEqual(piste(0));
    expect(destinations).toContainEqual(maison('ROUGE', 2));
    expect(destinations).toHaveLength(2);
  });

  it('le choix revient à chaque passage', () => {
    let etat = position({ pions: { 'ROUGE-0': piste(48), 'ROUGE-1': piste(30) }, des: [4] });
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.destination.type === 'PISTE' && c.pionId === 'ROUGE-0'));
    const tourSuivant = position({ pions: { 'ROUGE-0': piste(49) }, des: [3] });
    const destinations = coupsPossibles(tourSuivant).map((c) => c.destination);
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(0));
    expect(destinations).toContainEqual(piste(0));
    expect(destinations).toContainEqual(maison('ROUGE', 2));
  });

  it('il faut le nombre exact pour arriver au centre', () => {
    const pions = { 'ROUGE-0': maison('ROUGE', 4) };
    expect(coupsDe(coupsPossibles(position({ pions, des: [2] })), 'ROUGE-0')[0].destination).toEqual(arrive());
    expect(coupsDe(coupsPossibles(position({ pions, des: [3] })), 'ROUGE-0')).toEqual([]);
  });

  it('les valeurs qui ne peuvent plus servir sont perdues', () => {
    const etat = position({
      pions: { 'ROUGE-0': maison('ROUGE', 2), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': arrive() },
      des: [6, 1],
    });
    const apres = jouer(etat, coupsPossibles(etat)[0]);
    expect(positionDe(apres, 'ROUGE-0')).toEqual(maison('ROUGE', 3));
    expect(apres.evenement).toEqual({ type: 'DES_PERDUS', couleur: 'ROUGE' });
    expect(joueurActif(apres)).toBe('VERT');
  });

  it('on peut entrer dans la maison adverse pour y capturer un pion en tombant pile dessus', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(9), 'VERT-0': maison('VERT', 2) }, des: [4] });
    const coups = coupsDe(coupsPossibles(etat), 'ROUGE-0');
    const entrer = trouver(coups, (c) => c.destination.type === 'MAISON');
    expect(entrer.destination).toEqual(maison('VERT', 2));
    expect(entrer.captures).toEqual(['VERT-0']);
    expect(coups.map((c) => c.destination)).toContainEqual(piste(13));
  });

  it('on n’entre pas dans une maison adverse sans y capturer', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(9), 'VERT-0': maison('VERT', 3) }, des: [4] });
    expect(coupsDe(coupsPossibles(etat), 'ROUGE-0').map((c) => c.destination)).toEqual([piste(13)]);
  });

  it('l’intrus ne peut plus avancer et chaque 6 le fait reculer d’une case', () => {
    const pions = { 'ROUGE-0': maison('VERT', 2) };
    expect(coupsDe(coupsPossibles(position({ pions, des: [3] })), 'ROUGE-0')).toEqual([]);
    const recul = coupsDe(coupsPossibles(position({ pions, des: [6, 3] })), 'ROUGE-0');
    expect(recul).toHaveLength(1);
    expect(recul[0].type).toBe('RECULER');
    expect(recul[0].destination).toEqual(maison('VERT', 1));
  });

  it('sorti du couloir, l’intrus rejoue normalement', () => {
    let etat = position({ pions: { 'ROUGE-0': maison('VERT', 1) }, des: [6, 2] });
    etat = jouer(etat, trouver(coupsPossibles(etat), (c) => c.type === 'RECULER'));
    expect(positionDe(etat, 'ROUGE-0')).toEqual(piste(11));
    const avancer = trouver(coupsPossibles(etat), (c) => c.pionId === 'ROUGE-0' && c.type === 'AVANCER');
    expect(avancer.destination).toEqual(piste(13));
  });

  it('un intrus qui recule sur un pion adverse le capture', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('VERT', 2), 'VERT-1': maison('VERT', 1) }, des: [6, 1] });
    const recul = trouver(coupsPossibles(etat), (c) => c.type === 'RECULER');
    expect(recul.captures).toEqual(['VERT-1']);
  });

  it('le propriétaire de la maison peut capturer l’intrus', () => {
    const etat = position({
      pions: { 'VERT-0': piste(10), 'ROUGE-0': maison('VERT', 2) },
      actif: 'VERT',
      des: [3],
    });
    const capture = trouver(coupsPossibles(etat), (c) => c.destination.type === 'MAISON');
    expect(capture.captures).toEqual(['ROUGE-0']);
    expect(positionDe(jouer(etat, capture), 'ROUGE-0')).toEqual(prisonnier('VERT'));
  });
});

describe('Fin de partie', () => {
  it('le premier joueur dont les 4 pions sont au centre gagne', () => {
    const etat = position({
      pions: { 'ROUGE-0': maison('ROUGE', 5), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': arrive() },
      des: [1],
    });
    const fin = jouer(etat, coupsPossibles(etat)[0]);
    expect(fin.phase).toBe('TERMINEE');
    expect(fin.gagnant).toBe('ROUGE');
    expect(fin.evenement).toEqual({ type: 'VICTOIRE', couleur: 'ROUGE' });
    expect(coupsPossibles(fin)).toEqual([]);
    expect(() => lancerDe(fin, 3)).toThrow();
  });
});

describe('Coup automatique', () => {
  it('sort seul un pion quand tous sont en base, puis laisse choisir la suite (6, 6, 3)', () => {
    const etat = lancerSerie([6, 6, 3]);
    const coup = coupAutomatique(etat, () => 0.6);
    expect(coup?.type).toBe('SORTIR');
    expect(coup?.pionId).toBe('ROUGE-2');
    const apres = jouer(etat, coup!);
    expect(apres.des).toEqual([6, 3]);
    expect(coupAutomatique(apres)).toBeNull();
  });

  it('joue seul le dernier pion quand il n’a qu’un coup', () => {
    const etat = position({
      pions: { 'ROUGE-0': arrive(), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': piste(10) },
      des: [4],
    });
    expect(coupAutomatique(etat)).toMatchObject({ type: 'AVANCER', pionId: 'ROUGE-3', des: [4] });
  });

  it('traite deux pions d’un même blocage comme interchangeables', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(10), 'ROUGE-1': piste(10) }, des: [3] });
    expect(coupAutomatique(etat)?.destination).toEqual(piste(13));
  });

  it('joue seul le dernier pion quand l’ordre des valeurs ne change rien (6 puis 3)', () => {
    const etat = position({
      pions: { 'ROUGE-0': arrive(), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': piste(10) },
      des: [6, 3],
    });
    const coup = coupAutomatique(etat);
    expect(coup?.pionId).toBe('ROUGE-3');
    const fin = jouer(jouer(etat, coup!), coupAutomatique(jouer(etat, coup!))!);
    expect(positionDe(fin, 'ROUGE-3')).toEqual(piste(19));
  });

  it('joue seul l’unique pion sorti quand les autres sont en base et que le dé n’a pas fait 6', () => {
    const etat = position({ pions: { 'ROUGE-0': piste(10) }, des: [4] });
    expect(coupAutomatique(etat)).toMatchObject({ pionId: 'ROUGE-0', destination: piste(14) });
  });

  it('laisse choisir si l’ordre change le résultat (une capture en chemin)', () => {
    const etat = position({
      pions: { 'ROUGE-0': arrive(), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': piste(10), 'VERT-0': piste(13) },
      des: [6, 3],
    });
    expect(coupAutomatique(etat)).toBeNull();
  });

  it('laisse choisir dès que deux coups mènent à des résultats différents', () => {
    expect(coupAutomatique(position({ pions: { 'ROUGE-0': piste(10), 'ROUGE-1': piste(20) }, des: [3] }))).toBeNull();
    expect(coupAutomatique(position({ pions: { 'ROUGE-0': piste(10) }, des: [6, 4] }))).toBeNull();
  });
});

describe('À un pas du centre', () => {
  it('un 6 fait redescendre le pion de 5 pas, sur la case d’entrée de sa maison', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 5) }, des: [6, 1] });
    const recul = trouver(coupsPossibles(etat), (c) => c.type === 'RECULER');
    expect(recul).toMatchObject({ pionId: 'ROUGE-0', des: [6], destination: piste(50) });
    expect(cheminCoup(etat, recul)).toEqual([maison('ROUGE', 4), maison('ROUGE', 3), maison('ROUGE', 2), maison('ROUGE', 1), piste(50)]);
    // Avec le 1, il peut aussi aller au centre.
    expect(trouver(coupsPossibles(etat), (c) => c.des[0] === 1).destination).toEqual(arrive());
  });

  it('redescendu, il peut rentrer dans sa maison ou refaire un tour avec la valeur suivante', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 5) }, des: [6, 3] });
    const apres = jouer(etat, trouver(coupsPossibles(etat), (c) => c.type === 'RECULER'));
    const destinations = coupsPossibles(apres).map((c) => c.destination);
    expect(destinations).toContainEqual(maison('ROUGE', 3));
    expect(destinations).toContainEqual(piste(1));
  });

  it('capture le pion adverse posé sur la case d’entrée', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 5), 'VERT-0': piste(50) }, des: [6, 2] });
    expect(trouver(coupsPossibles(etat), (c) => c.type === 'RECULER').captures).toEqual(['VERT-0']);
  });

  it('plus bas dans la maison, un 6 ne fait pas reculer', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 4) }, des: [6, 2] });
    expect(coupsPossibles(etat).some((c) => c.type === 'RECULER')).toBe(false);
  });
});

describe('Relance après un pion arrivé au centre (omé)', () => {
  it('arriver au centre avec le nombre exact fait relancer', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 2) }, des: [4] });
    const apres = jouer(etat, coupsDe(coupsPossibles(etat), 'ROUGE-0')[0]);
    expect(positionDe(apres, 'ROUGE-0')).toEqual(arrive());
    expect(joueurActif(apres)).toBe('ROUGE');
    expect(apres.phase).toBe('LANCER');
    expect(apres.evenement).toEqual({ type: 'RELANCE', couleur: 'ROUGE' });
  });

  it('la relance tient même si les valeurs restantes sont perdues', () => {
    const etat = position({ pions: { 'ROUGE-0': maison('ROUGE', 5) }, des: [1, 3] });
    const apres = jouer(etat, trouver(coupsPossibles(etat), (c) => c.des[0] === 1));
    expect(joueurActif(apres)).toBe('ROUGE');
    expect(apres.phase).toBe('LANCER');
  });

  it('le dernier pion arrivé termine la course : pas de relance', () => {
    const etat = position({
      joueurs: ['ROUGE', 'VERT', 'JAUNE'],
      pions: { 'ROUGE-0': arrive(), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': maison('ROUGE', 5) },
      des: [1],
    });
    const apres = jouer(etat, coupsPossibles(etat)[0]);
    expect(joueurActif(apres)).toBe('VERT');
  });
});

describe('Classement', () => {
  const presqueFini = { 'ROUGE-0': arrive(), 'ROUGE-1': arrive(), 'ROUGE-2': arrive(), 'ROUGE-3': maison('ROUGE', 5) };

  it('à plus de deux, la partie continue après le premier arrivé, qui ne rejoue plus', () => {
    const etat = position({ joueurs: ['ROUGE', 'VERT', 'JAUNE'], pions: presqueFini, des: [1] });
    const apres = jouer(etat, coupsPossibles(etat)[0]);
    expect(apres.phase).toBe('LANCER');
    expect(apres.gagnant).toBe('ROUGE');
    expect(apres.classement).toEqual(['ROUGE']);
    expect(apres.evenement).toEqual({ type: 'VICTOIRE', couleur: 'ROUGE' });
    expect(joueurActif(apres)).toBe('VERT');
    expect(joueursEnCourse(apres)).toEqual(['VERT', 'JAUNE']);

    // Jaune n'a aucun pion en jeu : sans essai en plus, son lancer raté passe la main à Vert.
    const tourJaune = lancerDe({ ...apres, tour: 2 }, 3, () => 0.99);
    expect(joueurActif(tourJaune)).toBe('VERT');
  });

  it('quand l’avant-dernier arrive, le dernier prend la dernière place et la partie s’arrête', () => {
    const etat = {
      ...position({
        joueurs: ['ROUGE', 'VERT', 'JAUNE'],
        pions: { 'VERT-0': arrive(), 'VERT-1': arrive(), 'VERT-2': arrive(), 'VERT-3': maison('VERT', 5) },
        actif: 'VERT',
        des: [1],
      }),
      classement: ['ROUGE' as const],
      gagnant: 'ROUGE' as const,
    };
    const fin = jouer(etat, coupsPossibles(etat)[0]);
    expect(fin.phase).toBe('TERMINEE');
    expect(fin.evenement).toEqual({ type: 'CLASSE', couleur: 'VERT' });
    expect(fin.classement).toEqual(['ROUGE', 'VERT', 'JAUNE']);
  });
});

describe('Disqualification', () => {
  it('retire ses pions, libère ses prisonniers et passe la main s’il devait jouer', () => {
    const etat = position({
      joueurs: ['ROUGE', 'VERT', 'JAUNE'],
      pions: { 'ROUGE-0': piste(5), 'VERT-0': prisonnier('ROUGE'), 'JAUNE-0': piste(30) },
    });
    const apres = disqualifier(etat, 'ROUGE');
    expect(apres.pions.some((p) => p.couleur === 'ROUGE')).toBe(false);
    expect(positionDe(apres, 'VERT-0')).toEqual({ type: 'BASE' });
    expect(apres.disqualifies).toEqual(['ROUGE']);
    expect(apres.evenement).toEqual({ type: 'DISQUALIFIE', couleur: 'ROUGE' });
    expect(joueurActif(apres)).toBe('VERT');
    expect(apres.phase).toBe('LANCER');
  });

  it('ne change pas le tour d’un autre joueur', () => {
    const etat = position({ joueurs: ['ROUGE', 'VERT', 'JAUNE'], actif: 'VERT', des: [3], pions: { 'VERT-0': piste(14) } });
    const apres = disqualifier(etat, 'JAUNE');
    expect(joueurActif(apres)).toBe('VERT');
    expect(apres.des).toEqual([3]);
  });

  it('à deux, l’autre joueur gagne et le disqualifié est dernier', () => {
    const fin = disqualifier(creerPartie(['ROUGE', 'JAUNE']), 'ROUGE');
    expect(fin.phase).toBe('TERMINEE');
    expect(fin.gagnant).toBe('JAUNE');
    expect(classementFinal(fin)).toEqual(['JAUNE', 'ROUGE']);
  });

  it('les disqualifiés sont classés après tous les autres, le premier disqualifié en dernier', () => {
    let etat = creerPartie(['ROUGE', 'VERT', 'JAUNE', 'BLEU']);
    etat = disqualifier(etat, 'VERT');
    etat = disqualifier(etat, 'ROUGE');
    expect(classementFinal(etat)).toEqual(['JAUNE', 'BLEU', 'ROUGE', 'VERT']);
    expect(disqualifier(etat, 'VERT')).toBe(etat);
  });
});

describe('Arrêt avant la fin', () => {
  it('classe les joueurs restants selon le chemin parcouru', () => {
    const etat = position({
      joueurs: ['ROUGE', 'VERT', 'JAUNE'],
      // Chemin compté depuis la case de départ de chaque couleur : rouge 3, vert 27, jaune 24.
      pions: { 'ROUGE-0': piste(3), 'VERT-0': piste(40), 'JAUNE-0': piste(50) },
    });
    const fin = terminerPartie(etat);
    expect(fin.phase).toBe('TERMINEE');
    expect(fin.classement).toEqual(['VERT', 'JAUNE', 'ROUGE']);
    expect(fin.gagnant).toBe('VERT');
  });
});
