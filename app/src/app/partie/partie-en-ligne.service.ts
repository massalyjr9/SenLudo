import { Injectable, computed, signal } from '@angular/core';
import {
  AvisExclusion,
  Coup,
  Couleur,
  DemandeCreation,
  DemandeDemarrage,
  DemandeRejoindre,
  EtatPartie,
  InfoSalon,
  MESSAGES,
  MajPartie,
  ReponseEntree,
  ReponseSimple,
  cleCoup,
} from 'ludo-senegal-moteur';
import { Socket, io } from 'socket.io-client';
import { environment } from '../../environments/environment';
import { ControleurPartie } from './controleur-partie';

const CLE_SESSION = 'ludo-senegal.session-en-ligne';
const DELAI_REPONSE = 8000;
/** Un serveur endormi (hébergement gratuit) peut mettre jusqu'à une minute à se réveiller. */
const DELAI_REVEIL = 75000;

interface Session {
  code: string;
  jeton: string;
  nom: string;
}

/** Partie en ligne : le serveur lance le dé et valide les coups, l'app affiche et anime. */
@Injectable({ providedIn: 'root' })
export class PartieEnLigneService extends ControleurPartie {
  readonly salon = signal<InfoSalon | null>(null);
  readonly maCouleur = signal<Couleur | null>(null);
  readonly connecte = signal(false);
  /** Vrai pendant qu'on attend le réveil du serveur. */
  readonly reveilEnCours = signal(false);
  /** Heure locale (ms) à laquelle le serveur jouera à la place du joueur actif, et durée du délai. */
  readonly delai = signal<{ echeance: number; total: number } | null>(null);
  /** Message reçu quand le serveur nous a retiré de la partie pour inactivité. */
  readonly exclusion = signal<string | null>(null);
  readonly couleursLocales = computed(() => {
    const couleur = this.maCouleur();
    return couleur ? [couleur] : [];
  });
  readonly suisHote = computed(() => {
    const salon = this.salon();
    return salon !== null && salon.hote === this.maCouleur();
  });

  private socket: Socket | null = null;
  private dernierEtatRecu: EtatPartie | null = null;

  async creer(nom: string, nombreJoueurs: number): Promise<string | null> {
    const demande: DemandeCreation = { nom, nombreJoueurs };
    return this.entrer(await this.demander<ReponseEntree>(MESSAGES.creer, demande), nom);
  }

  async rejoindre(code: string, nom: string): Promise<string | null> {
    const session = lireSession();
    const demande: DemandeRejoindre = {
      code: code.trim().toUpperCase(),
      nom,
      jeton: session?.code === code.trim().toUpperCase() ? session.jeton : undefined,
    };
    return this.entrer(await this.demander<ReponseEntree>(MESSAGES.rejoindre, demande), nom);
  }

  /** Reprend la dernière session après une fermeture de l'app ou une coupure réseau. */
  async reprendre(): Promise<boolean> {
    const session = lireSession();
    if (!session) return false;
    return (await this.rejoindre(session.code, session.nom)) === null;
  }

  sessionEnregistree(): Session | null {
    return lireSession();
  }

  async demarrer(completerAvecBots: boolean): Promise<string | null> {
    const demande: DemandeDemarrage = { completerAvecBots };
    const reponse = await this.demander<ReponseSimple>(MESSAGES.demarrer, demande);
    return reponse.ok ? null : reponse.erreur;
  }

  /** Quitte le salon pour de bon : pendant la partie, un bot prend la place et on ne peut plus revenir. */
  quitter() {
    this.socket?.emit(MESSAGES.quitter);
    this.oublier();
  }

  private oublier() {
    effacerSession();
    this.salon.set(null);
    this.maCouleur.set(null);
    this.etat.set(null);
    this.delai.set(null);
    this.dernierEtatRecu = null;
  }

  lancer() {
    if (this.peutAgir() && this.etat()?.phase === 'LANCER') this.socket?.emit(MESSAGES.lancer);
  }

  jouer(coup: Coup) {
    if (this.peutAgir() && this.etat()?.phase === 'JOUER') this.socket?.emit(MESSAGES.jouer, { cle: cleCoup(coup) });
  }

  private entrer(reponse: ReponseEntree, nom: string): string | null {
    if (!reponse.ok) return reponse.erreur;
    this.maCouleur.set(reponse.couleur);
    ecrireSession({ code: reponse.code, jeton: reponse.jeton, nom });
    return null;
  }

  /** Ouvre la connexion dès l'arrivée sur l'écran en ligne, pour réveiller le serveur au plus tôt. */
  preparer() {
    this.connexion();
  }

  private async attendreConnexion(socket: Socket): Promise<boolean> {
    if (socket.connected) return true;
    this.reveilEnCours.set(true);
    try {
      return await new Promise<boolean>((resoudre) => {
        const minuterie = setTimeout(() => resoudre(false), DELAI_REVEIL);
        socket.once('connect', () => {
          clearTimeout(minuterie);
          resoudre(true);
        });
      });
    } finally {
      this.reveilEnCours.set(false);
    }
  }

  private async demander<T extends { ok: boolean }>(message: string, donnees: unknown): Promise<T> {
    const socket = this.connexion();
    if (!(await this.attendreConnexion(socket))) {
      return { ok: false, erreur: 'Impossible de joindre le serveur. Vérifie ta connexion.' } as unknown as T;
    }
    try {
      return (await socket.timeout(DELAI_REPONSE).emitWithAck(message, donnees)) as T;
    } catch {
      return { ok: false, erreur: 'Le serveur ne répond pas. Vérifie ta connexion.' } as unknown as T;
    }
  }

  private connexion(): Socket {
    if (this.socket) return this.socket;
    const socket = io(environment.serveurUrl, { transports: ['websocket'] });
    this.socket = socket;

    let connexions = 0;
    socket.on('connect', () => {
      connexions++;
      this.connecte.set(true);
      // Après une coupure, on reprend sa place avec le jeton.
      if (connexions > 1 && this.maCouleur()) this.reprendre();
    });
    socket.on('disconnect', () => this.connecte.set(false));

    socket.on(MESSAGES.majSalon, (salon: InfoSalon) => {
      this.salon.set(salon);
      this.joueurs.set(
        salon.joueurs.map((j) => ({
          couleur: j.couleur,
          nom: j.nom,
          type: j.bot ? 'BOT' : 'DISTANT',
          connecte: j.connecte,
        })),
      );
    });

    socket.on(MESSAGES.majPartie, (maj: MajPartie) => {
      const avant = this.dernierEtatRecu;
      this.dernierEtatRecu = maj.etat;
      this.delai.set(maj.delai ? { echeance: Date.now() + maj.delai.restant, total: maj.delai.total } : null);
      if (maj.action?.type === 'LANCER') this.afficherLancer(maj.action.valeur, maj.etat);
      else if (maj.action?.type === 'COUP' && avant) this.afficherCoup(avant, maj.action.coup, maj.etat);
      else this.afficherEtat(maj.etat);
    });

    socket.on(MESSAGES.exclu, (avis: AvisExclusion) => {
      this.oublier();
      this.exclusion.set(avis.message);
    });

    return socket;
  }
}

function lireSession(): Session | null {
  try {
    const texte = localStorage.getItem(CLE_SESSION);
    return texte ? (JSON.parse(texte) as Session) : null;
  } catch {
    return null;
  }
}

function ecrireSession(session: Session) {
  try {
    localStorage.setItem(CLE_SESSION, JSON.stringify(session));
  } catch {
    // Sans stockage, on ne pourra simplement pas reprendre la partie.
  }
}

function effacerSession() {
  try {
    localStorage.removeItem(CLE_SESSION);
  } catch {
    // Rien à faire.
  }
}
