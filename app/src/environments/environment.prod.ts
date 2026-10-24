export const environment = {
  production: true,
  /**
   * Adresse du serveur déployé sur Render (service « senludo-serveur » de render.yaml).
   * Si Render attribue une autre adresse, la recopier ici puis refaire `npm run build`.
   */
  serveurUrl: 'https://senludo-serveur.onrender.com',
  /** Adresse de la version web (service « senludo » de render.yaml), utilisée dans les liens d'invitation. */
  siteUrl: 'https://senludo.onrender.com',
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
