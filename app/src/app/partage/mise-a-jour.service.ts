import { Injectable, inject } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { ToastController } from '@ionic/angular';
import { filter } from 'rxjs';
import { StatistiquesService } from './statistiques.service';

/** Une PWA laissée en arrière-plan ne se recharge pas : on revérifie au retour, au plus toutes les 15 min. */
const INTERVALLE_VERIFICATION = 15 * 60 * 1000;

/**
 * Version web : prévient le joueur quand une nouvelle version a été téléchargée en arrière-plan,
 * et la charge s'il le veut. Une partie locale est sauvegardée, une partie en ligne se reprend avec le jeton.
 */
@Injectable({ providedIn: 'root' })
export class MiseAJourService {
  private readonly sw = inject(SwUpdate);
  private readonly toasts = inject(ToastController);
  private readonly statistiques = inject(StatistiquesService);
  private derniereVerification = Date.now();
  private annoncee = false;

  surveiller() {
    // Service worker absent : app native ou développement.
    if (!this.sw.isEnabled) return;
    this.sw.versionUpdates.pipe(filter((evenement) => evenement.type === 'VERSION_READY')).subscribe(() => this.annoncer());
    // Version en cache devenue inutilisable : seul un rechargement répare l'app.
    this.sw.unrecoverable.subscribe(() => document.location.reload());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - this.derniereVerification < INTERVALLE_VERIFICATION) return;
      this.derniereVerification = Date.now();
      this.sw.checkForUpdate().catch(() => undefined);
    });
  }

  private async annoncer() {
    if (this.annoncee) return;
    this.annoncee = true;
    const toast = await this.toasts.create({
      message: 'Nouvelle version disponible',
      position: 'bottom',
      buttons: [
        { text: 'Charger', role: 'charger' },
        { text: 'Plus tard', role: 'cancel' },
      ],
    });
    await toast.present();
    const { role } = await toast.onDidDismiss();
    if (role !== 'charger') return;
    this.statistiques.envoyer('mise_a_jour_chargee');
    await this.sw.activateUpdate().catch(() => undefined);
    document.location.reload();
  }
}
