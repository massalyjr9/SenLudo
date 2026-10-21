export const environment = {
  production: true,
  /**
   * Adresse du serveur déployé sur Render (service « senludo-serveur » de render.yaml).
   * Si Render attribue une autre adresse, la recopier ici puis refaire `npm run build`.
   */
  serveurUrl: 'https://senludo-serveur.onrender.com',
  /** Statistiques anonymes (PostHog, région Europe). Clé publique du projet, faite pour être dans l'app. */
  statistiques: { cle: 'phc_vcUnaf7yinJ37wfLtbGVXkaU3Fig2A8BTr2iWTu48QjZ', hote: 'https://eu.i.posthog.com' },
};
