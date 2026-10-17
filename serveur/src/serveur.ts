import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import {
  Couleur,
  DemandeCreation,
  DemandeDemarrage,
  DemandeJouer,
  DemandeRejoindre,
  MESSAGES,
  ReponseEntree,
  ReponseSimple,
} from 'ludo-senegal-moteur';
import { Server, Socket } from 'socket.io';
import { Salon, nettoyerNom } from './salon.js';

export interface OptionsServeur {
  port: number;
  /** Origines autorisées (CORS). `*` accepte tout. */
  origines: string[] | '*';
  /** Délai avant qu'un bot joue (ms). */
  delaiBot: number;
  /** Délai avant qu'un bot remplace un joueur déconnecté (ms). */
  delaiAbsent: number;
  /** Durée d'inactivité après laquelle un salon est supprimé (ms). */
  dureeVieSalon: number;
}

export const OPTIONS_PAR_DEFAUT: OptionsServeur = {
  port: 3000,
  origines: '*',
  delaiBot: 900,
  delaiAbsent: 5000,
  dureeVieSalon: 2 * 60 * 60 * 1000,
};

const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LONGUEUR_CODE = 5;

interface DonneesSocket {
  code?: string;
  couleur?: Couleur;
}

type Rappel<T> = (reponse: T) => void;

export function creerServeur(options: Partial<OptionsServeur> = {}) {
  const config = { ...OPTIONS_PAR_DEFAUT, ...options };
  const http = createServer((_requete, reponse) => {
    reponse.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    reponse.end('ok');
  });
  const io = new Server<Record<string, never>, Record<string, never>, Record<string, never>, DonneesSocket>(http, {
    cors: { origin: config.origines },
  });

  const salons = new Map<string, Salon>();
  const minuteries = new Map<string, ReturnType<typeof setTimeout>>();
  /** Socket en cours de chaque place (« code:couleur »), pour ignorer la déconnexion d'un ancien socket. */
  const socketsActifs = new Map<string, string>();

  const nouveauCode = (): string => {
    let code: string;
    do {
      code = Array.from({ length: LONGUEUR_CODE }, () => ALPHABET_CODE[randomInt(ALPHABET_CODE.length)]).join('');
    } while (salons.has(code));
    return code;
  };

  const diffuser = (salon: Salon) => {
    io.to(salon.code).emit(MESSAGES.majSalon, salon.info());
    const maj = salon.maj();
    if (maj) io.to(salon.code).emit(MESSAGES.majPartie, maj);
    planifier(salon);
  };

  /** Fait jouer les bots et les joueurs absents, une action à la fois. */
  const planifier = (salon: Salon) => {
    const existante = minuteries.get(salon.code);
    if (existante) clearTimeout(existante);
    minuteries.delete(salon.code);
    if (!salon.tourAutomatique()) return;

    const actif = salon.etat!.joueurs[salon.etat!.tour];
    const absent = !salon.participant(actif)?.bot;
    const minuterie = setTimeout(() => {
      minuteries.delete(salon.code);
      salon.jouerAutomatiquement();
      diffuser(salon);
    }, absent ? config.delaiAbsent : config.delaiBot);
    minuteries.set(salon.code, minuterie);
  };

  const supprimer = (code: string) => {
    const minuterie = minuteries.get(code);
    if (minuterie) clearTimeout(minuterie);
    minuteries.delete(code);
    salons.delete(code);
    for (const cle of [...socketsActifs.keys()]) if (cle.startsWith(`${code}:`)) socketsActifs.delete(cle);
  };

  const entrer = (socket: Socket, salon: Salon, couleur: Couleur, jeton: string, rappel: Rappel<ReponseEntree>) => {
    const precedent = socket.data.code;
    if (precedent && precedent !== salon.code) socket.leave(precedent);
    socket.data.code = salon.code;
    socket.data.couleur = couleur;
    socket.join(salon.code);
    socketsActifs.set(`${salon.code}:${couleur}`, socket.id);
    rappel({ ok: true, code: salon.code, couleur, jeton });
    diffuser(salon);
  };

  const salonDe = (socket: Socket): Salon | undefined => (socket.data.code ? salons.get(socket.data.code) : undefined);

  const repondre = <T>(rappel: unknown): Rappel<T> =>
    typeof rappel === 'function' ? (rappel as Rappel<T>) : () => undefined;

  io.on('connection', (socket) => {
    socket.on(MESSAGES.creer, (demande: DemandeCreation, rappel?: unknown) => {
      const repondreA = repondre<ReponseEntree>(rappel);
      const nom = nettoyerNom(demande?.nom);
      if (!nom) return repondreA({ ok: false, erreur: 'Choisis un nom de 2 lettres ou plus.' });
      if (![2, 3, 4].includes(demande?.nombreJoueurs)) return repondreA({ ok: false, erreur: 'Nombre de joueurs invalide.' });

      const salon = new Salon(nouveauCode(), demande.nombreJoueurs, () => randomInt(1, 7));
      salons.set(salon.code, salon);
      const resultat = salon.ajouter(nom);
      if (!resultat.ok) return repondreA(resultat);
      entrer(socket, salon, resultat.valeur.couleur, resultat.valeur.jeton, repondreA);
    });

    socket.on(MESSAGES.rejoindre, (demande: DemandeRejoindre, rappel?: unknown) => {
      const repondreA = repondre<ReponseEntree>(rappel);
      const code = typeof demande?.code === 'string' ? demande.code.trim().toUpperCase() : '';
      const salon = salons.get(code);
      if (!salon) return repondreA({ ok: false, erreur: 'Aucun salon avec ce code.' });

      if (typeof demande.jeton === 'string') {
        const retour = salon.reprendre(demande.jeton);
        if (retour) return entrer(socket, salon, retour.couleur, retour.jeton, repondreA);
      }
      const nom = nettoyerNom(demande?.nom);
      if (!nom) return repondreA({ ok: false, erreur: 'Choisis un nom de 2 lettres ou plus.' });
      const resultat = salon.ajouter(nom);
      if (!resultat.ok) return repondreA(resultat);
      entrer(socket, salon, resultat.valeur.couleur, resultat.valeur.jeton, repondreA);
    });

    socket.on(MESSAGES.demarrer, (demande: DemandeDemarrage, rappel?: unknown) => {
      const repondreA = repondre<ReponseSimple>(rappel);
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur) return repondreA({ ok: false, erreur: 'Tu n’es dans aucun salon.' });
      const resultat = salon.demarrer(socket.data.couleur, demande?.completerAvecBots === true);
      if (!resultat.ok) return repondreA(resultat);
      repondreA({ ok: true });
      diffuser(salon);
    });

    socket.on(MESSAGES.lancer, () => {
      const salon = salonDe(socket);
      if (salon && socket.data.couleur && salon.lancer(socket.data.couleur).ok) diffuser(salon);
    });

    socket.on(MESSAGES.jouer, (demande: DemandeJouer) => {
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur || typeof demande?.cle !== 'string') return;
      if (salon.jouer(socket.data.couleur, demande.cle).ok) diffuser(salon);
    });

    socket.on(MESSAGES.quitter, () => {
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur) return;
      salon.quitter(socket.data.couleur);
      socket.leave(salon.code);
      socket.data = {};
      if (salon.participants.every((p) => p.bot)) supprimer(salon.code);
      else diffuser(salon);
    });

    socket.on('disconnect', () => {
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur) return;
      const cle = `${salon.code}:${socket.data.couleur}`;
      if (socketsActifs.get(cle) !== socket.id) return;
      socketsActifs.delete(cle);
      salon.deconnecter(socket.data.couleur);
      diffuser(salon);
    });
  });

  const nettoyage = setInterval(() => {
    const limite = Date.now() - config.dureeVieSalon;
    for (const salon of salons.values()) {
      if (salon.derniereActivite < limite) supprimer(salon.code);
    }
  }, 10 * 60 * 1000);
  nettoyage.unref();

  return {
    io,
    salons,
    ecouter: () => new Promise<number>((pret) => http.listen(config.port, () => {
      const adresse = http.address();
      pret(typeof adresse === 'object' && adresse ? adresse.port : config.port);
    })),
    fermer: () =>
      new Promise<void>((fin) => {
        clearInterval(nettoyage);
        for (const code of [...salons.keys()]) supprimer(code);
        io.close(() => fin());
      }),
  };
}
