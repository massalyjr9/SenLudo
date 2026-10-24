export const environment = {
  production: false,
  /** Adresse du serveur de parties en ligne (dossier serveur/). */
  serveurUrl: 'http://localhost:3000',
  /** Adresse de l'app en développement, utilisée dans les liens d'invitation. */
  siteUrl: 'http://localhost:4200',
  /**
   * Serveurs utilisés par le chat vocal pour relier deux téléphones, si le serveur de parties ne
   * fournit pas le relais TURN de Cloudflare (identifiants temporaires, voir serveur/src/turn.ts).
   */
  serveursIce: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] as RTCIceServer[],
  posthog: {
    cle: NG_APP_POSTHOG_PROJECT_TOKEN,
    hote: NG_APP_POSTHOG_HOST,
  },
};
