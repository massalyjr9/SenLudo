import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { IonContent, IonIcon, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBack, bookOutline, home, refresh, trophy } from 'ionicons/icons';
import { Coup, coupsPossibles } from 'ludo-senegal-moteur';
import { CarteJoueurComponent } from './carte-joueur.component';
import { ControleurPartie, JoueurPartie } from './controleur-partie';
import { Coin, coinEcran, rotationPour } from './geometrie';
import { PartieEnLigneService } from './partie-en-ligne.service';
import { PartieLocaleService } from './partie-locale.service';
import { PlateauComponent } from './plateau.component';

@Component({
  selector: 'app-partie',
  templateUrl: 'partie.page.html',
  styleUrls: ['partie.page.scss'],
  imports: [NgTemplateOutlet, IonContent, IonIcon, PlateauComponent, CarteJoueurComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartiePage {
  /** « locale » ou « en-ligne », lu dans l'adresse. */
  readonly mode = input<string>('locale');

  private readonly locale = inject(PartieLocaleService);
  private readonly enLigne = inject(PartieEnLigneService);
  private readonly navigation = inject(NavController);

  readonly partie = computed((): ControleurPartie => (this.mode() === 'en-ligne' ? this.enLigne : this.locale));
  readonly estEnLigne = computed(() => this.mode() === 'en-ligne');

  readonly coups = computed(() => {
    const partie = this.partie();
    const etat = partie.etat();
    if (!etat || !partie.peutAgir() || etat.phase !== 'JOUER') return [];
    return coupsPossibles(etat);
  });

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
    return `${qui}touche un pion`;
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

  /** Morceaux de confettis de l'écran de victoire. */
  readonly confettis = Array.from({ length: 28 }, (_, i) => ({
    gauche: Math.random() * 100,
    delai: Math.random() * 2.6,
    duree: 2.2 + Math.random() * 1.4,
    couleur: ['ROUGE', 'VERT', 'JAUNE', 'BLEU'][i % 4],
  }));

  constructor() {
    addIcons({ arrowBack, bookOutline, home, refresh, trophy });
  }

  ionViewWillEnter() {
    if (this.partie().etat()) return;
    const reprise = this.estEnLigne() ? false : this.locale.reprendre();
    if (!reprise) this.navigation.navigateRoot('/accueil');
  }

  ionViewWillLeave() {
    if (!this.estEnLigne()) this.locale.suspendre();
  }

  lancer() {
    if (this.peutLancer()) this.partie().lancer();
  }

  jouer(coup: Coup) {
    this.partie().jouer(coup);
  }

  quitter() {
    this.navigation.navigateBack('/accueil');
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
