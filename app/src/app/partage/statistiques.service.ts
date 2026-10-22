import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { PosthogService } from './posthog.service';

type Proprietes = Record<string, string | number | boolean>;

/**
 * Statistiques d'usage anonymes (PostHog) : parties jouées, modes, niveaux…
 * Aucun nom ni donnée personnelle, seulement un identifiant aléatoire par appareil.
 */
@Injectable({ providedIn: 'root' })
export class StatistiquesService {
  private readonly posthog = inject(PosthogService);

  envoyer(evenement: string, proprietes: Proprietes = {}) {
    this.posthog.capture(evenement, proprietes);
  }

  initialiserPlateforme() {
    this.posthog.register({
      plateforme: Capacitor.getPlatform(),
      installee: estInstallee(),
    });
  }
}

/** Version web ajoutée à l'écran d'accueil (PWA), ou app native. */
function estInstallee(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
}
