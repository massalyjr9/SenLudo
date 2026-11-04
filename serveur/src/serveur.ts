import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import {
  AvisExclusion,
  CHANCES_MAX,
  Couleur,
  DemandeCreation,
  DemandeDemarrage,
  DemandeJouer,
  DemandePhrase,
  DemandeRecherche,
  DemandeRejoindre,
  DemandeVoix,
  EtatPartie,
  InfoRecherche,
  InfoSalon,
  MESSAGES,
  MajPartie,
  MessagePhrase,
  MessageVoix,
  PHRASES_RAPIDES,
  PartieTrouvee,
  ReponseEntree,
  ReponseServeursIce,
  ReponseSimple,
  SignalVoix,
  TAILLE_SDP_MAX,
  tirerDe,
} from 'ludo-senegal-moteur';
import { Server, Socket } from 'socket.io';
import { FileAttente } from './file-attente.js';
import { Limiteur } from './limiteur.js';
import { Attendu, Salon, nettoyerNom } from './salon.js';
import { FournisseurIce, sansRelais } from './turn.js';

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
  /** Nombre maximum de signaux du chat vocal par socket et par fenêtre (une connexion en demande une dizaine). */
  maxSignauxVoix: number;
  /** Nombre maximum de phrases rapides par socket et par fenêtre. */
  maxPhrases: number;
  /** Serveurs relais (TURN) du chat vocal, avec des identifiants temporaires. */
  serveursIce: FournisseurIce;
  /** Nombre de joueurs d'une partie rapide. */
  tailleRapide: number;
  /** Attente après laquelle une partie rapide part avec au moins deux joueurs, complétée par des bots (ms). */
  attenteRapide: number;
}

export const OPTIONS_PAR_DEFAUT: OptionsServeur = {
  port: 3000,
  origines: '*',
  delaiBot: 900,
  delaiLancer: 25000,
  delaiChoix: 30000,
  dureeVieSalon: 2 * 60 * 60 * 1000,
  dureeVieSalonNonDemarre: 10 * 60 * 1000,
  maxSalons: 500,
  maxActions: 40,
  fenetreActions: 10 * 1000,
  maxSignauxVoix: 120,
  maxPhrases: 5,
  serveursIce: sansRelais,
  tailleRapide: 4,
  attenteRapide: 45 * 1000,
};

const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LONGUEUR_CODE = 5;
/** Les messages du jeu tiennent dans quelques centaines d'octets, ceux du chat vocal dans quelques Ko. */
const TAILLE_MESSAGE_MAX = 16 * 1024;
/** Une ligne de candidat ICE fait une centaine de caractères. */
const TAILLE_CANDIDAT_MAX = 1024;
/** Même message pour un code inconnu et un salon déjà commencé, pour ne rien révéler. */
const SALON_INDISPONIBLE = 'Ce salon n’est pas disponible.';
const PARTIE_QUITTEE = 'Tu as quitté cette partie ou en as été disqualifié : tu ne peux plus y revenir.';
const AVIS_EXCLUSION = `Tu as laissé passer ${CHANCES_MAX} tours sans jouer : tu es disqualifié et classé dernier.`;

interface DonneesSocket {
  code?: string;
  couleur?: Couleur;
}

/** Évènements envoyés par le serveur aux clients. */
interface EvenementsServeur {
  [MESSAGES.majSalon]: (info: InfoSalon) => void;
  [MESSAGES.majPartie]: (maj: MajPartie) => void;
  [MESSAGES.exclu]: (avis: AvisExclusion) => void;
  [MESSAGES.voixSignal]: (message: MessageVoix) => void;
  [MESSAGES.majRecherche]: (info: InfoRecherche) => void;
  [MESSAGES.partieTrouvee]: (partie: PartieTrouvee) => void;
  [MESSAGES.phrase]: (message: MessagePhrase) => void;
}

type Rappel<T> = (reponse: T) => void;

/** Dé des salons, tiré avec le hasard cryptographique de Node. */
function tirerDeSur(etat: EtatPartie): number {
  return tirerDe(etat, () => randomInt(2 ** 32) / 2 ** 32);
}

/** Ne laisse passer que des signaux WebRTC bien formés et de taille raisonnable. */
function signalValide(signal: unknown): signal is SignalVoix {
  if (!signal || typeof signal !== 'object') return false;
  const s = signal as Record<string, unknown>;
  if (s['type'] === 'offre' || s['type'] === 'reponse') {
    return typeof s['sdp'] === 'string' && s['sdp'].length <= TAILLE_SDP_MAX;
  }
  if (s['type'] !== 'candidat' || !s['candidat'] || typeof s['candidat'] !== 'object') return false;
  const c = s['candidat'] as Record<string, unknown>;
  return (
    typeof c['candidate'] === 'string' &&
    c['candidate'].length <= TAILLE_CANDIDAT_MAX &&
    (c['sdpMid'] === undefined || c['sdpMid'] === null || (typeof c['sdpMid'] === 'string' && c['sdpMid'].length <= 32)) &&
    (c['sdpMLineIndex'] === undefined || c['sdpMLineIndex'] === null || Number.isInteger(c['sdpMLineIndex']))
  );
}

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
  const limiteurVoix = new Limiteur(config.maxSignauxVoix, config.fenetreActions);
  const limiteurPhrases = new Limiteur(config.maxPhrases, config.fenetreActions);
  const file = new FileAttente(config.tailleRapide, config.attenteRapide);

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

    // Un joueur absent qui a déjà laissé passer un délai ce tour-ci ne fait pas attendre les autres une seconde fois.
    const rapide = attendu === 'BOT' || salon.joueALaPlace;
    const total = rapide ? config.delaiBot : salon.etat!.phase === 'LANCER' ? config.delaiLancer : config.delaiChoix;
    const minuterie = setTimeout(() => {
      attentes.delete(salon.code);
      if (attendu === 'BOT') {
        salon.jouerAutomatiquement();
      } else {
        const exclu = salon.expirer();
        if (exclu) {
          retirerSocket(salon, exclu, AVIS_EXCLUSION);
          if (salon.abandonne) return supprimer(salon.code);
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
    if (salon.abandonne) supprimer(salon.code);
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

  /** Dit à chaque joueur en attente combien ils sont. */
  const annoncerFile = () => {
    const info: InfoRecherche = { enAttente: file.longueur, taille: file.taille };
    for (const id of file.ids()) io.sockets.sockets.get(id)?.emit(MESSAGES.majRecherche, info);
  };

  /** Place dans un nouveau salon chaque groupe prêt de la file d'attente, et lance la partie. */
  const former = () => {
    let forme = false;
    for (let groupe = file.prendreGroupe(); groupe; groupe = file.prendreGroupe()) {
      forme = true;
      const presents = groupe.flatMap((a) => {
        const socket = io.sockets.sockets.get(a.id);
        return socket?.connected ? [{ socket, nom: a.nom }] : [];
      });
      if (presents.length < 2 || salons.size >= config.maxSalons) {
        presents.forEach(({ socket, nom }) => file.ajouter(socket.id, nom));
        if (salons.size >= config.maxSalons) break;
        continue;
      }
      const salon = new Salon(nouveauCode(), config.tailleRapide, tirerDeSur);
      salons.set(salon.code, salon);
      presents.forEach(({ socket, nom }, i) => {
        const resultat = salon.ajouter(nom);
        if (!resultat.ok) return;
        const { couleur, jeton } = resultat.valeur;
        socket.data.code = salon.code;
        socket.data.couleur = couleur;
        socket.join(salon.code);
        socketsActifs.set(`${salon.code}:${couleur}`, socket.id);
        socket.emit(MESSAGES.partieTrouvee, { code: salon.code, couleur, jeton, humains: presents.length, hote: i === 0 });
      });
      salon.demarrer(salon.hote!, true);
      diffuser(salon);
    }
    if (forme) annoncerFile();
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

      file.retirer(socket.id);
      quitterSalonActuel(socket);
      const salon = new Salon(nouveauCode(), demande.nombreJoueurs, tirerDeSur);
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

      file.retirer(socket.id);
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

    socket.on(MESSAGES.revanche, (_demande: unknown, rappel?: unknown) => {
      const repondreA = repondre<ReponseSimple>(rappel);
      if (!sousLimite(socket)) return repondreA({ ok: false, erreur: 'Trop d’actions. Patiente un instant.' });
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur) return repondreA({ ok: false, erreur: 'Tu n’es dans aucun salon.' });
      const resultat = salon.demanderRevanche(socket.data.couleur);
      if (!resultat.ok) return repondreA(resultat);
      repondreA({ ok: true });
      diffuser(salon);
    });

    socket.on(MESSAGES.phrase, (demande: DemandePhrase) => {
      if (!limiteurPhrases.permettre(socket.id)) return;
      const salon = salonDe(socket);
      const couleur = socket.data.couleur;
      const indice = demande?.indice;
      if (!salon || !couleur || !Number.isInteger(indice) || indice < 0 || indice >= PHRASES_RAPIDES.length) return;
      if (salon.peutParler(couleur)) io.to(salon.code).emit(MESSAGES.phrase, { couleur, indice });
    });

    socket.on(MESSAGES.chercher, (demande: DemandeRecherche, rappel?: unknown) => {
      const repondreA = repondre<ReponseSimple>(rappel);
      if (!sousLimite(socket)) return repondreA({ ok: false, erreur: 'Trop d’actions. Patiente un instant.' });
      const nom = nettoyerNom(demande?.nom);
      if (!nom) return repondreA({ ok: false, erreur: 'Choisis un nom de 2 lettres ou plus.' });
      if (salons.size >= config.maxSalons || file.longueur >= config.maxSalons * config.tailleRapide) {
        return repondreA({ ok: false, erreur: 'Le serveur est plein. Réessaie dans quelques minutes.' });
      }
      quitterSalonActuel(socket);
      file.ajouter(socket.id, nom);
      repondreA({ ok: true });
      annoncerFile();
      former();
    });

    socket.on(MESSAGES.annulerRecherche, () => {
      if (file.retirer(socket.id)) annoncerFile();
    });

    socket.on(MESSAGES.voixEtat, (demande: DemandeVoix) => {
      if (!sousLimite(socket)) return;
      const salon = salonDe(socket);
      if (!salon || !socket.data.couleur || typeof demande?.actif !== 'boolean') return;
      if (salon.changerVoix(socket.data.couleur, demande.actif)) io.to(salon.code).emit(MESSAGES.majSalon, salon.info());
    });

    // Identifiants du relais TURN, seulement pour un joueur installé dans un salon.
    socket.on(MESSAGES.voixServeurs, async (_demande: unknown, rappel?: unknown) => {
      const repondreA = repondre<ReponseServeursIce>(rappel);
      if (!sousLimite(socket) || !salonDe(socket)) return repondreA({ serveurs: [] });
      repondreA({ serveurs: await config.serveursIce() });
    });

    // Relais d'un joueur à l'autre, seulement entre deux joueurs du même salon qui ont rejoint le vocal.
    socket.on(MESSAGES.voixSignal, (message: MessageVoix) => {
      if (!limiteurVoix.permettre(socket.id)) return;
      const salon = salonDe(socket);
      const de = socket.data.couleur;
      if (!salon || !de || typeof message?.couleur !== 'string' || !signalValide(message.signal)) return;
      if (!salon.enVoixEnsemble(de, message.couleur)) return;
      const destinataire = io.sockets.sockets.get(socketsActifs.get(`${salon.code}:${message.couleur}`) ?? '');
      destinataire?.emit(MESSAGES.voixSignal, { couleur: de, signal: message.signal });
    });

    socket.on(MESSAGES.quitter, () => {
      quitterSalonActuel(socket);
    });

    socket.on('disconnect', () => {
      limiteur.oublier(socket.id);
      limiteurVoix.oublier(socket.id);
      limiteurPhrases.oublier(socket.id);
      if (file.retirer(socket.id)) annoncerFile();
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
    limiteurVoix.nettoyer(maintenant);
    limiteurPhrases.nettoyer(maintenant);
  }, 60 * 1000);
  nettoyage.unref();
  // Les parties rapides qui attendent depuis trop longtemps partent avec des bots.
  const recherche = setInterval(() => {
    if (file.longueur > 0) former();
  }, 1000);
  recherche.unref();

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
        clearInterval(recherche);
        for (const code of [...salons.keys()]) supprimer(code);
        io.close(() => fin());
      }),
  };
}
