import { describe, expect, it } from 'vitest';
import { CHANCES_MAX, classementFinal, cleCoup, coupsPossibles, joueurActif, type Couleur } from 'ludo-senegal-moteur';
import { Salon, nettoyerNom } from '../src/salon.js';

/** Dé truqué : renvoie les valeurs dans l'ordre, puis 1. */
function de(...valeurs: number[]) {
  return () => valeurs.shift() ?? 1;
}

/** Sans pion en jeu, un tour compte de 1 à 5 lancers : on lance jusqu'à ce que la main passe. */
function lancerTour(salon: Salon, couleur: Couleur) {
  while (joueurActif(salon.etat!) === couleur) expect(salon.lancer(couleur).ok).toBe(true);
}

/** Le serveur lance à la place du joueur jusqu'à la fin de son tour. Renvoie le joueur exclu, s'il y en a un. */
function expirerTour(salon: Salon): string | null {
  const couleur = joueurActif(salon.etat!);
  let exclu: string | null = null;
  while (joueurActif(salon.etat!) === couleur) exclu = salon.expirer() ?? exclu;
  return exclu;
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

  it('un joueur déconnecté laisse le serveur jouer à l’expiration, puis reprend sa place avec son jeton', () => {
    const { salon, participants } = salonAvec(['Awa', 'Moussa']);
    salon.demarrer('ROUGE', false);
    salon.deconnecter('ROUGE');
    expect(salon.attendu()).toBe('HUMAIN');
    salon.jouerAutomatiquement();
    expect(salon.derniereAction).toBeNull();
    salon.expirer();
    expect(salon.derniereAction?.type).toBe('LANCER');

    expect(salon.reprendre('mauvais-jeton')).toBeNull();
    expect(salon.reprendre(participants[0].jeton)?.couleur).toBe('ROUGE');
  });

  it('à l’expiration du délai, le serveur lance le dé puis choisit le pion à la place du joueur', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 2, de(6, 3));
    salon.demarrer('ROUGE', false);
    expect(salon.expirer()).toBeNull();
    expect(salon.derniereAction).toEqual({ type: 'LANCER', valeur: 6 });
    salon.expirer();
    expect(salon.etat!.phase).toBe('JOUER');
    salon.expirer();
    expect(salon.derniereAction?.type).toBe('COUP');
  });

  it('chaque tour joué par le serveur coûte une chance ; à la quatrième, le joueur est disqualifié', () => {
    const { salon, participants } = salonAvec(['Awa', 'Moussa', 'Fatou'], 3);
    salon.demarrer('ROUGE', false);
    const exclus: (string | null)[] = [];
    // Avec des 1, personne ne sort : chaque tour se résume à quelques lancers ratés, qui coûtent une seule chance.
    for (let tour = 0; tour < CHANCES_MAX; tour++) {
      exclus.push(expirerTour(salon));
      lancerTour(salon, 'VERT');
      lancerTour(salon, 'JAUNE');
    }
    expect(exclus).toEqual([null, null, null, 'ROUGE']);
    expect(salon.participant('ROUGE')).toMatchObject({ disqualifie: true, chancesPerdues: CHANCES_MAX, bot: false });
    expect(salon.etat!.disqualifies).toEqual(['ROUGE']);
    expect(salon.etat!.pions.some((p) => p.couleur === 'ROUGE')).toBe(false);
    expect(salon.etat!.phase).toBe('LANCER');
    expect(joueurActif(salon.etat!)).toBe('VERT');
    expect(salon.info().joueurs.find((j) => j.couleur === 'ROUGE')).toMatchObject({ disqualifie: true, chancesPerdues: 4 });

    expect(salon.reprendre(participants[0].jeton)).toBeNull();
    expect(salon.aQuitte(participants[0].jeton)).toBe(true);
    expect(salon.aQuitte(participants[1].jeton)).toBe(false);
  });

  it('les chances perdues se cumulent sur la partie, même si le joueur rejoue entre-temps', () => {
    const { salon } = salonAvec(['Awa', 'Moussa', 'Fatou'], 3);
    salon.demarrer('ROUGE', false);
    const exclus: (string | null)[] = [];
    for (let tour = 0; tour < 2 * CHANCES_MAX - 1; tour++) {
      if (tour % 2 === 0) exclus.push(expirerTour(salon));
      else lancerTour(salon, 'ROUGE');
      lancerTour(salon, 'VERT');
      lancerTour(salon, 'JAUNE');
    }
    expect(exclus).toEqual([null, null, null, 'ROUGE']);
  });

  it('un tour où le joueur lance mais laisse le serveur choisir coûte aussi une chance', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 2, de(6, 1));
    salon.demarrer('ROUGE', false);
    salon.lancer('ROUGE');
    salon.lancer('ROUGE');
    expect(salon.etat!.phase).toBe('JOUER');
    while (joueurActif(salon.etat!) === 'ROUGE') salon.expirer();
    expect(salon.participant('ROUGE')!.chancesPerdues).toBe(1);
  });

  it('quitter avant le départ libère la place et passe l’hôte au suivant', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    salon.quitter('ROUGE');
    expect(salon.participants.map((p) => p.couleur)).toEqual(['JAUNE']);
    expect(salon.hote).toBe('JAUNE');
  });

  it('quitter pendant la partie disqualifie tout de suite : à deux, l’autre gagne', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    salon.demarrer('ROUGE', false);
    salon.quitter('JAUNE');
    expect(salon.participant('JAUNE')).toMatchObject({ disqualifie: true, bot: false });
    expect(salon.aQuitte(salon.participant('JAUNE')!.jeton)).toBe(true);
    expect(salon.etat!.phase).toBe('TERMINEE');
    expect(classementFinal(salon.etat!)).toEqual(['ROUGE', 'JAUNE']);
  });

  it('quitter après avoir amené ses quatre pions ne disqualifie pas', () => {
    const { salon, participants } = salonAvec(['Awa', 'Moussa', 'Fatou'], 3);
    salon.demarrer('ROUGE', false);
    const etat = salon.etat!;
    salon.etat = {
      ...etat,
      classement: ['ROUGE'],
      tour: 1,
      pions: etat.pions.map((p) => (p.couleur === 'ROUGE' ? { ...p, position: { type: 'ARRIVE' } } : p)),
    };
    salon.quitter('ROUGE');
    expect(salon.participant('ROUGE')).toMatchObject({ disqualifie: false, connecte: false });
    expect(salon.aQuitte(participants[0].jeton)).toBe(false);
    expect(salon.etat!.disqualifies).toEqual([]);
    expect(salon.etat!.phase).toBe('LANCER');
  });

  it('quand plus aucun humain n’est en course, la partie s’arrête sans faire jouer les bots', () => {
    const { salon } = salonAvec(['Awa'], 4);
    salon.demarrer('ROUGE', true);
    salon.quitter('ROUGE');
    expect(salon.abandonne).toBe(true);
    expect(salon.etat!.phase).toBe('TERMINEE');
    expect(classementFinal(salon.etat!).at(-1)).toBe('ROUGE');
    expect(salon.attendu()).toBeNull();
  });

  it('une partie avec des bots va jusqu’au bout, avec un classement complet', () => {
    const { salon } = salonAvec(['Awa'], 4, () => 1 + Math.floor(Math.random() * 6));
    salon.demarrer('ROUGE', true);
    for (let i = 0; i < 200_000 && salon.etat!.phase !== 'TERMINEE'; i++) {
      if (salon.attendu() === 'BOT') salon.jouerAutomatiquement();
      else if (salon.etat!.phase === 'LANCER') salon.lancer('ROUGE');
      else salon.jouer('ROUGE', cleCoup(coupsPossibles(salon.etat!)[0]));
    }
    expect(salon.etat!.phase).toBe('TERMINEE');
    expect(salon.participant('ROUGE')!.chancesPerdues).toBe(0);
    expect(classementFinal(salon.etat!)).toHaveLength(4);
  });

  it('chat vocal : seuls deux humains qui l’ont rejoint peuvent échanger, une coupure les en fait sortir', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 4);
    salon.demarrer('ROUGE', true);
    expect(salon.changerVoix('ROUGE', true)).toBe(true);
    expect(salon.changerVoix('ROUGE', true)).toBe(false);
    expect(salon.enVoixEnsemble('ROUGE', 'VERT')).toBe(false);
    expect(salon.changerVoix('JAUNE', true)).toBe(false);
    expect(salon.changerVoix('VERT', true)).toBe(true);
    expect(salon.enVoixEnsemble('ROUGE', 'VERT')).toBe(true);
    expect(salon.enVoixEnsemble('ROUGE', 'ROUGE')).toBe(false);
    expect(salon.info().joueurs.find((j) => j.couleur === 'VERT')?.voix).toBe(true);

    salon.deconnecter('VERT');
    expect(salon.enVoixEnsemble('ROUGE', 'VERT')).toBe(false);
    salon.quitter('ROUGE');
    expect(salon.participant('ROUGE')!.voix).toBe(false);
    expect(salon.changerVoix('ROUGE', true)).toBe(false);
  });

  it('nettoie les noms', () => {
    expect(nettoyerNom('  Awa   Ndiaye ')).toBe('Awa Ndiaye');
    expect(nettoyerNom('A')).toBeNull();
    expect(nettoyerNom(42)).toBeNull();
    expect(nettoyerNom('x'.repeat(40))).toHaveLength(16);
  });
});

describe('Revanche', () => {
  /** Salon à deux dont la partie vient de se finir : Rouge a quitté, Jaune a gagné. */
  function partieFinie(joueurs = ['Awa', 'Moussa'], nombre = 2) {
    const { salon, participants } = salonAvec(joueurs, nombre);
    salon.demarrer('ROUGE', false);
    salon.etat = { ...salon.etat!, phase: 'TERMINEE', gagnant: 'ROUGE', classement: ['ROUGE', 'JAUNE'] };
    return { salon, participants };
  }

  it('la partie repart quand tous les joueurs présents ont demandé la revanche', () => {
    const { salon } = partieFinie();
    expect(salon.demanderRevanche('ROUGE').ok).toBe(true);
    expect(salon.etat!.phase).toBe('TERMINEE');
    expect(salon.info().joueurs.find((j) => j.couleur === 'ROUGE')?.revanche).toBe(true);

    expect(salon.demanderRevanche('JAUNE').ok).toBe(true);
    expect(salon.etat!.phase).toBe('LANCER');
    expect(salon.etat!.joueurs).toEqual(['ROUGE', 'JAUNE']);
    expect(salon.etat!.pions.every((p) => p.position.type === 'BASE')).toBe(true);
    expect(salon.participants.every((p) => !p.revanche)).toBe(true);
  });

  it('refusée tant que la partie n’est pas finie', () => {
    const { salon } = salonAvec(['Awa', 'Moussa']);
    salon.demarrer('ROUGE', false);
    expect(salon.demanderRevanche('ROUGE').ok).toBe(false);
  });

  it('la place d’un joueur parti est prise par un bot, et chances comme disqualifications repartent de zéro', () => {
    const { salon, participants } = partieFinie(['Awa', 'Moussa', 'Fatou'], 3);
    salon.participant('VERT')!.chancesPerdues = 3;
    salon.quitter('JAUNE');
    salon.demanderRevanche('ROUGE');
    expect(salon.etat!.phase).toBe('TERMINEE');
    salon.demanderRevanche('VERT');
    expect(salon.etat!.phase).toBe('LANCER');
    expect(salon.participant('JAUNE')).toMatchObject({ bot: true, nom: 'Bot jaune', connecte: true, disqualifie: false });
    expect(salon.participant('VERT')!.chancesPerdues).toBe(0);
    // Le joueur parti ne peut pas reprendre la place devenue un bot.
    expect(salon.reprendre(participants[2].jeton)).toBeNull();
  });

  it('le départ du dernier joueur attendu lance la revanche des autres', () => {
    const { salon } = partieFinie(['Awa', 'Moussa', 'Fatou'], 3);
    salon.demanderRevanche('ROUGE');
    salon.demanderRevanche('VERT');
    salon.quitter('JAUNE');
    expect(salon.etat!.phase).toBe('LANCER');
    expect(salon.participant('JAUNE')!.bot).toBe(true);
  });
});

describe('Joueur absent', () => {
  it('une fois que le serveur a joué pour lui, il enchaîne la suite du tour sans nouveau délai', () => {
    const { salon } = salonAvec(['Awa', 'Moussa'], 2, de(6, 6, 3));
    salon.demarrer('ROUGE', false);
    expect(salon.joueALaPlace).toBe(false);
    salon.expirer();
    expect(joueurActif(salon.etat!)).toBe('ROUGE');
    expect(salon.joueALaPlace).toBe(true);
    while (joueurActif(salon.etat!) === 'ROUGE') salon.expirer();
    expect(salon.joueALaPlace).toBe(false);
  });

  it('seuls les humains encore dans la partie envoient des phrases rapides', () => {
    const { salon } = salonAvec(['Awa', 'Moussa', 'Fatou'], 4);
    expect(salon.peutParler('ROUGE')).toBe(false);
    salon.demarrer('ROUGE', true);
    expect(salon.peutParler('ROUGE')).toBe(true);
    expect(salon.peutParler('BLEU')).toBe(false);
    salon.quitter('VERT');
    expect(salon.peutParler('VERT')).toBe(false);
  });
});
