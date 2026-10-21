import { Coup, Couleur, Evenement, entreeMaison } from 'ludo-senegal-moteur';

export const NOMS_COULEURS: Readonly<Record<Couleur, string>> = {
  ROUGE: 'Rouge',
  VERT: 'Vert',
  JAUNE: 'Jaune',
  BLEU: 'Bleu',
};

const MAISONS: Readonly<Record<Couleur, string>> = {
  ROUGE: 'rouge',
  VERT: 'verte',
  JAUNE: 'jaune',
  BLEU: 'bleue',
};

/**
 * Texte d'un bouton de choix pour un coup. `autres` contient les autres coups
 * du même pion, pour distinguer « Rentrer » de « Refaire un tour ».
 */
export function libelleCoup(coup: Coup, couleurPion: Couleur, autres: Coup[] = []): string {
  const valeur = coup.des.join(' + ');
  const capture = coup.captures.length > 0 ? ` et capturer${coup.captures.length > 1 ? ` ${coup.captures.length} pions` : ''}` : '';

  switch (coup.type) {
    case 'SORTIR':
      return `Sortir (${valeur})${capture}`;
    case 'LIBERER':
      return `Libérer (${valeur})`;
    case 'RECULER':
      // Son propre pion qui redescend du haut de sa maison, ou un intrus qui recule chez l'adversaire.
      if (coup.destination.type === 'PISTE' && coup.destination.case === entreeMaison(couleurPion)) {
        return `Redescendre de 5 cases (${valeur})${capture}`;
      }
      return `Reculer (${valeur})${capture}`;
    case 'ECRASER':
      return `Écraser le blocage (${valeur})`;
    case 'AVANCER': {
      const destination = coup.destination;
      if (destination.type === 'ARRIVE') return `Arriver au centre (${valeur})`;
      if (destination.type === 'MAISON' && destination.couleur !== couleurPion) {
        return `Entrer dans la maison ${MAISONS[destination.couleur]} (${valeur})${capture}`;
      }
      const memeValeur = autres.filter((a) => a !== coup && a.type === 'AVANCER' && a.des[0] === coup.des[0]);
      if (memeValeur.length > 0) {
        if (destination.type === 'MAISON') return `Rentrer à la maison (${valeur})${capture}`;
        const choixMaisonPropre = memeValeur.some(
          (a) => a.destination.type === 'MAISON' && a.destination.couleur === couleurPion,
        );
        if (choixMaisonPropre) return `Refaire un tour (${valeur})${capture}`;
      }
      return `Avancer de ${valeur}${capture}`;
    }
  }
}

/** « 1er », « 2e », « 3e »… */
export function rangTexte(rang: number): string {
  return rang === 1 ? '1er' : `${rang}e`;
}

/** `rang` : place du joueur dans le classement, pour un joueur qui vient de finir sa course. */
export function messageEvenement(evenement: Evenement, nom: string, rang = 0): string {
  switch (evenement.type) {
    case 'SIX_PERDUS':
      return `${nom} a fait six 6 : ils sont perdus.`;
    case 'DES_PERDUS':
      return `${nom} ne peut plus jouer : valeurs perdues.`;
    case 'VICTOIRE':
      return `${nom} a gagné !`;
    case 'CLASSE':
      return `${nom} termine ${rangTexte(rang)}.`;
    case 'DISQUALIFIE':
      return `${nom} est disqualifié.`;
    case 'RELANCE':
      return `${nom} relance le dé !`;
  }
}
