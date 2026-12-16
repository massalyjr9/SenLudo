# Contexte du projet : SenLudo, Ludo sénégalais (jeu mobile)

Ce document donne tout le contexte nécessaire pour reprendre le projet sans historique de conversation. Il s'adresse en priorité à un assistant IA qui arrive sur le dépôt : lire ce fichier en entier avant toute modification.

## 1. En bref

- **Nom du jeu** : SenLudo (identifiant d'application `com.senludo.app`).
- **Objectif** : un jeu de Ludo pour mobile qui applique les règles jouées au Sénégal, différentes de celles des applications de Ludo grand public (prison, blocages qu'on écrase avec des 6, capture dans la maison adverse, possibilité de refaire un tour).
- **Porteur du projet** : Idrissa, développeur Full Stack Java / Angular basé à Lyon.
- **État** : le jeu est complet et jouable (local et en ligne). Il reste les essais sur vrais téléphones, la politique de confidentialité et la publication sur les stores.

## 2. Consignes de travail (à respecter)

- Échanges et nommage du code en **français** (`creerPartie`, `coupsPossibles`, `jouer`...).
- Ne jamais utiliser le tiret long (caractère Unicode U+2014), ni dans les réponses ni dans le code.
- Livrer uniquement les fichiers créés ou modifiés, jamais tout le projet.
- Ne pas ajouter de fichier de messages de commit dans le projet. Donner les messages de commit dans la conversation (courts, en français). Idrissa fait lui-même les commits.
- Ne pas reprendre le nom « Ludo King » ni son visuel (marque déposée). « Ludo » seul est un terme générique.
- Toute nouvelle règle ou modification de règle s'accompagne d'un test.
- Respecter le style existant : signaux Angular, composants autonomes, commentaires courts en français, pas de dépendance d'exécution dans le moteur.

## 3. Stack technique

| Partie | Choix |
|---|---|
| Node | 24 (exigé par Angular 22), fichier `.nvmrc` à la racine. Avec Node 22, `ng` refuse de démarrer : faire `nvm use 24`. |
| Moteur de règles | TypeScript pur, aucune dépendance d'exécution, compilé dans `moteur/dist` |
| Tests | Vitest (moteur, serveur, app via `ng test`) |
| App mobile | Ionic 9 + Angular 22 (composants autonomes, signaux) + Capacitor 8, plateau en SVG |
| Multijoueur en ligne | Serveur Node + Socket.IO qui réutilise le moteur. Le serveur lance le dé et valide les coups. |
| Hébergement serveur | Render (`render.yaml`, `serveur/Dockerfile`) : https://senludo-serveur.onrender.com |

L'app et le serveur dépendent du moteur par `"ludo-senegal-moteur": "file:../moteur"`. Leurs scripts `start`, `dev`, `build` et `test` recompilent le moteur avant. Si on lance `ng build` directement, faire d'abord `npm run build` dans `moteur/`, sinon les nouvelles fonctions du moteur sont introuvables.

## 4. Vocabulaire

- **Base** : zone de départ d'un joueur. Il faut un 6 pour en sortir.
- **Piste** : le circuit commun de 52 cases.
- **Maison / Omé** : couloir final de 5 cases propre à chaque couleur, qui mène au centre.
- **Prisonnier** : pion capturé, retenu dans la base de celui qui l'a capturé. Il faut un 6 pour le libérer.
- **Blocage** : au moins deux pions de la même couleur sur une même case.
- **Écraser** : capturer tous les pions d'un blocage (un 6 par pion du blocage).
- **Intrus** : pion entré dans la maison d'un adversaire, pour y capturer un pion ou l'y attendre.
- **Série de dés** : chaque 6 donne une relance ; les valeurs s'accumulent (`etat.des`) puis se jouent une par une. Six 6 d'affilée font perdre le tour (`MAX_SIX`).

## 5. Règles du jeu (référence)

Le règlement complet est dans `moteur/REGLES.md`. Tous les choix par défaut ont été **validés par Idrissa** :

- il faut le nombre exact pour arriver au centre ;
- on peut entrer dans la maison d'un adversaire encore en course, pour y capturer un pion ou même vide pour l'y attendre (pas dans celle d'une couleur absente ou qui a fini) ;
- un blocage ne gêne que les adversaires : ses propres pions peuvent le traverser ou s'y ajouter ;
- on est obligé de jouer si un coup est possible, les valeurs qui ne peuvent plus servir sont perdues ; seule exception, entrer sans capturer dans une maison adverse n'est jamais obligatoire : si c'est le seul coup, le moteur ajoute un coup `PASSER` (croix rouge sur le pion choisi, à côté de sa case d’arrivée) qui renonce aux valeurs restantes, et le coup automatique ne s'applique pas ;
- l'intrus avance dans la maison adverse avec une valeur de 1 à 5 seulement pour capturer (sinon l'obligation de jouer le repousserait au fond et la partie pourrait ne plus finir), sans jamais y arriver au centre (omé) ; chaque 6 le fait reculer d'une case ; le propriétaire d'une maison peut capturer l'intrus qui s'y trouve, un intrus qui avance ou recule sur un pion adverse le capture ;
- une capture faite avec une valeur autre que 6, ou un pion arrivé au centre (omé), donne une relance, prise après les valeurs restantes du tour ;
- on ne peut pas sortir de sa base si un blocage adverse occupe sa case de départ ;
- un joueur sans pion en jeu (aucun sur la piste ni dans une maison) ne relance pas pendant son tour, mais chaque tour raté faute de 6 augmente sa chance de faire 6 au premier lancer du tour suivant : 1/6, puis 44 %, 72 %, et 6 garanti après 3 tours ratés d'affilée (`TOURS_SANS_SIX_MAX`, compteur `etat.toursSansSix` par joueur, remis à zéro par un 6). Le dé est tiré par `tirerDe` (moteur), utilisé par l'application et le serveur. Ajouté parce que des joueurs trouvaient trop long d'attendre un 6 pour sortir ; remplace les 1 à 5 relances secrètes pendant le tour, retirées.

**Coup automatique** (ajouté en dernier) : quand tous les coups possibles reviennent au même, le jeu joue à la place du joueur humain après 0,4 s. Exemple : tous les pions en base et la série 6, 6, 3 : un pion est sorti tout seul (tiré au hasard, les pions en base sont interchangeables), puis le joueur choisit pour le 6 et le 3. Deux coups sont équivalents s'ils ont le même type, la même case de départ, les mêmes dés et la même destination. Sinon, le jeu explore toutes les façons de finir le tour : si elles mènent toutes au même résultat (positions, relance, joueur suivant), il joue aussi seul. Exemple : un dernier pion avec 6 puis 3 avance de 9 sans clic. Dès que l'ordre change quelque chose (une capture en chemin, une entrée dans la maison), le joueur décide.

## 6. Modèle du plateau

| Couleur | Case de départ | Entrée de la maison | Base à l'écran (sans rotation) |
|---|---|---|---|
| ROUGE | 0 | 50 | en haut à gauche |
| VERT | 13 | 11 | en haut à droite |
| JAUNE | 26 | 24 | en bas à droite |
| BLEU | 39 | 37 | en bas à gauche |

- La piste est numérotée de 0 à 51. Entrée de la maison = (case de départ + 50) modulo 52.
- Dans une maison, les cases vont du pas 1 au pas 5, puis le centre (`ARRIVE`).
- 4 pions par joueur (`PIONS_PAR_JOUEUR`), identifiants `COULEUR-0` à `COULEUR-3`.
- À l'écran : grille de 15 x 15 (`app/src/app/partie/geometrie.ts`). Aux quatre coins de la croix, la piste passe en diagonale, comme sur un plateau classique.
- Quand un seul humain joue sur l'appareil (ou en ligne), le plateau tourne pour placer sa base en bas à gauche.

## 7. Organisation du dépôt

```
SenLudo/
  .nvmrc, render.yaml, README.md, CONTEXTE.md
  moteur/                 ludo-senegal-moteur (règles, bot, protocole réseau)
    REGLES.md, README.md
    src/types.ts          état, pions, positions, coups, événements
    src/plateau.ts        constantes (MAX_SIX, PIONS_PAR_JOUEUR) et géométrie logique
    src/moteur.ts         creerPartie, lancerDe, coupsPossibles, jouer, cheminCoup, coupAutomatique
    src/bot.ts            choisirCoupBot, niveaux, POIDS_BOT, estMenace
    src/protocole.ts      types et noms des messages app <-> serveur
    tests/                regles, bot, parties aléatoires et parties de bots
  app/                    Ionic + Angular (voir app/README.md)
    src/app/accueil/      écran d'accueil, configuration d'une partie locale
    src/app/en-ligne/     créer ou rejoindre un salon
    src/app/partie/       écran de partie, plateau SVG, dé, cartes joueurs, contrôleurs
    src/app/regles/       écran des règles
    src/app/partage/      logo, thème clair/sombre, sons
    android/, ios/        projets natifs Capacitor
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
| `coupAutomatique(etat, aleatoire?)` | Coup à jouer sans demander quand il n'y a pas de vrai choix, sinon `null` |
| `cleCoup(coup)` | Identifiant texte stable d'un coup (utilisé sur le réseau) |
| `cheminCoup(etat, coup)` | Cases traversées, pour animer case par case |
| `choisirCoupBot(etat, aleatoire?, niveau?)` | Coup du bot pour le joueur actif |

L'état (`EtatPartie`) est immuable : chaque fonction renvoie un nouvel état. Phases : `LANCER`, `JOUER`, `TERMINEE`. Le champ `evenement` signale `SIX_PERDUS`, `DES_PERDUS` ou `VICTOIRE`.

### Bot
Il note chaque coup : gagner, capturer ou écraser, arriver au centre, sortir, libérer, rentrer dans sa maison, mettre à l'abri un pion menacé, former un blocage, avancer. Il évite de finir à 1 à 6 cases devant un adversaire ou sur une case de départ adverse.

Trois niveaux (`NiveauBot`) :
- **FACILE** : 60 % de coups au hasard ;
- **NORMAL** : 25 % de coups au hasard, sinon le meilleur coup immédiat ;
- **DIFFICILE** : jamais de hasard, il prévoit jusqu'à 3 coups de son tour (par exemple, avec 6 puis 1, sortir puis pousser le pion).

En ligne, le bot qui remplace un joueur joue au niveau DIFFICILE (valeur par défaut).

## 8. Application mobile

### Écrans (`app.routes.ts`)
- `/accueil` : partie contre l'ordinateur (couleur, nombre de joueurs, niveau Facile/Normal/Difficile) ou entre amis sur le même téléphone, reprise d'une partie sauvegardée, accès au jeu en ligne et aux règles, choix du thème et des sons.
- `/partie/locale` et `/partie/en-ligne` : la même page (`partie.page.ts`) avec deux contrôleurs.
- `/en-ligne` : partie rapide (file d'attente, compteur « 2 / 4 joueurs »), créer un salon (2 à 4 places) ou rejoindre avec un code.
- `/regles` : règles expliquées.

### Architecture de la partie
- `ControleurPartie` (classe abstraite) : état affiché, file d'animations (dé, déplacement case par case), messages, sons, vibrations, coup automatique.
- `PartieLocaleService` : tout se passe sur le téléphone ; fait jouer les bots, sauvegarde la partie dans `localStorage` (`ludo-senegal.partie-locale`) pour la reprendre.
- `PartieEnLigneService` : envoie les actions au serveur et anime les mises à jour reçues ; reprend la session après coupure grâce à un jeton (`ludo-senegal.session-en-ligne`).
- `PlateauComponent` : plateau SVG, pions jouables mis en avant. Un pion avec un seul coup se joue d'un tap. S'il en a plusieurs (6 puis 3, rentrer ou refaire un tour), ses cases d'arrivée s'allument avec la valeur du dé dans une pastille, en rouge si une capture est possible : le joueur touche la case voulue. Ces cases ignorent les touches pendant 0,3 s (contre le double tap trop rapide). Pas d'annulation : un pion choisi reste choisi, on peut seulement toucher un autre pion jouable. La consigne devient alors « touche la case où aller ». La liste « Que veux-tu faire ? » ne sert plus qu'en secours, si deux coups menaient à la même case (jamais vu en 4 640 choix simulés).

### Interface
- Thème clair, sombre ou celui du système (`ThemeService`, clé `ludo-senegal.theme`), barres système adaptées sur mobile.
- Sons générés (dé, pas, sortie, capture, arrivée, perte, victoire) activables (`SonsService`, clé `ludo-senegal.sons`).
- Cartes joueurs dans les coins, à côté de chaque base ; compteur de pions arrivés.
- En ligne : chrono du tour visible, bouton Quitter avec confirmation, retour à l'écran en ligne si on est exclu.
- En ligne : bouton micro dans la barre (`VoixService`). Premier appui : rejoindre le chat vocal (micro et écoute) ; ensuite il coupe ou rétablit le micro. Badge micro sur la carte des joueurs présents, avatar qui brille quand le joueur parle.
- Écran de victoire avec confettis, Rejouer ou Accueil. En ligne : Revanche (on voit qui l'a demandée et qui on attend), Nouvelle partie ou Accueil.
- En ligne : bouton bulle dans la barre pour envoyer une phrase rapide, affichée 3 s dans une bulle sur la carte du joueur.
- Réglages sur l'accueil (`ReglagesService`) : vitesse Lente / Normale / Rapide (multiplie les animations et l'attente des bots). Le réglage « lancer du dé automatique » a été retiré : le joueur touche toujours le dé.
- Lien d'invitation `https://senludo.onrender.com/r/CODE` (route `r/:invitation`) : boutons WhatsApp et Partager dans le salon. Le lien entre directement dans le salon si le nom est connu. Dans l'app installée, `appUrlOpen` ouvre le salon (filtre d'intention Android déjà en place). Il reste à publier `.well-known/assetlinks.json` (empreinte SHA-256 de la clé de signature Android) et `apple-app-site-association` avec le domaine associé dans Xcode ; sans eux, le lien ouvre la version web, qui marche aussi.
- Version web : quand une nouvelle version est téléchargée en arrière-plan, un message « Nouvelle version disponible » propose de la charger (`MiseAJourService`, revérifie au retour dans l'app, au plus toutes les 15 min).
- Orientation portrait, icône et écran de démarrage générés depuis `app/assets/sources/`.

## 9. Serveur en ligne

- Salons à code de 5 caractères, 2 à 4 places (à 2 : rouge contre jaune). L'hôte démarre, avec ou sans bots pour compléter.
- Partie rapide (`serveur/src/file-attente.ts`) : file d'attente commune ; dès que 4 joueurs attendent, le serveur crée un salon et démarre la partie. Si le premier attend depuis 45 s et qu'au moins 2 joueurs sont là, la partie part avec des bots aux places vides (options `tailleRapide`, `attenteRapide`). Messages `recherche:chercher`, `recherche:annuler`, `recherche:maj`, `recherche:trouvee`.
- Le serveur lance le dé et valide chaque coup avec le moteur.
- Délais : 25 s pour lancer, 30 s pour choisir un coup ; passé ce délai, le serveur joue à la place du joueur, puis enchaîne la suite de son tour sans nouveau délai (sinon un absent qui enchaîne des 6 bloquerait la partie). Chaque tour où le serveur a dû jouer à sa place lui coûte une chance (cumulées sur la partie) ; après 4 chances perdues, il est disqualifié : ses pions quittent le plateau et il est classé dernier. Quitter pendant la partie disqualifie tout de suite. Un joueur disqualifié ne peut pas revenir. La partie continue jusqu'au classement complet, et s'arrête dès qu'aucun humain n'est plus en course.
- Chat vocal (WebRTC, audio direct entre téléphones) : le serveur garde qui l'a rejoint (`voix` dans `JoueurSalon`) et relaie seulement les signaux de mise en relation (`voix:etat`, `voix:signal`), entre deux joueurs du même salon qui l'ont rejoint, avec une limite de débit séparée. Relais TURN de Cloudflare (`serveur/src/turn.ts`) : le serveur demande des identifiants valables 24 h avec `TURN_CLE_ID` et `TURN_JETON_API` (secrets Render), les garde en cache et les donne aux joueurs d'un salon (`voix:serveurs`). Sans ces variables, l'app se rabat sur les serveurs STUN de `environment.serveursIce`.
- Revanche (`partie:revanche`) : une fois la partie finie, chaque joueur la demande ; elle démarre dans le même salon quand tous les humains encore présents l'ont demandée. La place d'un joueur parti est prise par un bot, chances et disqualifications repartent de zéro (`revanche` dans `JoueurSalon`).
- Phrases rapides (`partie:phrase`) : seul l'indice dans `PHRASES_RAPIDES` (protocole) circule, pas de texte libre ; 5 par 10 s au plus, réservées aux humains encore dans la partie.
- Jeton de reconnexion par joueur. Salons supprimés après 2 h (10 min s'ils n'ont pas démarré).
- Sécurité : CORS fermé en production, plafond de 500 salons, limite de 40 actions par 10 s, messages bornés, messages d'erreur neutres. Détail dans `serveur/README.md`.
- Render en offre gratuite : le serveur s'endort, son réveil peut prendre jusqu'à une minute (l'app attend 75 s et affiche un message).

## 10. Tests

| Partie | Commande | Contenu |
|---|---|---|
| `moteur` | `npm test`, `npm run typecheck` | 165 tests : règles (dont coup automatique et chance de 6 accrue sans pion en jeu), bot, parties aléatoires et parties entre bots (le bot bat un joueur au hasard dans plus de 70 % des parties) |
| `app` | `npm test` | 19 tests : géométrie du plateau, cases d'arrivée proposées, libellés des choix, configuration de l'accueil, liens d'invitation |
| `serveur` | `npm test` | 49 tests : limiteur, logique des salons, revanche, phrases rapides, file d’attente, chat vocal, relais TURN, intégration Socket.IO avec de vrais clients |

## 11. Historique des étapes

1. Moteur de règles du Ludo sénégalais, avec bot et tests.
2. Serveur de parties en ligne (Node + Socket.IO) qui réutilise le moteur.
3. Application Ionic : plateau, partie locale, bots, jeu en ligne, interface SenLudo.
4. Projet Android (icône, démarrage, configuration), puis déploiement du serveur sur Render.
5. Projet iOS (icône, démarrage, équipe de développement pour la signature).
6. Protection du serveur (débit, plafond de salons, CORS).
7. Délais de jeu en ligne, exclusion des inactifs, chrono du tour, bouton Quitter.
8. Thème clair et sombre au choix.
9. Niveaux du bot : Facile, Normal, Difficile ; sons.
10. Coup automatique quand le joueur n'a pas de vrai choix.
11. Chat vocal en ligne (WebRTC), permissions micro Android et iOS.
12. Partie rapide : file d'attente, partie à 4 lancée automatiquement.
13. Essais en plus (1 à 5, secrets) pour sortir sans pion en jeu ; délais de 25 s et 30 s ; lien d'invitation WhatsApp, revanche, phrases rapides, vitesse et lancer automatique.
14. Les relances secrètes sans pion en jeu sont remplacées par une chance de 6 qui monte d'un tour raté à l'autre, 6 garanti après 3 tours ratés.
15. Retrait du réglage « lancer du dé automatique » (boutons « Je touche le dé » / « Automatique ») : le joueur touche toujours le dé.
16. Choix du coup directement sur le plateau (cases d'arrivée chiffrées) au lieu de la liste qui cachait le bas du plateau et faisait jouer de travers en allant vite.
17. Plus d'annulation une fois un pion choisi. On peut entrer dans la maison vide d'un adversaire en course pour l'y attendre (le bot l'évite : `POIDS_BOT.attenteMaisonAdverse`). L'intrus avance dans cette maison avec les valeurs de 1 à 5 seulement pour capturer, sans omé ; le 6 le fait reculer. Une version où il avançait librement bloquait les parties au hasard (tous les pions garés au fond des maisons voisines).

18. Entrer sans capturer dans une maison adverse devient facultatif quand c'est le seul coup (coup `PASSER`, croix rouge sur le pion choisi ; plus de bouton dans la barre du haut) : un pion bloqué par un blocage juste après l'entrée d'une maison n'y est plus poussé de force. Le bot préfère passer.

## 12. Prochaines étapes

1. Essais sur de vrais téléphones Android et iPhone, y compris un Android d'entrée de gamme (performance du plateau SVG).
2. Vérifier que « SenLudo » est libre sur Google Play, l'App Store et à l'INPI.
3. Politique de confidentialité, comptes développeur, fiches des stores, publication.

### Idées d'amélioration discutées (non commencées)
- Fluidité : écran de réglages regroupé, écran toujours allumé.
- Compréhension : tutoriel interactif, messages qui expliquent un coup impossible ou des dés perdus, historique du tour.
- En ligne : notification de tour, indicateur de connexion.
- Accessibilité : pions plus grands, repères pour daltoniens, langue wolof.
- Rétention : statistiques, classement après le premier gagnant, défi quotidien.

### Monétisation envisagée
Contraintes d'Idrissa : **gratuit pour le joueur et sans création de compte**.
- Google AdMob via `@capacitor-community/admob`, avec consentement RGPD (Google UMP) et App Tracking Transparency sur iOS.
- Pub récompensée (au choix du joueur) pour débloquer des apparences (pions, plateaux, dés). Déblocages stockés en local.
- Interstitiel uniquement entre deux parties, à faible fréquence, jamais pendant un tour ni en ligne pendant le chrono. Pas de bannière sur le plateau.
- Achat facultatif « Sans pub », lié au compte du store (bouton Restaurer, pas de compte SenLudo).
- Plus tard : médiation publicitaire, sponsoring local.
- Ordre conseillé : publier d'abord sans pub, puis ajouter les apparences et la pub récompensée.

## 13. Questions encore ouvertes

- Les parties à 3 joueurs sont-elles jouées, et avec quelles couleurs ? (en ligne : rouge, vert, jaune pour l'instant)
- Faut-il un mode « règles classiques » en plus des règles sénégalaises ?
