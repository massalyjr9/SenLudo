# SenLudo

Le Ludo avec les règles jouées au Sénégal : prison chez celui qui capture, blocages qu'on écrase avec des 6,
capture dans la maison adverse, choix de rentrer ou de refaire un tour.

Jeu mobile (Android et iOS) : contre l'ordinateur, entre amis sur un même téléphone, ou en ligne.

## Organisation

| Dossier | Contenu |
|---|---|
| [moteur/](moteur/) | Règles du jeu et bot, en TypeScript pur. Le règlement complet est dans [moteur/REGLES.md](moteur/REGLES.md). |
| [app/](app/) | Application Ionic + Angular + Capacitor, avec le projet Android. |
| [serveur/](serveur/) | Serveur des parties en ligne (Node + Socket.IO), qui réutilise le moteur. |

Le moteur est l'arbitre : l'application et le serveur ne calculent aucune règle eux-mêmes.

## Démarrer

Node 24 est nécessaire (`nvm use` à la racine).

```bash
cd app && npm install && npm start          # l'application sur http://localhost:4200
cd serveur && npm install && npm run dev    # le serveur en ligne sur le port 3000
```

Chaque dossier a son README avec les commandes de test, de compilation et de déploiement.
