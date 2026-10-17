# Contexte du projet : SenLudo, Ludo sénégalais (jeu mobile)

Ce document donne tout le contexte nécessaire pour reprendre le projet sans historique de conversation.

## 1. En bref

- **Nom du jeu** : SenLudo (identifiant d'application `com.senludo.app`).
- **Objectif** : un jeu de Ludo pour mobile qui applique les règles jouées au Sénégal, différentes de celles des applications de Ludo grand public (prison, blocages qu'on écrase avec des 6, capture dans la maison adverse, possibilité de refaire un tour).
- **Porteur du projet** : Idrissa, développeur Full Stack Java / Angular basé à Lyon.
- **Avancement** :
  - moteur de règles terminé et testé, avec un bot (TypeScript, 120 tests) ;
  - application Ionic + Angular jouable : partie locale de 2 à 4 joueurs (humains ou bots), partie en ligne, animations (10 tests) ;
  - serveur en ligne Node + Socket.IO qui réutilise le moteur (14 tests) ;
  - interface refaite : thème de jeu sombre, accueil simplifié, cartes joueurs, écran des règles ;
  - projet Android généré (`app/android/`), icône et écran de démarrage en place, orientation portrait ;
  - projet iOS généré (`app/ios/`), mêmes icônes, portrait ;
  - serveur déployé sur Render : https://senludo-serveur.onrender.com (fichier `render.yaml`) ;
  - reste à faire : essais sur téléphones, politique de confidentialité, publication.

## 2. Consignes de travail (à respecter)

- Échanges et nommage du code en **français** (`creerPartie`, `coupsPossibles`, `jouer`...).
- Ne jamais utiliser le tiret long (caractère Unicode U+2014), ni dans les réponses ni dans le code.
- Livrer uniquement les fichiers créés ou modifiés, jamais tout le projet.
- Ne pas ajouter de fichier de messages de commit dans le projet. Donner les messages de commit dans la conversation. Idrissa crée lui-même le dépôt Git et fait les commits.
- Ne pas reprendre le nom « Ludo King » ni son visuel (marque déposée). « Ludo » seul est un terme générique.
- Toute nouvelle règle ou modification de règle s'accompagne d'un test.

## 3. Stack technique

| Partie | Choix |
|---|---|
| Node | 24 (exigé par Angular 22), fichier `.nvmrc` à la racine |
| Moteur de règles | TypeScript pur, aucune dépendance d'exécution, compilé dans `moteur/dist` |
| Tests | Vitest (moteur, serveur, app via `ng test`) |
| App mobile | Ionic 9 + Angular 22 (composants autonomes, signaux) + Capacitor 8, plateau en SVG |
| Multijoueur en ligne | Serveur Node + Socket.IO qui réutilise le moteur. Le serveur lance le dé et valide les coups. |

L'app et le serveur dépendent du moteur par `"ludo-senegal-moteur": "file:../moteur"`. Leurs scripts `start`, `dev`, `build` et `test` recompilent le moteur avant.

## 4. Vocabulaire

- **Base** : zone de départ d'un joueur. Il faut un 6 pour en sortir.
- **Piste** : le circuit commun de 52 cases.
- **Maison / Omé** : couloir final de 5 cases propre à chaque couleur, qui mène au centre.
- **Prisonnier** : pion capturé, retenu dans la base de celui qui l'a capturé.
- **Blocage** : au moins deux pions de la même couleur sur une même case.
- **Écraser** : capturer tous les pions d'un blocage.
- **Intrus** : pion entré dans la maison d'un adversaire pour y capturer un pion.

## 5. Règles du jeu (référence)

Le règlement complet est dans `moteur/REGLES.md`. Tous les choix par défaut ont été **validés par Idrissa** :

- il faut le nombre exact pour arriver au centre ;
- on n'entre dans la maison d'un adversaire que pour y capturer un pion ;
- un blocage ne gêne que les adversaires : ses propres pions peuvent le traverser ou s'y ajouter ;
- on est obligé de jouer si un coup est possible, les valeurs qui ne peuvent plus servir sont perdues ;
- le propriétaire d'une maison peut capturer l'intrus qui s'y trouve, un intrus qui recule sur un pion adverse le capture ;
- une capture ne donne pas de relance.

Précision ajoutée au moteur : on ne peut pas sortir de sa base si un blocage adverse occupe sa case de départ (on ne peut ni s'arrêter sur un blocage ni l'écraser depuis la base).

## 6. Modèle du plateau

| Couleur | Case de départ | Entrée de la maison | Base à l'écran (sans rotation) |
|---|---|---|---|
| ROUGE | 0 | 50 | en haut à gauche |
| VERT | 13 | 11 | en haut à droite |
| JAUNE | 26 | 24 | en bas à droite |
| BLEU | 39 | 37 | en bas à gauche |

- La piste est numérotée de 0 à 51. Entrée de la maison = (case de départ + 50) modulo 52.
- Dans une maison, les cases vont du pas 1 au pas 5, puis le centre (`ARRIVE`).
- À l'écran : grille de 15 x 15 (`app/src/app/partie/geometrie.ts`). Aux quatre coins de la croix, la piste passe en diagonale, comme sur un plateau classique.
- Quand un seul humain joue sur l'appareil (ou en ligne), le plateau tourne pour placer sa base en bas à gauche.

## 7. Organisation du dépôt

```
SenLudo/
  .nvmrc
  CONTEXTE.md
  moteur/                 ludo-senegal-moteur
    REGLES.md, README.md
    src/types.ts          état, pions, coups
    src/plateau.ts        constantes et géométrie logique
    src/moteur.ts         règles : lancer, coups possibles, jouer, cheminCoup
    src/bot.ts            choix d'un coup par le bot, estMenace, POIDS_BOT
    src/protocole.ts      types des messages app <-> serveur
    tests/                regles (40), bot (9), parties aléatoires et parties de bots (71)
  app/                    Ionic + Angular (voir app/README.md)
  serveur/                Node + Socket.IO (voir serveur/README.md), Dockerfile
```

### API du moteur
| Fonction | Rôle |
|---|---|
| `creerPartie(joueurs)` | Nouvelle partie de 2 à 4 couleurs |
| `joueurActif(etat)` | Couleur du joueur dont c'est le tour |
| `lancerDe(etat, valeur)` / `lancerDeAleatoire(etat, aleatoire?)` | Ajoute une valeur à la série |
| `coupsPossibles(etat)` | Coups autorisés |
| `jouer(etat, coup)` | Applique un coup autorisé, refuse les autres |
| `cleCoup(coup)` | Identifiant texte stable d'un coup (utilisé sur le réseau) |
| `cheminCoup(etat, coup)` | Cases traversées, pour animer case par case |
| `choisirCoupBot(etat, aleatoire?)` | Coup du bot pour le joueur actif |

### Bot
Il note chaque coup : gagner, capturer ou écraser, arriver au centre, sortir, libérer, rentrer dans sa maison, mettre à l'abri un pion menacé, former un blocage, avancer. Il évite de finir à 1 à 6 cases devant un adversaire ou sur une case de départ adverse. Il bat un joueur au hasard dans plus de 70 % des parties (test).

### Serveur
Salons à code de 5 caractères, 2 à 4 places (à 2 : rouge contre jaune). L'hôte démarre, avec ou sans bots. Jeton de reconnexion par joueur. Un joueur déconnecté est remplacé par le bot après 5 s quand c'est son tour. Protections contre les abus : CORS fermé, plafond de salons (MAX_SALONS), régulation du débit, messages bornés, messages d'erreur neutres. Détail dans serveur/README.md, section Sécurité.

## 8. Tests

- `moteur` : `npm test`, `npm run typecheck`
- `app` : `npm test` (géométrie du plateau, libellés des choix)
- `serveur` : `npm test` (logique des salons, intégration Socket.IO avec de vrais clients)

## 9. Prochaines étapes

1. Vérifier que « SenLudo » est libre sur Google Play, l'App Store et à l'INPI ; réserver le nom de domaine si besoin.
2. Icône et écran de démarrage (`@capacitor/assets`) à partir du logo.
3. Déployer le serveur (hébergeur acceptant les WebSockets) et mettre son adresse dans `environment.prod.ts`.
4. Projets natifs : `npx cap add android`, `npx cap add ios`, essais sur de vrais téléphones.
5. Publication : comptes développeur Google Play et Apple, politique de confidentialité, fiches des stores.
6. Améliorations possibles : sons, niveau de difficulté du bot, classement après le premier gagnant.

## 10. Questions encore ouvertes

- Faut-il continuer la partie après le premier gagnant pour établir un classement ?
- Les parties à 3 joueurs sont-elles jouées, et avec quelles couleurs ? (en ligne : rouge, vert, jaune pour l'instant)
- Faut-il un mode « règles classiques » en plus des règles sénégalaises ?
