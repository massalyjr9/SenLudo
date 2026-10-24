import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AvisExclusion, InfoRecherche, InfoSalon, MESSAGES, MajPartie, MessagePhrase, MessageVoix, PartieTrouvee, ReponseEntree, ReponseServeursIce, ReponseSimple } from 'ludo-senegal-moteur';
import { Socket, io } from 'socket.io-client';
import { creerServeur } from '../src/serveur.js';

let serveur: ReturnType<typeof creerServeur>;
let adresse: string;
const clients: Socket[] = [];

function client(): Socket {
  const socket = io(adresse, { transports: ['websocket'], forceNew: true });
  clients.push(socket);
  return socket;
}

function attendre<T>(socket: Socket, message: string, condition: (donnees: T) => boolean = () => true): Promise<T> {
  return new Promise((resoudre) => {
    const ecouteur = (donnees: T) => {
      if (!condition(donnees)) return;
      socket.off(message, ecouteur);
      resoudre(donnees);
    };
    socket.on(message, ecouteur);
  });
}

beforeEach(async () => {
  serveur = creerServeur({ port: 0, delaiBot: 5, delaiLancer: 20, delaiChoix: 20 });
  const port = await serveur.ecouter();
  adresse = `http://localhost:${port}`;
});

/** Remplace le serveur par défaut par un serveur aux options données, pour un test précis. */
async function redemarrer(options: Parameters<typeof creerServeur>[0]) {
  await serveur.fermer();
  serveur = creerServeur({ port: 0, delaiBot: 5, delaiLancer: 20, delaiChoix: 20, ...options });
  const port = await serveur.ecouter();
  adresse = `http://localhost:${port}`;
}

afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  await serveur.fermer();
});

describe('Serveur de parties', () => {
  it('crée un salon, fait entrer un second joueur et démarre la partie', async () => {
    const hote = client();
    const invite = client();

    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    expect(creation.ok).toBe(true);
    if (!creation.ok) return;
    expect(creation.code).toMatch(/^[A-Z2-9]{5}$/);

    const entree = (await invite.emitWithAck(MESSAGES.rejoindre, { code: creation.code.toLowerCase(), nom: 'Moussa' })) as ReponseEntree;
    expect(entree.ok && entree.couleur).toBe('JAUNE');

    const partieInvite = attendre<MajPartie>(invite, MESSAGES.majPartie);
    const demarrage = (await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: false })) as ReponseSimple;
    expect(demarrage.ok).toBe(true);
    const maj = await partieInvite;
    expect(maj.etat.joueurs).toEqual(['ROUGE', 'JAUNE']);
    expect(maj.action).toBeNull();

    // L'invité ne peut pas lancer à la place de l'hôte : seul le lancer de l'hôte arrive.
    invite.emit(MESSAGES.lancer);
    const lancer = attendre<MajPartie>(invite, MESSAGES.majPartie);
    hote.emit(MESSAGES.lancer);
    const apres = await lancer;
    expect(apres.action?.type).toBe('LANCER');
  });

  it('refuse un code inconnu et un nom trop court', async () => {
    const socket = client();
    const inconnu = (await socket.emitWithAck(MESSAGES.rejoindre, { code: 'ZZZZZ', nom: 'Awa' })) as ReponseEntree;
    expect(inconnu.ok).toBe(false);
    const nomCourt = (await socket.emitWithAck(MESSAGES.creer, { nom: 'A', nombreJoueurs: 2 })) as ReponseEntree;
    expect(nomCourt.ok).toBe(false);
  });

  it('les bots jouent seuls et un joueur reprend sa place avec son jeton', async () => {
    const hote = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: true });

    // Le joueur se déconnecte : le serveur joue pour lui, la partie avance.
    hote.disconnect();
    const temoin = client();
    const majSalon = attendre<InfoSalon>(temoin, MESSAGES.majSalon);
    const retour = (await temoin.emitWithAck(MESSAGES.rejoindre, {
      code: creation.code,
      nom: 'Awa',
      jeton: creation.jeton,
    })) as ReponseEntree;
    expect(retour.ok && retour.couleur).toBe('ROUGE');

    const salon = await majSalon;
    expect(salon.joueurs.find((j) => j.couleur === 'ROUGE')?.connecte).toBe(true);
    expect(salon.joueurs.find((j) => j.couleur === 'JAUNE')?.bot).toBe(true);
  });
});

describe('Délais et départs', () => {
  /** Crée une partie à deux joueurs humains déjà démarrée. */
  async function partieADeux() {
    const hote = client();
    const invite = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    const entree = (await invite.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Moussa' })) as ReponseEntree;
    if (!entree.ok) throw new Error(entree.erreur);
    const debut = attendre<MajPartie>(hote, MESSAGES.majPartie);
    await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: false });
    return { hote, invite, creation, entree, debut: await debut };
  }

  it('annonce le temps laissé pour lancer le dé', async () => {
    await redemarrer({ delaiLancer: 5000, delaiChoix: 10000 });
    const { debut } = await partieADeux();
    expect(debut.delai).toEqual({ restant: 5000, total: 5000 });
  });

  it('disqualifie le joueur qui laisse passer quatre tours, sans retour possible', async () => {
    const { hote, invite, creation } = await partieADeux();
    const exclusionHote = attendre<AvisExclusion>(hote, MESSAGES.exclu);
    const exclusionInvite = attendre<AvisExclusion>(invite, MESSAGES.exclu);
    const avis = await Promise.race([exclusionHote, exclusionInvite]);
    expect(avis.message).toContain('4 tours');

    const exclu = (await Promise.race([exclusionHote.then(() => hote), exclusionInvite.then(() => invite)])) === hote;
    const jeton = exclu ? creation.jeton : undefined;
    if (jeton) {
      const retour = (await hote.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Awa', jeton })) as ReponseEntree;
      expect(retour.ok).toBe(false);
      if (!retour.ok) expect(retour.erreur).toContain('quitté');
    }
  });

  it('un joueur qui quitte une partie commencée ne peut plus la rejoindre avec le code', async () => {
    await redemarrer({ delaiLancer: 5000, delaiChoix: 10000 });
    const { invite, creation, entree } = await partieADeux();
    if (!entree.ok) return;
    invite.emit(MESSAGES.quitter);
    const avecJeton = (await invite.emitWithAck(MESSAGES.rejoindre, {
      code: creation.code,
      nom: 'Moussa',
      jeton: entree.jeton,
    })) as ReponseEntree;
    expect(avecJeton.ok).toBe(false);
    if (!avecJeton.ok) expect(avecJeton.erreur).toContain('quitté');
    const sansJeton = (await invite.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Moussa' })) as ReponseEntree;
    expect(sansJeton.ok).toBe(false);
  });
});

describe('Fin de partie et phrases rapides', () => {
  it('relaie une phrase rapide à tout le salon, et ignore un indice inconnu', async () => {
    const hote = client();
    const invite = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    await invite.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Moussa' });
    await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: false });

    const recues: MessagePhrase[] = [];
    invite.on(MESSAGES.phrase, (m: MessagePhrase) => recues.push(m));
    hote.emit(MESSAGES.phrase, { indice: 99 });
    const phrase = attendre<MessagePhrase>(invite, MESSAGES.phrase);
    hote.emit(MESSAGES.phrase, { indice: 1 });
    expect(await phrase).toEqual({ couleur: 'ROUGE', indice: 1 });
    expect(recues).toHaveLength(1);
  });

  it('refuse la revanche tant que la partie n’est pas finie', async () => {
    await redemarrer({ delaiLancer: 5000, delaiChoix: 10000 });
    const hote = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: true });
    const reponse = (await hote.emitWithAck(MESSAGES.revanche, {})) as ReponseSimple;
    expect(reponse.ok).toBe(false);
  });
});

describe('Protections contre les abus', () => {
  it('refuse de créer plus de salons que la limite', async () => {
    await redemarrer({ maxSalons: 1 });
    const un = client();
    const deux = client();
    const premier = (await un.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    expect(premier.ok).toBe(true);
    const second = (await deux.emitWithAck(MESSAGES.creer, { nom: 'Bintou', nombreJoueurs: 2 })) as ReponseEntree;
    expect(second.ok).toBe(false);
  });

  it('un même socket ne laisse pas de salon derrière lui en en créant un autre', async () => {
    await redemarrer({ maxSalons: 50 });
    const socket = client();
    await socket.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 });
    await socket.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 });
    expect(serveur.salons.size).toBe(1);
  });

  it('régule le débit d’actions d’un même socket', async () => {
    await redemarrer({ maxActions: 3, fenetreActions: 60_000 });
    const socket = client();
    const reponses: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const r = (await socket.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
      reponses.push(r.ok);
    }
    expect(reponses.filter((ok) => !ok).length).toBeGreaterThan(0);
  });

  it('donne le même message pour un code inconnu et un salon déjà commencé', async () => {
    const hote = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    await hote.emitWithAck(MESSAGES.demarrer, { completerAvecBots: true });

    const intrus = client();
    const inconnu = (await intrus.emitWithAck(MESSAGES.rejoindre, { code: 'ZZZZZ', nom: 'Moussa' })) as ReponseEntree;
    const commence = (await intrus.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Moussa' })) as ReponseEntree;
    expect(inconnu.ok).toBe(false);
    expect(commence.ok).toBe(false);
    expect(inconnu.ok || commence.ok).toBe(false);
    if (!inconnu.ok && !commence.ok) expect(inconnu.erreur).toBe(commence.erreur);
  });

  it('relaie les signaux du chat vocal entre deux joueurs qui l’ont rejoint, et rien d’autre', async () => {
    const hote = client();
    const invite = client();
    const creation = (await hote.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 })) as ReponseEntree;
    if (!creation.ok) throw new Error(creation.erreur);
    await invite.emitWithAck(MESSAGES.rejoindre, { code: creation.code, nom: 'Moussa' });

    const recus: MessageVoix[] = [];
    invite.on(MESSAGES.voixSignal, (m: MessageVoix) => recus.push(m));
    const offre = { couleur: 'JAUNE', signal: { type: 'offre', sdp: 'v=0' } };

    // L'invité n'a pas rejoint le vocal : rien ne passe.
    const hoteEnVoix = attendre<InfoSalon>(hote, MESSAGES.majSalon, (s) => s.joueurs.some((j) => j.couleur === 'ROUGE' && j.voix));
    hote.emit(MESSAGES.voixEtat, { actif: true });
    await hoteEnVoix;
    hote.emit(MESSAGES.voixSignal, offre);

    const tousEnVoix = attendre<InfoSalon>(hote, MESSAGES.majSalon, (s) => s.joueurs.every((j) => j.voix));
    invite.emit(MESSAGES.voixEtat, { actif: true });
    await tousEnVoix;
    hote.emit(MESSAGES.voixSignal, { couleur: 'JAUNE', signal: { type: 'offre', sdp: 'x'.repeat(13 * 1024) } });
    hote.emit(MESSAGES.voixSignal, { couleur: 'JAUNE', signal: { type: 'autre' } });
    const relaye = attendre<MessageVoix>(invite, MESSAGES.voixSignal);
    hote.emit(MESSAGES.voixSignal, offre);
    expect(await relaye).toEqual({ couleur: 'ROUGE', signal: { type: 'offre', sdp: 'v=0' } });
    expect(recus).toHaveLength(1);
  });

  it('ne donne les identifiants du relais TURN qu’à un joueur entré dans un salon', async () => {
    const serveurs = [{ urls: ['turn:relais.test:3478'], username: 'u', credential: 'c' }];
    await redemarrer({ serveursIce: async () => serveurs });
    const socket = client();
    const dehors = (await socket.emitWithAck(MESSAGES.voixServeurs, {})) as ReponseServeursIce;
    expect(dehors.serveurs).toEqual([]);
    await socket.emitWithAck(MESSAGES.creer, { nom: 'Awa', nombreJoueurs: 2 });
    const dedans = (await socket.emitWithAck(MESSAGES.voixServeurs, {})) as ReponseServeursIce;
    expect(dedans.serveurs).toEqual(serveurs);
  });

  it('partie rapide : quatre joueurs en attente se retrouvent dans la même partie, qui démarre seule', async () => {
    const joueurs = [client(), client(), client(), client()];
    const trouvees = joueurs.map((j) => attendre<PartieTrouvee>(j, MESSAGES.partieTrouvee));
    const parties = joueurs.map((j) => attendre<MajPartie>(j, MESSAGES.majPartie));

    const premier = attendre<InfoRecherche>(joueurs[0], MESSAGES.majRecherche, (i) => i.enAttente === 3);
    for (const [i, j] of joueurs.slice(0, 3).entries()) {
      expect(((await j.emitWithAck(MESSAGES.chercher, { nom: `Joueur ${i}` })) as ReponseSimple).ok).toBe(true);
    }
    expect(await premier).toEqual({ enAttente: 3, taille: 4 });
    await joueurs[3].emitWithAck(MESSAGES.chercher, { nom: 'Joueur 3' });

    const resultats = await Promise.all(trouvees);
    expect(new Set(resultats.map((r) => r.code)).size).toBe(1);
    expect(resultats.map((r) => r.couleur)).toEqual(['ROUGE', 'VERT', 'JAUNE', 'BLEU']);
    expect(resultats.filter((r) => r.hote)).toHaveLength(1);
    expect(resultats.every((r) => r.humains === 4)).toBe(true);
    const maj = await parties[2];
    expect(maj.etat.joueurs).toHaveLength(4);
    expect(serveur.salons.get(resultats[0].code)?.participants.every((p) => !p.bot)).toBe(true);
  });

  it('partie rapide : après l’attente maximale, deux joueurs partent avec des bots ; un départ libère la place', async () => {
    await redemarrer({ attenteRapide: 300 });
    const [awa, moussa, fatou] = [client(), client(), client()];
    await awa.emitWithAck(MESSAGES.chercher, { nom: 'Awa' });
    await fatou.emitWithAck(MESSAGES.chercher, { nom: 'Fatou' });
    const seule = attendre<InfoRecherche>(awa, MESSAGES.majRecherche, (i) => i.enAttente === 1);
    fatou.emit(MESSAGES.annulerRecherche);
    await seule;

    const trouvee = attendre<PartieTrouvee>(awa, MESSAGES.partieTrouvee);
    await moussa.emitWithAck(MESSAGES.chercher, { nom: 'Moussa' });
    const partie = await trouvee;
    expect(partie.humains).toBe(2);
    const salon = serveur.salons.get(partie.code)!;
    expect(salon.demarre).toBe(true);
    expect(salon.participants.filter((p) => p.bot)).toHaveLength(2);
  });
});
