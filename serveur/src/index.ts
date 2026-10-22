import { creerServeur } from './serveur.js';
import { relaisCloudflare } from './turn.js';

/**
 * Origines autorisées par défaut : l'app native (Capacitor sur iOS et Android)
 * et le développement local. En production, on peut les remplacer par la
 * variable d'environnement ORIGINES (liste séparée par des virgules).
 */
const ORIGINES_PAR_DEFAUT = [
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:4200',
  'http://localhost:8100',
];

const origines = process.env.ORIGINES?.split(',').map((o) => o.trim()).filter(Boolean);

const serveur = creerServeur({
  port: Number(process.env.PORT ?? 3000),
  origines: origines && origines.length > 0 ? origines : ORIGINES_PAR_DEFAUT,
  ...(process.env.MAX_SALONS ? { maxSalons: Number(process.env.MAX_SALONS) } : {}),
  // Relais TURN de Cloudflare pour le chat vocal (Realtime > TURN Server dans le tableau de bord).
  ...(process.env.TURN_CLE_ID && process.env.TURN_JETON_API
    ? { serveursIce: relaisCloudflare(process.env.TURN_CLE_ID, process.env.TURN_JETON_API) }
    : {}),
});

const port = await serveur.ecouter();
console.log(`Serveur de parties prêt sur le port ${port}`);
console.log(
  process.env.TURN_CLE_ID && process.env.TURN_JETON_API
    ? 'Relais TURN du chat vocal : Cloudflare'
    : 'Relais TURN du chat vocal : aucun (TURN_CLE_ID ou TURN_JETON_API absente)',
);

const arreter = async () => {
  await serveur.fermer();
  process.exit(0);
};
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
