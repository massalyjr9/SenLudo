import { Signal, computed, inject, signal } from '@angular/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Coup, Couleur, EtatPartie, Position, cheminCoup, coupAutomatique, joueurActif } from 'ludo-senegal-moteur';
import { ReglagesService } from '../partage/reglages.service';
import { SonsService } from '../partage/sons.service';
import { NOMS_COULEURS } from './libelles';

export type TypeJoueur = 'HUMAIN' | 'BOT' | 'DISTANT';

export interface JoueurPartie {
  couleur: Couleur;
  nom: string;
  type: TypeJoueur;
  connecte: boolean;
  /** En ligne seulement : tours que le serveur a dû jouer à sa place. */
  chancesPerdues?: number;
  disqualifie?: boolean;
  /** En ligne seulement : le joueur a rejoint le chat vocal. */
  voix?: boolean;
  /** En ligne seulement, partie finie : le joueur a demandé la revanche. */
  revanche?: boolean;
}

const DUREE_LANCER = 650;
const DUREE_PAS = 140;
/** Pause avant un coup joué à la place du joueur, pour qu'il voie ce qui se passe. */
const DELAI_AUTOMATIQUE = 400;
/** Pause avant que le dé se lance seul, avec le réglage « lancer automatique ». */
const DELAI_LANCER_AUTO = 500;

const attendre = (ms: number) => new Promise<void>((fin) => setTimeout(fin, ms));

/** Vrai si le dernier coup a fini la course d'un joueur (son propre son prend alors le relais). */
const finDeCourse = (etat: EtatPartie) => etat.evenement?.type === 'VICTOIRE' || etat.evenement?.type === 'CLASSE';

/**
 * Partie affichée à l'écran : état, animations du dé et des pions, messages.
 * Les sous-classes décident d'où viennent les coups (téléphone ou serveur).
 */
export abstract class ControleurPartie {
  readonly etat = signal<EtatPartie | null>(null);
  readonly joueurs = signal<JoueurPartie[]>([]);

  /** Positions provisoires des pions pendant une animation. */
  readonly surcharges = signal<Record<string, Position>>({});
  readonly deEnRoulement = signal(false);
  readonly faceDe = signal(6);
  readonly animationEnCours = signal(false);

  /** Couleurs que cet appareil a le droit de jouer. */
  abstract readonly couleursLocales: Signal<Couleur[]>;

  readonly couleurActive = computed(() => {
    const etat = this.etat();
    return etat ? joueurActif(etat) : null;
  });

  readonly peutAgir = computed(() => {
    const etat = this.etat();
    const couleur = this.couleurActive();
    return (
      etat !== null &&
      couleur !== null &&
      etat.phase !== 'TERMINEE' &&
      !this.animationEnCours() &&
      this.couleursLocales().includes(couleur)
    );
  });

  private readonly sons = inject(SonsService);
  /** Vitesse d'animation et lancer automatique, choisis à l'accueil. */
  protected readonly reglages = inject(ReglagesService);
  private file: Promise<void> = Promise.resolve();

  abstract lancer(): void;
  abstract jouer(coup: Coup): void;

  nomDe(couleur: Couleur): string {
    return this.joueurs().find((j) => j.couleur === couleur)?.nom ?? NOMS_COULEURS[couleur];
  }

  /** Les animations s'enchaînent dans l'ordre d'arrivée, sans se chevaucher. */
  protected enFile(tache: () => Promise<void>): Promise<void> {
    this.file = this.file.then(tache).catch((erreur) => console.error(erreur));
    return this.file;
  }

  protected afficherLancer(valeur: number, suivant: EtatPartie): Promise<void> {
    this.animationEnCours.set(true);
    return this.enFile(async () => {
      this.animationEnCours.set(true);
      this.deEnRoulement.set(true);
      vibrer();
      this.sons.jouer('DE');
      const debut = Date.now();
      while (Date.now() - debut < DUREE_LANCER * this.reglages.facteur()) {
        this.faceDe.set(1 + Math.floor(Math.random() * 6));
        await attendre(70);
      }
      this.faceDe.set(valeur);
      this.deEnRoulement.set(false);
      await attendre((valeur === 6 || suivant.phase === 'LANCER' ? 250 : 120) * this.reglages.facteur());
      this.valider(suivant);
    });
  }

  protected afficherCoup(avant: EtatPartie, coup: Coup, suivant: EtatPartie): Promise<void> {
    this.animationEnCours.set(true);
    return this.enFile(async () => {
      this.animationEnCours.set(true);
      if (coup.type === 'SORTIR' || coup.type === 'LIBERER') this.sons.jouer('SORTIE');
      for (const position of cheminCoup(avant, coup)) {
        this.surcharges.set({ [coup.pionId]: position });
        if (coup.type !== 'SORTIR' && coup.type !== 'LIBERER') this.sons.jouer('PAS');
        await attendre(DUREE_PAS * this.reglages.facteur());
      }
      if (coup.captures.length > 0) {
        vibrer(ImpactStyle.Heavy);
        this.sons.jouer('CAPTURE');
      } else if (coup.destination.type === 'ARRIVE' && !finDeCourse(suivant)) {
        this.sons.jouer('ARRIVEE');
      }
      this.surcharges.set({});
      this.valider(suivant);
    });
  }

  protected afficherEtat(suivant: EtatPartie): Promise<void> {
    return this.enFile(async () => this.valider(suivant));
  }

  private valider(suivant: EtatPartie) {
    const avant = this.etat();
    this.etat.set(suivant);
    this.animationEnCours.set(false);
    // Pas de message à l'écran : il gênait le joueur suivant. Seul un son signale l'évènement.
    const evenement = suivant.evenement;
    // Une relance suit une capture ou une arrivée, dont le son vient d'être joué.
    if (evenement && evenement.type !== 'RELANCE') {
      this.sons.jouer(evenement.type === 'VICTOIRE' ? 'VICTOIRE' : evenement.type === 'CLASSE' ? 'ARRIVEE' : 'PERDU');
    }
    this.apresChangement(suivant);
    // Seulement quand on voit la partie se terminer, pas en retrouvant une partie déjà finie.
    if (suivant.phase === 'TERMINEE' && avant && avant.phase !== 'TERMINEE') this.surFinDePartie(suivant);
    this.jouerSiSansChoix(suivant);
    this.lancerSiAutomatique(suivant);
  }

  /** Avec le réglage « lancer automatique », le dé part seul quand c'est au joueur de lancer. */
  private lancerSiAutomatique(etat: EtatPartie) {
    if (etat.phase !== 'LANCER' || !this.reglages.lancerAuto() || !this.peutAgir()) return;
    setTimeout(() => {
      if (this.etat() === etat && this.peutAgir()) this.lancer();
    }, DELAI_LANCER_AUTO * this.reglages.facteur());
  }

  /** Quand tous les coups possibles reviennent au même, le joueur n'a pas à toucher de pion. */
  private jouerSiSansChoix(etat: EtatPartie) {
    if (etat.phase !== 'JOUER' || !this.peutAgir()) return;
    const coup = coupAutomatique(etat);
    if (!coup) return;
    setTimeout(() => {
      if (this.etat() === etat && this.peutAgir()) this.jouer(coup);
    }, DELAI_AUTOMATIQUE);
  }

  /** Appelé après chaque nouvel état affiché (sauvegarde, bots...). */
  protected apresChangement(_etat: EtatPartie): void {}

  /** Appelé une fois, quand la partie affichée vient de se terminer. */
  protected surFinDePartie(_etat: EtatPartie): void {}
}

function vibrer(style: ImpactStyle = ImpactStyle.Light) {
  Haptics.impact({ style }).catch(() => undefined);
}
