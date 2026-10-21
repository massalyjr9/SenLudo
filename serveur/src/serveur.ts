import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import {
  AvisExclusion,
  Couleur,
  DemandeCreation,
  DemandeDemarrage,
  DemandeJouer,
  DemandeRejoindre,
  EtatPartie,
  InfoSalon,
  MESSAGES,
  MajPartie,
  ReponseEntree,
  ReponseSimple,
} from 'ludo-senegal-moteur';
import { Server, Socket } from 'socket.io';
import { Limiteur } from './limiteur.js';
import { Attendu, Salon, TOURS_INACTIFS_MAX, nettoyerNom } from './salon.js';

export interface OptionsServeur {
  port: number;
  /** Origines autorisées (CORS). `*` accepte tout. */
  origines: string[] | '*';
  /** Délai avant qu'un bot joue (ms). */
  delaiBot: number;
  /** Temps laissé à un joueur pour lancer le dé avant que le serveur le fasse (ms). */
  delaiLancer: number;
  /** Temps laissé à un joueur pour choisir son pion avant que le serveur le fasse (ms). */
  delaiChoix: number;
  /** Durée d'inactivité après laquelle un salon commencé est supprimé (ms). */
  dureeVieSalon: number;
  /** Durée d'inactivité d'un salon jamais commencé avant suppression (ms). */
  dureeVieSalonNonDemarre: number;
  /** Nombre maximum de salons gardés en mémoire en même temps. */
  maxSalons: number;
  /** Nombre maximum d'actions acceptées par socket et par fenêtre. */
  maxActions: number;
  /** Durée de la fenêtre de régulation du débit (ms). */
  fenetreActions: number;
}

export const OPTIONS_PAR_DEFAUT: OptionsServeur = {
  port: 3000,
  origines: '*',
  delaiBot: 900,
  delaiLancer: 10000,
  delaiChoix: 15000,
  dureeVieSalon: 2 * 60 * 60 * 1000,
  dureeVieSalonNonDemarre: 10 * 60 * 1000,
  maxSalons: 500,
  maxActions: 40,
  fenetreActions: 10 * 1000,
};

const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LONGUEUR_CODE = 5;
/** Les messages d'un jeu de Ludo tiennent dans quelques centaines d'octets. */
const TAILLE_MESSAGE_MAX = 4 * 1024;
/** Même message pour un code inconnu et un salon déjà commencé, pour ne rien révéler. */
const SALON_INDISPONIBLE = 'Ce salon n’est pas disponible.';
const PARTIE_QUITTEE = 'Tu as quitté cette partie : tu ne peux plus y revenir.';
const AVIS_EXCLUSION = `Tu n’as pas joué pendant ${TOURS_INACTIFS_MAX} tours : tu as été retiré de la partie.`;

interface DonneesSocket {
  code?: string;
  couleur?: Couleur;
}

/** Évènements envoyés par le serveur aux clients. */
interface EvenementsServeur {
  [MESSAGES.majSalon]: (info: InfoSalon) => void;
  [MESSAGES.majPartie]: (maj: MajPartie) => void;
  [MESSAGES.exclu]: (avis: AvisExclusion) => void;
}

type Rappel<T> = (reponse: T) => void;

/** Action automatique programmée pour un salon, et l'état de la partie pour lequel elle l'a été. */
interface Attente {
  minuterie: ReturnType<typeof setTimeout>;
  etat: EtatPartie;
  attendu: Attendu;
  echeance: number;
  total: number;
}

export function creerServeur(options: Partial<OptionsServeur> = {}) {
  const config = { ...OPTIONS_PAR_DEFAUT, ...options };
  const http = createServer((_requete, reponse) => {
    reponse.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    reponse.end('ok');
  });
  const io = new Server<Record<string, never>, EvenementsServeur, Record<string, never>, DonneesSocket>(http, {
    cors: { origin: config.origines },
    maxHttpBufferSize: TAILLE_MESSAGE_MAX,
    pingTimeout: 20000,
    connectTimeout: 10000,
  });

  const salons = new Map<string, Salon>();
  const attentes = new Map<string, Attente>();
  /** Socket en cours de chaque place (« code:couleur »), pour ignorer la déconnexion d'un ancien socket. */
  const socketsActifs = new Map<string, string>();
  const limiteur = new Limiteur(config.maxActions, config.fenetreActions);

  const nouveauCode = (): string => {
    let code: string;
    do {
      code = Array.from({ length: LONGUEUR_CODE }, () => ALPHABET_CODE[randomInt(ALPHABET_CODE.length)]).join('');
    } while (salons.has(code));
    return code;
  };

  const diffuser = (salon: Salon) => {
    const delai = planifier(salon);
    io.to(salon.code).emit(MESSAGES.majSalon, salon.info());
    const maj = salon.maj(delai);
    if (maj) io.to(salon.code).emit(MESSAGES.majPartie, maj);
  };

  const annuler = (code: string) => {
    const attente = attentes.get(code);
    if (attente) clearTimeout(attente.minuterie);
    attentes.delete(code);
  };

  /**
   * Programme la prochaine action automatique : un bot joue vite, un humain a un délai pour lancer
   * ou choisir, après quoi le serveur joue pour lui. Une simple mise à jour du salon (connexion,
   * départ d'un autre joueur) ne relance pas le délai. Renvoie le temps laissé au joueur humain.
   */
  const planifier = (salon: Salon): MajPartie['delai'] => {
    const attendu = salon.attendu();
    const existante = attentes.get(salon.code);
    if (existante && existante.etat === salon.etat && existante.attendu === attendu) {
      return attendu === 'HUMAIN' ? { restant: Math.max(0, existante.echeance - Date.now()), total: existante.total } : null;
    }
    annuler(salon.code);
    if (!attendu) return null;

    const total = attendu === 'BOT' ? config.delaiBot : salon.etat!.phase === 'LANCER' ? config.delaiLancer : config.delaiChoix;
    const minuterie = setTimeout(() => {
      attentes.delete(salon.code);
      if (attendu === 'BOT') {
        salon.jouerAutomatiquement();
      } else {
        const exclu = salon.expirer();
        if (exclu) {
          retirerSocket(salon, exclu, AVIS_EXCLUSION);
          if (salon.participants.every((p) => p.bot)) return supprimer(salon.code);
        }
      }
      diffuser(salon);
    }, total);
    attentes.set(salon.code, { minuterie, etat: salon.etat!, attendu, echeance: Date.now() + total, total });
    return attendu === 'HUMAIN' ? { restant: total, total } : null;
  };

  /** Sort de la partie le socket d'un joueur retiré, en le prévenant. */
  const retirerSocket = (salon: Salon, couleur: Couleur, message: string) => {
    const cle = `${salon.code}:${couleur}`;
    const socket = io.sockets.sockets.get(socketsActifs.get(cle) ?? '');
    socketsActifs.delete(cle);
    if (!socket) return;
    socket.emit(MESSAGES.exclu, { message });
    socket.leave(salon.code);
    socket.data = {};
  };

  const supprimer = (code: string) => {
    annuler(code);
    salons.delete(code);
    for (const cle of [...socketsActifs.keys()]) if (cle.startsWith(`${code}:`)) socketsActifs.delete(cle);
  };

  /** Fait quitter au socket le salon où il est, avant d'en créer ou d'en rejoindre un autre. */
  const quitterSalonActuel = (socket: Socket) => {
    const salon = salonDe(socket);
    if (!salon || !socket.data.couleur) return;
    salon.quitter(socket.data.couleur);
    socketsActifs.delete(`${salon.code}:${socket.data.couleur}`);
    socket.leave(salon.code);
    socket.data = {};
    if (salon.participants.every((p) => p.bot)) supprimer(salon.code);
    else diffuser(salon);
  };

  const entrer = (socket: Socket, salon: Salon, couleur: Couleur, jeton: string, rappel: Rappel<ReponseEntree>) => {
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

  /** Vrai si le socket a encore droit à une action ; sinon prévient le client. */
  const sousLimite = (socket: Socket): boolean => limiteur.permettre(socket.id);

  io.on('connection', (socket) => {
    socket.on(MESSAGES.creer, (demande: DemandeCreation, rappel?: unknown) => {
      const repondreA = repondre<ReponseEntree>(rappel);
      if (!sousLimite(socket)) return repondreA({ ok: false, erreur: 'Trop d’actions. Patiente un instant.' });
      const nom = nettoyerNom(demande?.nom);
      if (!nom) return repondreA({ ok: false, erreur: 'Choisis un nom de 2 lettres ou plus.' });
      if (![2, 3, 4].includes(demande?.nombreJoueurs)) return repondreA({ ok: false, erreur: 'Nombre de joueurs invalide.' });
      if (salons.size >= config.maxSalons) {
        return repondreA({ ok: false, erreur: 'Le serveur est plein. Réessaie dans quelques minutes.' });
      }

      quitterSalonActuel(socket);
      const salon = new Salon(nouveauCode(), demande.nombreJoueurs, () => randomInt(1, 7));
      salons.set(salon.code, salon);
      const resultat = salon.ajouter(nom);
      if (!resultat.ok) return repondreA(resultat);
      entrer(socket, salon, resultat.valeur.couleur, resultat.valeur.jeton, repondreA);
    });

    socket.on(MESSAGES.rejoindre, (demande: DemandeRejoindre, rappel?: unknown) => {
      const repondreA = repondre<ReponseEntree>(rappel);
      if (!sousLimite(socket)) return repondreA({ ok: false, erreur: 'Trop d’actions. Patiente un instant.' });
      const code = typeof demande?.code === 'string' ? demande.code.trim().toUpperCase() : '';
      const salon = salons.get(code);
      if (!salon) return repondreA({ ok: false, erreur: SALON_INDISPONIBLE });

      if (typeof demande.jeton === 'string') {
        const retour = salon.reprendre(demande.jeton);
        if (retour) {
          quitterSalonActuel(socket);
          return entrer(socket, salon, retour.couleur, retour.jeton, repondreA);
        }
      }
      if (typeof demande.jeton === 'string' && salon.aQuitte(demande.jeton)) {
        return repondreA({ ok: false, erreur: PARTIE_QUITTEE });
      }
      if (salon.demarre) return repondreA({ ok: false, erreur: SALON_INDISPONIBLE });
      const nom = nettoyerNom(demande?.nom);
      if (!nom) return repondreA({ ok: false, erreur: 'Choisis un nom de 2 lettres ou plus.' });

      quitterSalonActuel(socket);
      const resultat = salon.ajouter(nom);
      if (!resultat.ok) return repondreA({ ok: false, erreur: SALON_INDISPONIBLE });
      entrer(socket, salon, resultat.valeur.couleur, resultat.valeur.jeton, repondreA);
    });

    socket.on(MESSAGES.demarrer, (demande: DemandeDemarrage, rappel?: unknown) => {
      const repondreA = repondre<ReponseSimple>(rappel);
      if (!sousLimite(socket)) return repondreA({ ok: false, erreur: 'Trop d’actions. Patiente un instant.' });
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur) return repondreA({ ok: false, erreur: 'Tu n’es dans aucun salon.' });
      const resultat = salon.demarrer(socket.data.couleur, demande?.completerAvecBots === true);
      if (!resultat.ok) return repondreA(resultat);
      repondreA({ ok: true });
      diffuser(salon);
    });

    socket.on(MESSAGES.lancer, () => {
      if (!sousLimite(socket)) return;
      const salon = salonDe(socket);
      if (salon && socket.data.couleur && salon.lancer(socket.data.couleur).ok) diffuser(salon);
    });

    socket.on(MESSAGES.jouer, (demande: DemandeJouer) => {
      if (!sousLimite(socket)) return;
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur || typeof demande?.cle !== 'string' || demande.cle.length > 64) return;
      if (salon.jouer(socket.data.couleur, demande.cle).ok) diffuser(salon);
    });

    socket.on(MESSAGES.quitter, () => {
      quitterSalonActuel(socket);
    });

    socket.on('disconnect', () => {
      limiteur.oublier(socket.id);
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
    const maintenant = Date.now();
    for (const salon of salons.values()) {
      const duree = salon.demarre ? config.dureeVieSalon : config.dureeVieSalonNonDemarre;
      if (maintenant - salon.derniereActivite >= duree) supprimer(salon.code);
    }
    limiteur.nettoyer(maintenant);
  }, 60 * 1000);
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
