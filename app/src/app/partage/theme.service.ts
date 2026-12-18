import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** Apparence choisie : automatique selon l'heure, ou forcée en clair ou en sombre. */
export type PreferenceTheme = 'AUTO' | 'CLAIR' | 'SOMBRE';

const CLE_THEME = 'ludo-senegal.theme';
const PREFERENCES: readonly PreferenceTheme[] = ['AUTO', 'CLAIR', 'SOMBRE'];

/** Auto : sombre de 19 h à 7 h, clair le reste de la journée. */
export const estNuit = (heure: number) => heure >= 19 || heure < 7;

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly preference = signal<PreferenceTheme>(lirePreference());
  private readonly heure = signal(new Date().getHours());
  readonly sombre = computed(() => {
    const preference = this.preference();
    return preference === 'AUTO' ? estNuit(this.heure()) : preference === 'SOMBRE';
  });

  constructor() {
    // L'heure est relue chaque minute pour basculer pendant qu'on joue.
    const minuteur = setInterval(() => this.heure.set(new Date().getHours()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(minuteur));

    effect(() => {
      const sombre = this.sombre();
      const racine = document.documentElement;
      racine.classList.toggle('theme-clair', !sombre);
      racine.classList.toggle('ion-palette-dark', sombre);
      if (Capacitor.isNativePlatform()) {
        // Icônes des barres système claires sur fond sombre, foncées sur fond clair.
        SystemBars.setStyle({ style: sombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
      }
    });
  }

  choisir(preference: PreferenceTheme) {
    this.preference.set(preference);
    try {
      localStorage.setItem(CLE_THEME, preference);
    } catch {
      // Préférence non retenue, sans conséquence.
    }
  }
}

function lirePreference(): PreferenceTheme {
  try {
    const valeur = localStorage.getItem(CLE_THEME) as PreferenceTheme | null;
    return valeur && PREFERENCES.includes(valeur) ? valeur : 'AUTO';
  } catch {
    return 'AUTO';
  }
}
