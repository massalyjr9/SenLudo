import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { ActionSheetController, AlertController, IonContent, IonIcon, IonModal, IonSpinner, NavController, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBack, chatbubbleEllipsesOutline, exitOutline, home, mic, micOff, refresh, repeat, settingsOutline, trophy } from 'ionicons/icons';
import { ParametresComponent } from '../partage/parametres.component';
import { Couleur, Coup, PHRASES_RAPIDES, classementFinal, coupsPossibles, joueursEnCourse } from 'ludo-senegal-moteur';
import { CarteJoueurComponent } from './carte-joueur.component';
import { ControleurPartie, JoueurPartie } from './controleur-partie';
import { Coin, coinEcran, rotationPour } from './geometrie';
import { rangTexte } from './libelles';
import { PartieEnLigneService } from './partie-en-ligne.service';
import { PartieLocaleService } from './partie-locale.service';
import { PlateauComponent } from './plateau.component';
import { VoixService } from './voix.service';

/** Adresse qui reçoit les signalements de joueurs (la même que dans la politique de confidentialité). */
const EMAIL_SIGNALEMENT = 'midyk.dev@gmail.com';

@Component({
  selector: 'app-partie',
  templateUrl: 'partie.page.html',
  styleUrls: ['partie.page.scss'],
  imports: [NgTemplateOutlet, IonContent, IonIcon, IonModal, IonSpinner, PlateauComponent, CarteJoueurComponent, ParametresComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartiePage {
  /** « locale » ou « en-ligne », lu dans l'adresse. */
  readonly mode = input<string>('locale');

  private readonly locale = inject(PartieLocaleService);
  private readonly enLigne = inject(PartieEnLigneService);
  private readonly navigation = inject(NavController);
  private readonly alertes = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly feuilles = inject(ActionSheetController);
  readonly voix = inject(VoixService);
  /** Avance quatre fois par seconde pour le compte à rebours. */
  private readonly horloge = signal(Date.now());

  private readonly plateau = viewChild(PlateauComponent);

  readonly partie = computed((): ControleurPartie => (this.mode() === 'en-ligne' ? this.enLigne : this.locale));
  readonly estEnLigne = computed(() => this.mode() === 'en-ligne');

  readonly coups = computed(() => {
    const partie = this.partie();
    const etat = partie.etat();
    if (!etat || !partie.peutAgir() || etat.phase !== 'JOUER') return [];
    return coupsPossibles(etat);
  });

  /** Coups posés sur le plateau : renoncer à ses valeurs passe par la croix rouge sur le pion. */
  readonly coupsPlateau = computed(() => this.coups().filter((c) => c.type !== 'PASSER'));

  /** Proposé quand le seul coup possible est d'entrer sans capturer dans une maison adverse. */
  readonly coupPasser = computed(() => this.coups().find((c) => c.type === 'PASSER') ?? null);

  readonly peutLancer = computed(() => {
    const partie = this.partie();
    return partie.peutAgir() && partie.etat()?.phase === 'LANCER';
  });

  readonly rotation = computed(() => {
    const locales = this.partie().couleursLocales();
    return locales.length === 1 ? rotationPour(locales[0]) : 0;
  });

  /** Joueurs rangés par coin de l'écran, pour placer chaque carte à côté de sa base. */
  private readonly parCoin = computed(() => {
    const coins: Partial<Record<Coin, JoueurPartie>> = {};
    for (const joueur of this.partie().joueurs()) coins[coinEcran(joueur.couleur, this.rotation())] = joueur;
    return coins;
  });

  readonly rangeeHaut = computed(() => [this.parCoin().HAUT_GAUCHE ?? null, this.parCoin().HAUT_DROITE ?? null]);
  readonly rangeeBas = computed(() => [this.parCoin().BAS_GAUCHE ?? null, this.parCoin().BAS_DROITE ?? null]);

  readonly consigne = computed(() => {
    const partie = this.partie();
    const etat = partie.etat();
    const couleur = partie.couleurActive();
    if (!etat || !couleur || etat.phase === 'TERMINEE') return '';
    const joueur = partie.joueurs().find((j) => j.couleur === couleur);
    if (!partie.couleursLocales().includes(couleur)) {
      if (joueur?.type === 'BOT') return `${joueur.nom} réfléchit…`;
      if (joueur && !joueur.connecte) return `${joueur.nom} est absent, l'ordi joue pour lui`;
      return `Au tour de ${partie.nomDe(couleur)}`;
    }
    if (partie.animationEnCours()) return '…';
    const qui = partie.couleursLocales().length > 1 ? `${partie.nomDe(couleur)}, ` : '';
    if (etat.phase === 'LANCER') return etat.des.length > 0 ? `${qui}un 6 ! Relance` : `${qui}lance le dé`;
    // Pion choisi : ses cases d'arrivée sont allumées sur le plateau.
    if (this.plateau()?.pionSelectionne()) {
      return this.coupPasser() ? `${qui}entre ou touche la croix pour passer` : `${qui}touche la case où aller`;
    }
    return `${qui}touche un pion`;
  });

  /** Temps laissé au joueur actif en ligne avant que le serveur joue à sa place. */
  readonly chrono = computed(() => {
    const delai = this.estEnLigne() ? this.enLigne.delai() : null;
    if (!delai) return null;
    const restant = Math.max(0, delai.echeance - this.horloge());
    const couleur = this.partie().couleurActive();
    return {
      secondes: Math.ceil(restant / 1000),
      fraction: restant / delai.total,
      monTour: couleur !== null && this.partie().couleursLocales().includes(couleur),
    };
  });

  readonly libelleMicro = computed(() => {
    if (!this.voix.actif()) return 'Rejoindre le chat vocal';
    return this.voix.muet() ? 'Réactiver mon micro' : 'Couper mon micro';
  });

  /** Pions arrivés au centre, par couleur. */
  readonly arrives = computed(() => {
    const etat = this.partie().etat();
    const compte: Record<string, number> = {};
    for (const pion of etat?.pions ?? []) {
      if (pion.position.type === 'ARRIVE') compte[pion.couleur] = (compte[pion.couleur] ?? 0) + 1;
    }
    return compte;
  });

  /** Classement affiché en fin de partie : ordre d'arrivée, puis les disqualifiés. */
  readonly classement = computed(() => {
    const etat = this.partie().etat();
    if (!etat || etat.phase !== 'TERMINEE') return [];
    return classementFinal(etat).map((couleur, i) => ({
      couleur,
      rang: rangTexte(i + 1),
      nom: this.partie().nomDe(couleur),
      disqualifie: etat.disqualifies.includes(couleur),
    }));
  });

  /** En ligne, partie finie : qui a demandé la revanche, et si on l'a demandée soi-même. */
  readonly revanche = computed(() => {
    if (!this.estEnLigne()) return null;
    const moi = this.enLigne.maCouleur();
    const joueurs = this.partie().joueurs().filter((j) => j.type !== 'BOT' && !j.disqualifie && j.connecte);
    return {
      demandee: joueurs.some((j) => j.couleur === moi && j.revanche),
      autres: joueurs.filter((j) => j.couleur !== moi && j.revanche).map((j) => j.nom),
      attendus: joueurs.filter((j) => j.couleur !== moi && !j.revanche).map((j) => j.nom),
    };
  });
  readonly revancheEnCours = signal(false);
  readonly parametresOuverts = signal(false);

  /** Phrases rapides affichées sur les cartes (en ligne seulement). */
  readonly phrases = computed((): Record<string, string | undefined> => {
    if (!this.estEnLigne()) return {};
    const coupes = this.voix.coupes();
    return Object.fromEntries(Object.entries(this.enLigne.phrases()).filter(([couleur]) => !coupes.has(couleur as Couleur)));
  });

  /** Morceaux de confettis de l'écran de victoire. */
  readonly confettis = Array.from({ length: 28 }, (_, i) => ({
    gauche: Math.random() * 100,
    delai: Math.random() * 2.6,
    duree: 2.2 + Math.random() * 1.4,
    couleur: ['ROUGE', 'VERT', 'JAUNE', 'BLEU'][i % 4],
  }));

  constructor() {
    addIcons({ arrowBack, chatbubbleEllipsesOutline, exitOutline, home, mic, micOff, refresh, repeat, settingsOutline, trophy });
    const minuterie = setInterval(() => this.horloge.set(Date.now()), 250);
    inject(DestroyRef).onDestroy(() => clearInterval(minuterie));
    // Disqualifié par le serveur pour inactivité : l'écran en ligne affiche la raison.
    effect(() => {
      if (this.estEnLigne() && this.enLigne.exclusion()) this.navigation.navigateRoot('/en-ligne');
    });
    effect(() => {
      const erreur = this.voix.erreur();
      if (erreur) this.toasts.create({ message: erreur, duration: 3500, position: 'top' }).then((t) => t.present());
    });
  }

  ionViewWillEnter() {
    if (this.partie().etat()) return;
    const reprise = this.estEnLigne() ? false : this.locale.reprendre();
    if (!reprise) this.navigation.navigateRoot('/accueil');
  }

  ionViewWillLeave() {
    if (!this.estEnLigne()) this.locale.suspendre();
  }

  /** Premier appui : rejoint le chat vocal. Ensuite : coupe ou rétablit son micro, en écoutant toujours les autres. */
  basculerVoix() {
    if (this.voix.actif()) this.voix.basculerMuet();
    else this.voix.activer();
  }

  /** Ouvre la liste des phrases rapides et envoie celle choisie à tout le salon. */
  async choisirPhrase() {
    const feuille = await this.feuilles.create({
      header: 'Phrases rapides',
      buttons: [
        ...PHRASES_RAPIDES.map((texte, indice) => ({ text: texte, handler: () => this.enLigne.envoyerPhrase(indice) })),
        { text: 'Annuler', role: 'cancel' },
      ],
    });
    await feuille.present();
  }

  /** En ligne : un autre joueur humain, qu'on peut couper ou signaler. */
  estAutreHumain(joueur: JoueurPartie): boolean {
    return this.estEnLigne() && joueur.type !== 'BOT' && !this.partie().couleursLocales().includes(joueur.couleur);
  }

  /** Menu d'un autre joueur : couper sa voix et ses phrases chez soi, ou le signaler par e-mail. */
  async menuJoueur(joueur: JoueurPartie) {
    const coupe = this.voix.coupes().has(joueur.couleur);
    const feuille = await this.feuilles.create({
      header: joueur.nom,
      buttons: [
        { text: coupe ? 'Rétablir ce joueur' : 'Couper ce joueur', handler: () => this.voix.basculerCoupe(joueur.couleur) },
        { text: 'Signaler ce joueur', role: 'destructive', handler: () => this.signaler(joueur) },
        { text: 'Annuler', role: 'cancel' },
      ],
    });
    await feuille.present();
  }

  /** Coupe le joueur puis ouvre un e-mail de signalement prérempli. */
  private signaler(joueur: JoueurPartie) {
    if (!this.voix.coupes().has(joueur.couleur)) this.voix.basculerCoupe(joueur.couleur);
    const salon = this.enLigne.salon()?.code ?? '?';
    const sujet = `Signalement d'un joueur SenLudo`;
    const corps = `Joueur signalé : ${joueur.nom}\nSalon : ${salon}\nDate : ${new Date().toISOString()}\n\nCe qui s'est passé :\n`;
    window.location.href = `mailto:${EMAIL_SIGNALEMENT}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
    this.toasts
      .create({ message: 'Joueur coupé. Merci, nous lirons ton signalement.', duration: 3000, position: 'top' })
      .then((t) => t.present());
  }

  async demanderRevanche() {
    if (this.revancheEnCours()) return;
    this.revancheEnCours.set(true);
    const erreur = await this.enLigne.demanderRevanche();
    this.revancheEnCours.set(false);
    if (erreur) this.toasts.create({ message: erreur, duration: 3000, position: 'top' }).then((t) => t.present());
  }

  lancer() {
    if (this.peutLancer()) this.partie().lancer();
  }

  jouer(coup: Coup) {
    this.partie().jouer(coup);
  }

  /** Revient à l'accueil sans quitter : la partie continue et peut être reprise. */
  retourAccueil() {
    this.navigation.navigateBack('/accueil');
  }

  /** Quitte la partie pour de bon, après confirmation. */
  async quitter() {
    const etat = this.partie().etat();
    const couleur = this.enLigne.maCouleur();
    // Ses quatre pions arrivés, le joueur garde sa place au classement en partant.
    const dejaClasse = this.estEnLigne() && etat !== null && couleur !== null && !joueursEnCourse(etat).includes(couleur);
    const alerte = await this.alertes.create({
      header: 'Quitter la partie ?',
      message: dejaClasse
        ? 'Tu gardes ta place au classement, mais tu ne verras pas la fin de la partie.'
        : this.estEnLigne()
          ? 'Tu seras disqualifié et classé dernier, sans pouvoir revenir dans cette partie.'
          : 'La partie sera perdue et ne pourra pas être reprise.',
      buttons: [
        { text: 'Annuler', role: 'cancel' },
        { text: 'Quitter', role: 'destructive' },
      ],
    });
    await alerte.present();
    const { role } = await alerte.onDidDismiss();
    if (role !== 'destructive') return;
    if (this.estEnLigne()) this.enLigne.quitter();
    else this.locale.abandonner();
    this.navigation.navigateRoot('/accueil');
  }

  ouvrirRegles() {
    this.navigation.navigateForward('/regles');
  }

  rejouer() {
    if (this.estEnLigne()) {
      this.enLigne.quitter();
      this.navigation.navigateRoot('/en-ligne');
    } else {
      this.locale.rejouer();
    }
  }

  allerAccueil() {
    if (this.estEnLigne()) this.enLigne.quitter();
    this.navigation.navigateRoot('/accueil');
  }
}
