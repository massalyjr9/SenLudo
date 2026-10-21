import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import type { PostHog } from 'posthog-js';
import { environment } from '../../environments/environment';

type Proprietes = Record<string, string | number | boolean>;

/**
 * Statistiques d'usage anonymes (PostHog) : parties jouées, modes, niveaux…
 * Aucun nom ni donnée personnelle, seulement un identifiant aléatoire par appareil.
 * PostHog est chargé après le démarrage, pour ne pas ralentir l'ouverture du jeu.
 */
@Injectable({ providedIn: 'root' })
export class StatistiquesService {
  private readonly posthog: Promise<PostHog | null> = this.charger();

  envoyer(evenement: string, proprietes: Proprietes = {}) {
    this.posthog.then((posthog) => posthog?.capture(evenement, proprietes)).catch(() => {});
  }

  private async charger(): Promise<PostHog | null> {
    const config = environment.statistiques;
    if (!config) return null;
    try {
      const { default: posthog } = await import('posthog-js');
      posthog.init(config.cle, {
        api_host: config.hote,
        persistence: 'localStorage',
        person_profiles: 'identified_only',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        disable_surveys: true,
      });
      posthog.register({ plateforme: Capacitor.getPlatform(), installee: estInstallee() });
      return posthog;
    } catch {
      // Statistiques indisponibles (bloqueur de pub, hors ligne) : le jeu continue sans.
      return null;
    }
  }
}

/** Version web ajoutée à l'écran d'accueil (PWA), ou app native. */
function estInstallee(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
}
