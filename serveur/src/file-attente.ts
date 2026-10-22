/** Un joueur qui attend une partie rapide. */
export interface Attendant {
  id: string;
  nom: string;
  arrivee: number;
}

/**
 * File d'attente des parties rapides, sans réseau ni minuterie pour pouvoir la tester directement.
 * Dès que `taille` joueurs attendent, ils forment une partie. Si le plus ancien attend depuis
 * `attenteMax` et qu'il y a au moins deux joueurs, la partie part avec ceux-là et des bots.
 */
export class FileAttente {
  private readonly attendants: Attendant[] = [];

  constructor(
    readonly taille: number,
    private readonly attenteMax: number,
  ) {}

  get longueur(): number {
    return this.attendants.length;
  }

  /** Ajoute un joueur (ou met à jour son nom s'il attend déjà). */
  ajouter(id: string, nom: string, maintenant = Date.now()) {
    const present = this.attendants.find((a) => a.id === id);
    if (present) present.nom = nom;
    else this.attendants.push({ id, nom, arrivee: maintenant });
  }

  /** Retire un joueur. Renvoie vrai s'il attendait. */
  retirer(id: string): boolean {
    const index = this.attendants.findIndex((a) => a.id === id);
    if (index < 0) return false;
    this.attendants.splice(index, 1);
    return true;
  }

  contient(id: string): boolean {
    return this.attendants.some((a) => a.id === id);
  }

  ids(): string[] {
    return this.attendants.map((a) => a.id);
  }

  /** Sort de la file le prochain groupe prêt à jouer, dans l'ordre d'arrivée, ou null. */
  prendreGroupe(maintenant = Date.now()): Attendant[] | null {
    if (this.attendants.length >= this.taille) return this.attendants.splice(0, this.taille);
    const plusAncien = this.attendants[0];
    if (this.attendants.length >= 2 && maintenant - plusAncien.arrivee >= this.attenteMax) {
      return this.attendants.splice(0, this.attendants.length);
    }
    return null;
  }
}
