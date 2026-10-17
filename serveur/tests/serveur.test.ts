import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InfoSalon, MESSAGES, MajPartie, ReponseEntree, ReponseSimple } from 'ludo-senegal-moteur';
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
  serveur = creerServeur({ port: 0, delaiBot: 5, delaiAbsent: 20 });
  const port = await serveur.ecouter();
  adresse = `http://localhost:${port}`;
});

/** Remplace le serveur par défaut par un serveur aux options données, pour un test précis. */
async function redemarrer(options: Parameters<typeof creerServeur>[0]) {
  await serveur.fermer();
  serveur = creerServeur({ port: 0, delaiBot: 5, delaiAbsent: 20, ...options });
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
});
