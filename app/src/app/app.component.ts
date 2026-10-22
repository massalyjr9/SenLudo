import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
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
  }
}
