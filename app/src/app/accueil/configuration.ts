import { COULEURS, Couleur, NiveauBot } from 'ludo-senegal-moteur';
import type { Place } from '../partie/partie-locale.service';

export type ModeLocal = 'ORDINATEUR' | 'AMIS';

export interface Configuration {
  mode: ModeLocal;
  nombre: number;
  couleur: Couleur;
  niveau: NiveauBot;
}

export const CONFIGURATION_PAR_DEFAUT: Configuration = { mode: 'ORDINATEUR', nombre: 2, couleur: 'ROUGE', niveau: 'NORMAL' };

/**
 * Couleurs en jeu : à 2, les joueurs sont face à face ; à 3, la couleur choisie et les deux suivantes.
 * Contre l'ordinateur, le joueur a sa couleur et les bots prennent les autres.
 */
export function placesPour(configuration: Configuration): Record<Couleur, Place> {
  const depart = configuration.mode === 'ORDINATEUR' ? COULEURS.indexOf(configuration.couleur) : 0;
  const decalages = configuration.nombre === 2 ? [0, 2] : configuration.nombre === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  const enJeu = decalages.map((d) => COULEURS[(depart + d) % 4]);

  const places = { ROUGE: 'ABSENT', VERT: 'ABSENT', JAUNE: 'ABSENT', BLEU: 'ABSENT' } as Record<Couleur, Place>;
  for (const couleur of enJeu) {
    const humain = configuration.mode === 'AMIS' || couleur === enJeu[0];
    places[couleur] = humain ? 'HUMAIN' : 'BOT';
  }
  return places;
}
