import { creerServeur } from './serveur.js';

const origines = process.env.ORIGINES?.split(',').map((o) => o.trim()).filter(Boolean);

const serveur = creerServeur({
  port: Number(process.env.PORT ?? 3000),
  origines: origines && origines.length > 0 ? origines : '*',
});

const port = await serveur.ecouter();
console.log(`Serveur de parties prêt sur le port ${port}`);

const arreter = async () => {
  await serveur.fermer();
  process.exit(0);
};
process.on('SIGINT', arreter);
process.on('SIGTERM', arreter);
