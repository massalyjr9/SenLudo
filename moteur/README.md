# ludo-senegal-moteur (SenLudo)

Moteur de règles du Ludo sénégalais, en TypeScript pur, sans dépendance d'exécution.
Il est partagé par l'application mobile (`../app`) et le serveur en ligne (`../serveur`).

Les règles appliquées sont décrites dans [REGLES.md](REGLES.md).

## Commandes

```bash
npm install
npm test           # tests des règles, du bot et parties complètes
npm run typecheck
npm run build      # produit dist/, utilisé par le serveur
```

## Utilisation

```ts
import { creerPartie, lancerDeAleatoire, coupsPossibles, jouer } from 'ludo-senegal-moteur';

let etat = creerPartie(['ROUGE', 'VERT']);

// Phase LANCER : relancer tant que la phase reste LANCER (chaque 6 relance, et un joueur sans pion en jeu a de 1 à 5 essais, tirés au hasard, pour faire un 6)
while (etat.phase === 'LANCER') etat = lancerDeAleatoire(etat);

// Phase JOUER : choisir un des coups proposés
const coups = coupsPossibles(etat);
etat = jouer(etat, coups[0]);
```

Le moteur est l'arbitre : `jouer` refuse tout coup absent de `coupsPossibles`.
Chaque fonction renvoie un nouvel état, l'état reçu n'est jamais modifié.
L'état est un objet JSON simple, qu'on peut sauvegarder ou envoyer sur le réseau tel quel.

## API

| Fonction | Rôle |
|---|---|
| `creerPartie(joueurs)` | Nouvelle partie de 2 à 4 couleurs |
| `joueurActif(etat)` | Couleur du joueur dont c'est le tour |
| `lancerDe(etat, valeur)` | Ajoute une valeur à la série de dés |
| `lancerDeAleatoire(etat, aleatoire?)` | Même chose avec un tirage aléatoire |
| `coupsPossibles(etat)` | Coups autorisés avec les valeurs restantes |
| `jouer(etat, coup)` | Applique un coup autorisé |
| `cleCoup(coup)` | Identifiant texte stable d'un coup |
| `cheminCoup(etat, coup)` | Cases traversées par un coup, pour l'animation |
| `choisirCoupBot(etat, aleatoire?)` | Coup choisi par le bot pour le joueur actif |
| `estMenace(etat, position, couleur)` | Vrai si un adversaire peut atteindre cette case au prochain tour |

## Le bot

Le bot note chaque coup possible et garde le meilleur. Priorités, de la plus forte à la plus faible :
gagner, capturer ou écraser, arriver au centre, sortir un pion, libérer un prisonnier, rentrer dans sa maison,
mettre à l'abri un pion menacé, former un blocage, avancer le plus loin. Il évite de finir à portée d'un adversaire.
Les poids sont réglables dans `POIDS_BOT` (`src/bot.ts`).
