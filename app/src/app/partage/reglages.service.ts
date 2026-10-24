import { Injectable, computed, signal } from '@angular/core';

export type Vitesse = 'LENTE' | 'NORMALE' | 'RAPIDE';

/** Multiplie les durées d'animation et l'attente des bots. */
const FACTEURS: Record<Vitesse, number> = { LENTE: 1.5, NORMALE: 1, RAPIDE: 0.5 };

const CLE_VITESSE = 'ludo-senegal.vitesse';
const CLE_LANCER_AUTO = 'ludo-senegal.lancer-auto';

/** Réglages de confort du joueur, gardés sur le téléphone. */
@Injectable({ providedIn: 'root' })
export class ReglagesService {
  readonly vitesse = signal<Vitesse>(lire(CLE_VITESSE, ['LENTE', 'NORMALE', 'RAPIDE'], 'NORMALE'));
  /** Le dé se lance seul quand c'est au tour du joueur. */
  readonly lancerAuto = signal(lire(CLE_LANCER_AUTO, ['oui', 'non'], 'non') === 'oui');
  readonly facteur = computed(() => FACTEURS[this.vitesse()]);

  choisirVitesse(vitesse: Vitesse) {
    this.vitesse.set(vitesse);
    ecrire(CLE_VITESSE, vitesse);
  }

  activerLancerAuto(actif: boolean) {
    this.lancerAuto.set(actif);
    ecrire(CLE_LANCER_AUTO, actif ? 'oui' : 'non');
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
