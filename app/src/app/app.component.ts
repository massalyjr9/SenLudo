import { Component, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { cheminInvitation } from './partage/invitation';
import { MiseAJourService } from './partage/mise-a-jour.service';
import { StatistiquesService } from './partage/statistiques.service';
import { ThemeService } from './partage/theme.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  constructor() {
    // Applique le thème dès le démarrage, avant le premier écran.
    inject(ThemeService);
    const statistiques = inject(StatistiquesService);
    statistiques.initialiserPlateforme();
    statistiques.envoyer('app_ouverte');
    this.ouvrirLiensInvitation();
    inject(MiseAJourService).surveiller();
  }

  /** App installée : un lien d'invitation (https://…/r/CODE) ouvre directement le salon dans l'app. */
  private ouvrirLiensInvitation() {
    if (!Capacitor.isNativePlatform()) return;
    const router = inject(Router);
    const zone = inject(NgZone);
    App.addListener('appUrlOpen', ({ url }) => {
      const chemin = cheminInvitation(url);
      if (chemin) zone.run(() => router.navigateByUrl(chemin));
    });
  }
}

