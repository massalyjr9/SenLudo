# ludo-senegal-serveur (SenLudo)

Serveur de parties en ligne. Il réutilise le moteur (`../moteur`) : il tire les dés, valide chaque coup
et diffuse le nouvel état à tous les joueurs du salon. L'application ne fait qu'afficher.

## Commandes

```bash
npm install
npm run dev        # serveur en développement sur le port 3000, relancé à chaque modification
npm test           # tests du salon et tests d'intégration Socket.IO
npm run build && npm start
```

Variables d'environnement :

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port d'écoute | `3000` |
| `ORIGINES` | Origines autorisées (CORS), séparées par des virgules | l'app native et le développement local |
| `MAX_SALONS` | Nombre maximum de salons gardés en mémoire | `500` |
| `TURN_CLE_ID` | Identifiant de la clé TURN Cloudflare (chat vocal) | aucun relais |
| `TURN_JETON_API` | Jeton d'API de cette clé TURN, à garder secret | aucun relais |

## Sécurité

Le moteur est l'arbitre : le serveur tire les dés et revalide chaque coup, donc un client ne peut
ni forcer un résultat ni jouer à la place d'un autre. En plus, le serveur se protège des abus :

- **CORS fermé** : seules les origines de l'app (et le développement local) peuvent se connecter depuis un navigateur.
- **Plafond de salons** (`MAX_SALONS`) : au-delà, la création est refusée, pour ne pas saturer la mémoire.
- **Régulation du débit** : un même client ne peut pas enchaîner plus de 40 actions par tranche de 10 secondes.
- **Messages bornés** : les messages Socket.IO sont limités à 4 Ko, la clé d'un coup à 64 caractères.
- **Pas de fuite d'information** : un code inconnu et un salon déjà commencé donnent le même message.
- **Salons éphémères** : un salon jamais démarré est supprimé après 10 minutes d'inactivité, un salon en cours après 2 heures.

Un même socket ne garde qu'une place à la fois : créer ou rejoindre un salon libère le précédent.

## Fonctionnement

- Un joueur crée un salon (2, 3 ou 4 places) et reçoit un code de 5 caractères à partager.
- Couleurs attribuées : à 2 joueurs, rouge et jaune (face à face) ; à 3, rouge, vert et jaune ; à 4, toutes.
- L'hôte démarre la partie, avec ou sans bots pour les places vides.
- Chaque joueur reçoit un jeton : après une coupure, il reprend sa place avec ce jeton.
- Si le joueur dont c'est le tour ne joue pas à temps (25 s pour lancer, 30 s pour choisir un coup), le serveur joue à sa place.
- Un salon inactif depuis 2 heures est supprimé.

## Messages Socket.IO

Les types sont dans `ludo-senegal-moteur` (`src/protocole.ts`), partagés avec l'application.

| Message | Sens | Contenu |
|---|---|---|
| `salon:creer` | app vers serveur | `{ nom, nombreJoueurs }`, réponse `{ ok, code, couleur, jeton }` |
| `salon:rejoindre` | app vers serveur | `{ code, nom, jeton? }`, même réponse |
| `salon:demarrer` | app vers serveur | `{ completerAvecBots }` (hôte uniquement) |
| `salon:quitter` | app vers serveur | aucun |
| `partie:lancer` | app vers serveur | aucun : le serveur tire la valeur |
| `partie:jouer` | app vers serveur | `{ cle }`, clé du coup donnée par `cleCoup` |
| `salon:maj` | serveur vers app | `InfoSalon` |
| `partie:maj` | serveur vers app | `{ etat, action }`, l'action sert à animer le dé ou le pion |

## Déploiement sur Render

Le fichier `render.yaml` à la racine du dépôt décrit le service : image Docker construite avec
`serveur/Dockerfile`, offre gratuite, région Francfort, redéploiement automatique à chaque push
qui touche `moteur/` ou `serveur/`.

1. Pousser le dépôt sur GitHub (ou GitLab).
2. Sur render.com : **New > Blueprint**, choisir le dépôt, puis **Apply**.
3. Attendre la fin du premier déploiement et noter l'adresse du service (par exemple
   `https://senludo-serveur.onrender.com`). Ouvrir cette adresse dans un navigateur doit afficher `ok`.
4. Si l'adresse est différente, la recopier dans `app/src/environments/environment.prod.ts`.

Offre gratuite : le serveur s'endort après 15 minutes sans visite et met jusqu'à une minute à se réveiller
(l'app affiche « Connexion au serveur… » pendant ce temps). Les salons sont gardés en mémoire :
un redéploiement ou une mise en veille efface les parties en cours. Pour un jeu publié, passer à l'offre
payante la plus petite évite la mise en veille.

Tester l'image en local :

```bash
docker build -f serveur/Dockerfile -t senludo-serveur .
docker run -p 10000:10000 -e PORT=10000 senludo-serveur
```
