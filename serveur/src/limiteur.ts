/**
 * Régulateur de débit à fenêtre fixe, par clé (identifiant de socket, adresse IP...).
 * Sert à refuser les actions trop fréquentes d'un même client, pour limiter les abus.
 */
export class Limiteur {
  private readonly compteurs = new Map<string, { debut: number; nombre: number }>();

  constructor(
    private readonly max: number,
    private readonly fenetreMs: number,
  ) {}

  /** Enregistre une action pour cette clé et renvoie vrai si elle est permise. */
  permettre(cle: string, maintenant = Date.now()): boolean {
    const compteur = this.compteurs.get(cle);
    if (!compteur || maintenant - compteur.debut >= this.fenetreMs) {
      this.compteurs.set(cle, { debut: maintenant, nombre: 1 });
      return true;
    }
    if (compteur.nombre >= this.max) return false;
    compteur.nombre += 1;
    return true;
  }

  oublier(cle: string): void {
    this.compteurs.delete(cle);
  }

  /** Supprime les fenêtres expirées, pour ne pas accumuler de mémoire. */
  nettoyer(maintenant = Date.now()): void {
    for (const [cle, compteur] of this.compteurs) {
      if (maintenant - compteur.debut >= this.fenetreMs) this.compteurs.delete(cle);
    }
  }

  get taille(): number {
    return this.compteurs.size;
  }
}
