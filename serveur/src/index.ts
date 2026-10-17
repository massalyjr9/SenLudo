import { creerServeur } from './serveur.js';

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
});

const port = await serveur.ecouter();
console.log(`Serveur de parties prêt sur le port ${port}`);

const arreter = async () => {
  await serveur.fermer();
  process.exit(0);
};
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
