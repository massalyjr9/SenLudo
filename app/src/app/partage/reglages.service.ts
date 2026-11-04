import { Injectable, computed, signal } from '@angular/core';

export type Vitesse = 'LENTE' | 'NORMALE' | 'RAPIDE';

/** Multiplie les durées d'animation et l'attente des bots. */
const FACTEURS: Record<Vitesse, number> = { LENTE: 1.5, NORMALE: 1, RAPIDE: 0.5 };

const CLE_VITESSE = 'ludo-senegal.vitesse';

/** Réglages de confort du joueur, gardés sur le téléphone. */
@Injectable({ providedIn: 'root' })
export class ReglagesService {
  readonly vitesse = signal<Vitesse>(lire(CLE_VITESSE, ['LENTE', 'NORMALE', 'RAPIDE'], 'NORMALE'));
  readonly facteur = computed(() => FACTEURS[this.vitesse()]);

  choisirVitesse(vitesse: Vitesse) {
    this.vitesse.set(vitesse);
    ecrire(CLE_VITESSE, vitesse);
  }
}

function lire<T extends string>(cle: string, valeurs: T[], defaut: T): T {
  try {
    const valeur = localStorage.getItem(cle) as T | null;
    return valeur && valeurs.includes(valeur) ? valeur : defaut;
  } catch {
    return defaut;
  }
}

function ecrire(cle: string, valeur: string) {
  try {
    localStorage.setItem(cle, valeur);
  } catch {
    // Préférence non retenue, sans conséquence.
  }
}
