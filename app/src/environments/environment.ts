export const environment = {
  production: false,
  /** Adresse du serveur de parties en ligne (dossier serveur/). */
  serveurUrl: 'http://localhost:3000',
  /** Pas de statistiques en développement, pour ne pas fausser les chiffres. */
  statistiques: null as { cle: string; hote: string } | null,
};
