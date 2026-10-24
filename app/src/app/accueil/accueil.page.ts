import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bookOutline, contrastOutline, globeOutline, hardwareChipOutline, moonOutline, people, play, refresh, sunnyOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { COULEURS, Couleur, NIVEAUX_BOT, NiveauBot } from 'ludo-senegal-moteur';
import { NOMS_COULEURS } from '../partie/libelles';
import { PartieLocaleService } from '../partie/partie-locale.service';
import { LogoComponent } from '../partage/logo.component';
import { ReglagesService, Vitesse } from '../partage/reglages.service';
import { SonsService } from '../partage/sons.service';
import { PreferenceTheme, ThemeService } from '../partage/theme.service';
import { CONFIGURATION_PAR_DEFAUT, Configuration, ModeLocal, placesPour } from './configuration';

const CLE_CONFIGURATION = 'ludo-senegal.configuration';

@Component({
  selector: 'app-accueil',
  templateUrl: 'accueil.page.html',
  styleUrls: ['accueil.page.scss'],
  imports: [IonContent, IonIcon, LogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccueilPage {
  private readonly partie = inject(PartieLocaleService);
  private readonly router = inject(Router);
  readonly theme = inject(ThemeService);
  readonly sons = inject(SonsService);
  readonly reglages = inject(ReglagesService);

  readonly couleurs = COULEURS;
  readonly noms = NOMS_COULEURS;
  readonly nombres = [2, 3, 4];
  readonly niveaux = NIVEAUX_BOT;
  readonly nomsNiveaux: Record<NiveauBot, string> = { FACILE: 'Facile', NORMAL: 'Normal', DIFFICILE: 'Difficile' };
  readonly themes: { valeur: PreferenceTheme; libelle: string; icone: string }[] = [
    { valeur: 'SYSTEME', libelle: 'Auto', icone: 'contrast-outline' },
    { valeur: 'CLAIR', libelle: 'Clair', icone: 'sunny-outline' },
    { valeur: 'SOMBRE', libelle: 'Sombre', icone: 'moon-outline' },
  ];
  readonly vitesses: { valeur: Vitesse; libelle: string }[] = [
    { valeur: 'LENTE', libelle: 'Lente' },
    { valeur: 'NORMALE', libelle: 'Normale' },
    { valeur: 'RAPIDE', libelle: 'Rapide' },
  ];
  readonly configuration = signal<Configuration>(lireConfiguration());
  readonly reprisePossible = signal(false);

  readonly contreOrdinateur = computed(() => this.configuration().mode === 'ORDINATEUR');

  constructor() {
    addIcons({ bookOutline, contrastOutline, globeOutline, hardwareChipOutline, moonOutline, people, play, refresh, sunnyOutline, volumeHighOutline, volumeMuteOutline });
  }

  ionViewWillEnter() {
    this.reprisePossible.set(this.partie.sauvegardeDisponible());
  }

  choisirMode(mode: ModeLocal) {
    this.configuration.update((c) => ({ ...c, mode }));
  }

  choisirNombre(nombre: number) {
    this.configuration.update((c) => ({ ...c, nombre }));
  }

  choisirNiveau(niveau: NiveauBot) {
    this.configuration.update((c) => ({ ...c, niveau }));
  }

  choisirCouleur(couleur: Couleur) {
    this.configuration.update((c) => ({ ...c, couleur }));
  }

  jouer() {
    ecrireConfiguration(this.configuration());
    this.partie.demarrer(placesPour(this.configuration()), this.configuration().niveau);
    this.router.navigateByUrl('/partie/locale');
  }

  reprendre() {
    if (this.partie.reprendre()) this.router.navigateByUrl('/partie/locale');
  }

  ouvrir(adresse: string) {
    this.router.navigateByUrl(adresse);
  }
}

function lireConfiguration(): Configuration {
  try {
    const texte = localStorage.getItem(CLE_CONFIGURATION);
    return texte ? { ...CONFIGURATION_PAR_DEFAUT, ...JSON.parse(texte) } : CONFIGURATION_PAR_DEFAUT;
  } catch {
    return CONFIGURATION_PAR_DEFAUT;
  }
}

function ecrireConfiguration(configuration: Configuration) {
  try {
    localStorage.setItem(CLE_CONFIGURATION, JSON.stringify(configuration));
  } catch {
    // Préférence non retenue, sans conséquence.
  }
}
