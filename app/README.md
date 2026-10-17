# SenLudo : application mobile

Ionic + Angular + Capacitor. Les règles viennent du moteur (`../moteur`) : l'application n'en calcule aucune,
elle affiche les coups proposés par `coupsPossibles`.

Node 24 est nécessaire (Angular 22). Avec nvm : `nvm use` à la racine du dépôt.

## Commandes

```bash
npm install
npm start          # compile le moteur puis lance l'app sur http://localhost:4200
npm test           # tests unitaires (géométrie du plateau, libellés des coups)
npm run build      # version de production dans www/
```

Pour le jeu en ligne en local, lancer aussi le serveur (`cd ../serveur && npm run dev`).

## Android

Le projet natif est dans `android/`. Icône et écran de démarrage : sources dans `assets/sources/`
(SVG et HTML), images prêtes dans `assets/`, déclinaisons générées par `npm run icones`.

### Essayer sur son téléphone
1. Installer Android Studio et laisser l'assistant télécharger le SDK.
2. Sur le téléphone : Paramètres > À propos > appuyer 7 fois sur « Numéro de build »,
   puis activer « Débogage USB » dans les Options pour les développeurs.
3. `npm run android` : compile l'app, copie-la dans `android/` et ouvre Android Studio.
4. Brancher le téléphone, le choisir en haut d'Android Studio, cliquer sur ▶.

Si Gradle refuse la version de Java : Settings > Build, Execution, Deployment > Build Tools > Gradle >
Gradle JDK, choisir le JDK fourni avec Android Studio.

Après chaque modification du code : `npm run build && npx cap sync android`, puis ▶.

### Version publiable (Google Play)
1. Augmenter `versionCode` (entier, +1 à chaque envoi) et `versionName` dans `android/app/build.gradle`.
2. Android Studio > Build > Generate Signed App Bundle or APK > Android App Bundle.
3. La première fois, « Create new… » crée la clé de signature (fichier `.jks`). **La sauvegarder hors du dépôt
   avec son mot de passe** : sans elle, impossible de publier une mise à jour. Le `.gitignore` exclut ces fichiers.
4. Le fichier `.aab` produit s'envoie dans la Play Console.

Le jeu en ligne a besoin du serveur déployé en https, avec son adresse dans `src/environments/environment.prod.ts`.

## iOS

Le projet natif est dans `ios/` (Swift Package Manager, pas de CocoaPods). Icônes et écran de démarrage
générés par `npm run icones`, comme pour Android. Portrait uniquement.

### Préparer Xcode (une seule fois)
```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```
Puis, dans Xcode > Settings > Components, installer la plateforme **iOS** (plusieurs Go).

### Essayer sur son iPhone
1. `npm run ios` : compile l'app, la copie dans `ios/` et ouvre Xcode.
2. Cible **App** > onglet **Signing & Capabilities** : cocher « Automatically manage signing »
   et choisir son identifiant Apple dans **Team** (un compte gratuit suffit pour essayer).
3. Brancher l'iPhone, le choisir en haut de Xcode, cliquer sur ▶.
4. Sur l'iPhone : Réglages > Confidentialité et sécurité > **Mode développeur** (redémarrage demandé),
   puis Réglages > Général > VPN et gestion de l'appareil > faire confiance au développeur.

Avec un compte gratuit, l'app doit être réinstallée depuis Xcode tous les 7 jours.

### Version publiable (App Store)
1. Adhérer à l'Apple Developer Program (payant, à l'année).
2. Sur App Store Connect, créer l'app avec l'identifiant `com.senludo.app`.
3. Dans Xcode, augmenter **Version** (par exemple 1.0.1) ou **Build** (+1 à chaque envoi).
4. Choisir « Any iOS Device », puis Product > **Archive**, puis **Distribute App** > App Store Connect.
5. Tester avec TestFlight, puis soumettre à la relecture d'Apple.

Le nom affiché (`SenLudo`) et l'identifiant `com.senludo.app` sont dans `capacitor.config.ts`. L'identifiant ne pourra plus changer une fois l'app publiée sur les stores.

## Organisation

```
src/theme/
  variables.scss  couleurs, police (Baloo 2, embarquée), thème sombre du jeu
  jeu.scss        styles partagés : fond, cartes, gros boutons en relief, pastilles
src/app/
  accueil/        contre l'ordi ou entre amis, nombre de joueurs, couleur, reprise de partie
  en-ligne/       création et entrée dans un salon, salle d'attente
  regles/         résumé des règles
  partage/        logo
  partie/
    carte-joueur.component  carte de chaque joueur près de sa base, avec le dé quand c'est son tour
    partie.page             écran de jeu commun aux deux modes
    plateau.component       plateau SVG, sélection d'un pion et de sa destination
    de.component            dé animé
    geometrie.ts            coordonnées des cases sur une grille de 15 x 15
    libelles.ts             textes des choix et des évènements
    controleur-partie.ts    état affiché, animations du dé et des pions, messages
    partie-locale.service   partie sur un téléphone, bots, sauvegarde automatique
    partie-en-ligne.service partie via le serveur, reconnexion automatique
```

## Interaction

- Chaque joueur a une carte à côté de sa base. Le dé apparaît dans la carte du joueur dont c'est le tour :
  il le touche pour lancer. Chaque 6 relance ; la série reste affichée sous son nom.
- Les pions jouables sautillent. Toucher un pion qui n'a qu'un coup le joue directement.
- Si le pion a plusieurs coups, ses destinations s'allument et un panneau « Que veux-tu faire ? » monte du bas
  (par exemple « Rentrer à la maison (4) » ou « Refaire un tour (4) », « Entrer dans la maison verte (3) et capturer »).
- Les prisonniers sont dessinés en pointillés dans la base de celui qui les a capturés. Les blocages sont entourés.
- Quand un seul joueur humain est sur l'appareil, le plateau tourne pour mettre sa base en bas à gauche.
