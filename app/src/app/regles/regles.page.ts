import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonContent, IonIcon, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBack, dice, enter, flag, lockClosed, shieldHalf, statsChart } from 'ionicons/icons';
import { environment } from '../../environments/environment';

interface Section {
  icone: string;
  titre: string;
  points: string[];
}

@Component({
  selector: 'app-regles',
  template: `
    <ion-content class="fond-jeu">
      <main class="regles">
        <header>
          <button type="button" class="bouton-rond" aria-label="Retour" (click)="retour()">
            <ion-icon name="arrow-back" />
          </button>
          <h1 class="titre-jeu">Règles du jeu</h1>
        </header>

        @for (s of sections; track s.titre) {
          <section class="carte-jeu">
            <h2><ion-icon [name]="s.icone" /> {{ s.titre }}</h2>
            <ul>
              @for (p of s.points; track $index) {
                <li>{{ p }}</li>
              }
            </ul>
          </section>
        }

        <a class="confidentialite" [href]="lienConfidentialite" target="_blank" rel="noopener">
          Politique de confidentialité
        </a>
      </main>
    </ion-content>
  `,
  styles: `
    .regles {
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-width: 520px;
      margin: 0 auto;
      padding: calc(var(--ion-safe-area-top, 0px) + 16px) 16px calc(var(--ion-safe-area-bottom, 0px) + 24px);
    }
    header { display: flex; align-items: center; gap: 12px; }
    h1 { margin: 0; font-size: 30px; }
    section { padding: 14px 16px; }
    h2 {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 6px;
      color: var(--ludo-or-texte);
      font-size: 20px;
      font-weight: 800;
    }
    ul { margin: 0; padding-left: 20px; }
    li { margin: 4px 0; font-size: 16px; line-height: 1.35; }
    .confidentialite {
      align-self: center;
      padding: 8px;
      color: inherit;
      font-size: 15px;
      opacity: 0.8;
    }
  `,
  imports: [IonContent, IonIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReglesPage {
  private readonly navigation = inject(NavController);

  /** Page publique exigée par Google Play et l'App Store, servie par la version web. */
  readonly lienConfidentialite = `${environment.siteUrl}/confidentialite.html`;

  readonly sections: Section[] = [
    {
      icone: 'dice',
      titre: 'Le dé',
      points: [
        'Chaque 6 fait relancer. La série s’arrête au premier dé qui n’est pas un 6.',
        'Six 6 d’affilée : tout est perdu et la main passe.',
        'Si aucun de tes pions n’est en jeu (tous en base, en prison ou arrivés), chaque tour sans 6 augmente ta chance d’en faire un au tour suivant. Après 3 tours ratés, le 6 est garanti.',
        'Tu relances aussi après avoir amené un pion au centre (omé), ou capturé un pion avec un autre chiffre que 6. Tu joues d’abord tes valeurs restantes.',
        'Tu répartis ensuite les valeurs entre tes pions, dans l’ordre que tu veux.',
        'Si un coup est possible, tu dois le jouer.',
      ],
    },
    {
      icone: 'lock-closed',
      titre: 'Capture et prison',
      points: [
        'Il faut un 6 pour sortir un pion de sa base.',
        'Tomber pile sur un pion adverse le capture, sur n’importe quelle case.',
        'Le pion capturé est prisonnier dans la base de celui qui l’a pris.',
        'Avec un 6, tu le libères dans ta base. Il faudra encore un 6 pour le sortir.',
      ],
    },
    {
      icone: 'shield-half',
      titre: 'Blocage',
      points: [
        'Deux pions ou plus de ta couleur sur une case forment un blocage.',
        'Un adversaire ne peut ni s’y arrêter ni le dépasser.',
        'Juste derrière, on l’écrase avec autant de 6 que de pions : tous deviennent prisonniers.',
        'Des intrus dans la maison d’un adversaire ne forment jamais de blocage.',
      ],
    },
    {
      icone: 'enter',
      titre: 'La maison (Omé)',
      points: [
        'Devant ta maison, tu choisis : rentrer ou refaire un tour.',
        'Il faut le nombre exact pour arriver au centre.',
        'À un pas du centre, un 6 te fait redescendre de 5 cases, jusqu’à l’entrée de ta maison. De là, tu peux rentrer à nouveau ou refaire un tour.',
        'Tu peux entrer chez un adversaire pour capturer un pion, ou même dans sa maison vide pour l’y attendre. Ton pion devient intrus : il avance de 1 à 5 seulement pour capturer un pion, sans jamais arriver au centre, et recule d’une case à chaque 6. Entrer dans une maison vide n’est jamais obligatoire : si c’est ton seul coup, touche ton pion puis la croix rouge pour passer.',
      ],
    },
    {
      icone: 'flag',
      titre: 'Victoire',
      points: [
        'Le premier joueur qui amène ses 4 pions au centre gagne.',
        'À 3 ou 4, la partie continue pour les places suivantes, jusqu’au classement complet.',
        'En ligne, chaque tour joué par le serveur à ta place te coûte une chance. Après 4 chances perdues, ou si tu quittes, tu es disqualifié et classé dernier.',
      ],
    },
    {
      icone: 'stats-chart',
      titre: 'Statistiques',
      points: [
        'SenLudo compte les parties jouées de façon anonyme, pour améliorer le jeu : mode, nombre de joueurs, niveau de l’ordi, durée.',
        'Aucun nom ni donnée personnelle n’est envoyé.',
      ],
    },
  ];

  constructor() {
    addIcons({ arrowBack, dice, enter, flag, lockClosed, shieldHalf, statsChart });
  }

  retour() {
    this.navigation.navigateBack('/accueil');
  }
}
