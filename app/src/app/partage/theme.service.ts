import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** Apparence choisie : celle du téléphone, ou forcée en clair ou en sombre. */
export type PreferenceTheme = 'SYSTEME' | 'CLAIR' | 'SOMBRE';

const CLE_THEME = 'ludo-senegal.theme';
const PREFERENCES: readonly PreferenceTheme[] = ['SYSTEME', 'CLAIR', 'SOMBRE'];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly preference = signal<PreferenceTheme>(lirePreference());
  private readonly systemeSombre = signal(true);
  readonly sombre = computed(() => {
    const preference = this.preference();
    return preference === 'SYSTEME' ? this.systemeSombre() : preference === 'SOMBRE';
  });

  constructor() {
    const requete = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (requete) {
      this.systemeSombre.set(requete.matches);
      const suivre = (e: MediaQueryListEvent) => this.systemeSombre.set(e.matches);
      requete.addEventListener('change', suivre);
      inject(DestroyRef).onDestroy(() => requete.removeEventListener('change', suivre));
    }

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
    return valeur && PREFERENCES.includes(valeur) ? valeur : 'SYSTEME';
  } catch {
    return 'SYSTEME';
  }
}
