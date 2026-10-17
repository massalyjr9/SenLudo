import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.senludo.app',
  appName: 'SenLudo',
  webDir: 'www',
  backgroundColor: '#10173a',
  plugins: {
    // Barres système : icônes claires sur le fond sombre du jeu, zones sûres gérées par Capacitor.
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
  },
};

export default config;
