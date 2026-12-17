import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CHANCES_MAX } from 'ludo-senegal-moteur';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudOfflineOutline, hardwareChip, heart, heartOutline, mic, person, volumeMute } from 'ionicons/icons';
import { JoueurPartie } from './controleur-partie';
import { DeComponent } from './de.component';

/** Carte d'un joueur, placée à côté de sa base. Le joueur dont c'est le tour a le dé. */
@Component({
  selector: 'app-carte-joueur',
  template: `
    <div
      [class]="'carte c-' + joueur().couleur"
      [class.actif]="actif()"
      [class.droite]="aDroite()"
      [class.deconnecte]="!joueur().connecte"
      [class.disqualifie]="joueur().disqualifie"
    >
      <ng-template #contenuAvatar>
        <ion-icon [name]="icone()" />
        @if (coupe()) {
          <span class="badge-voix" aria-label="joueur coupé"><ion-icon name="volume-mute" /></span>
        } @else if (joueur().voix) {
          <span class="badge-voix" aria-label="dans le chat vocal"><ion-icon name="mic" /></span>
        }
      </ng-template>
      @if (ouvrable()) {
        <button
          type="button"
          class="avatar ouvrable"
          [class.parle]="parle()"
          [attr.aria-label]="'Couper ou signaler ' + joueur().nom"
          (click)="ouvrir.emit()"
        >
          <ng-container *ngTemplateOutlet="contenuAvatar" />
        </button>
      } @else {
        <div class="avatar" [class.parle]="parle()">
          <ng-container *ngTemplateOutlet="contenuAvatar" />
        </div>
      }
      <div class="infos">
        <span class="nom">{{ joueur().nom }}</span>
        @if (joueur().disqualifie) {
          <span class="etat-joueur">Disqualifié</span>
        } @else if (actif() && des().length > 0) {
          <span class="des">
            @for (v of des(); track $index) {
              <app-de [valeur]="v" [petit]="true" />
            }
          </span>
        } @else {
          <span class="progression" [attr.aria-label]="arrives() + ' pions arrivés sur 4'">
            @for (i of [0, 1, 2, 3]; track i) {
              <span class="point" [class.plein]="i < arrives()"></span>
            }
          </span>
        }
        @if (chances(); as c) {
          <span class="chances" [attr.aria-label]="c.restantes + ' chances sur ' + c.total">
            @for (restante of c.coeurs; track $index) {
              <ion-icon [name]="restante ? 'heart' : 'heart-outline'" [class.perdue]="!restante" />
            }
          </span>
        }
      </div>
      @if (phrase(); as texte) {
        <span class="bulle" [class.dessous]="bulleEnDessous()" role="status">{{ texte }}</span>
      }
      @if (actif()) {
        <button
          type="button"
          class="lanceur"
          [class.pret]="peutLancer()"
          [disabled]="!peutLancer()"
          aria-label="Lancer le dé"
          (click)="lancer.emit()"
        >
          <app-de [valeur]="faceDe()" [roule]="roule()" [taille]="46" />
        </button>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }

    .carte {
      position: relative;
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 64px;
      padding: 6px;
      border: 2px solid transparent;
      border-radius: 20px;
      background: var(--ludo-carte);
      opacity: 0.7;
      transition: opacity 200ms, border-color 200ms, box-shadow 200ms, transform 200ms;

      &.droite { flex-direction: row-reverse; text-align: right; }
      &.actif {
        border-color: var(--couleur);
        background: color-mix(in srgb, var(--couleur) 22%, transparent);
        box-shadow: 0 0 22px color-mix(in srgb, var(--couleur) 55%, transparent);
        opacity: 1;

      }
      &.deconnecte .avatar { filter: grayscale(1); }
      &.disqualifie { opacity: 0.45; }
      &.disqualifie .avatar { filter: grayscale(1); }
      &.disqualifie .nom { text-decoration: line-through; }
    }

    .bulle {
      position: absolute;
      z-index: 2;
      bottom: calc(100% - 4px);
      left: 10px;
      max-width: 90%;
      padding: 5px 10px;
      border: 2px solid var(--couleur);
      border-radius: 14px 14px 14px 4px;
      background: var(--ludo-carte);
      font-size: 14px;
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: 0 4px 12px rgb(0 0 0 / 25%);
      animation: apparition 200ms ease-out;
      pointer-events: none;
    }
    .droite .bulle { left: auto; right: 10px; border-radius: 14px 14px 4px 14px; }
    .bulle.dessous { top: calc(100% - 4px); bottom: auto; border-radius: 4px 14px 14px 14px; }
    .droite .bulle.dessous { border-radius: 14px 4px 14px 14px; }

    @keyframes apparition {
      from { opacity: 0; transform: translateY(6px) scale(0.9); }
    }

    .etat-joueur {
      font-size: 12px;
      font-weight: 700;
      color: var(--ludo-texte-doux);
    }

    .chances {
      display: flex;
      gap: 2px;
      color: var(--couleur);
      font-size: 11px;

      .perdue { opacity: 0.5; }
    }

    .avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 38px;
      height: 38px;
      border: 3px solid #fff;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, var(--couleur-clair), var(--couleur) 60%, var(--couleur-fonce));
      color: #fff;
      font-size: 19px;
      box-shadow: 0 3px 8px rgb(0 0 0 / 35%);
    }

    .avatar { position: relative; transition: box-shadow 150ms; }
    .avatar.ouvrable { padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    .avatar.parle { box-shadow: 0 0 0 3px var(--couleur), 0 0 14px 4px var(--couleur); }

    .badge-voix {
      position: absolute;
      right: -6px;
      bottom: -6px;
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #fff;
      color: var(--couleur-fonce);
      font-size: 11px;
    }

    .infos {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .droite .infos { align-items: flex-end; }

    .nom {
      overflow: hidden;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.1;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .progression, .des { display: flex; flex-wrap: wrap; gap: 4px; }
    .des { gap: 2px; }

    .point {
      width: 9px;
      height: 9px;
      border: 2px solid var(--couleur);
      border-radius: 50%;
      &.plein { background: var(--couleur); }
    }

    .lanceur {
      flex: none;
      padding: 0;
      border: none;
      border-radius: 16px;
      background: transparent;
      -webkit-tap-highlight-color: transparent;

      &.pret { animation: appel 1s ease-in-out infinite; }
      &:disabled { cursor: default; }
    }

    @keyframes appel {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 0 var(--ludo-or)); }
      50% { transform: scale(1.08); filter: drop-shadow(0 0 8px var(--ludo-or)); }
    }

    @media (prefers-reduced-motion: reduce) {
      .carte, .lanceur.pret, .bulle { transition: none; animation: none; }
    }
  `,
  imports: [IonIcon, DeComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarteJoueurComponent {
  readonly joueur = input.required<JoueurPartie>();
  readonly actif = input(false);
  readonly aDroite = input(false);
  readonly arrives = input(0);
  readonly des = input<number[]>([]);
  readonly faceDe = input(6);
  readonly roule = input(false);
  readonly peutLancer = input(false);
  /** Chat vocal : le joueur parle en ce moment. */
  readonly parle = input(false);
  /** En ligne : phrase rapide que le joueur vient d'envoyer. */
  readonly phrase = input<string | null>(null);
  /** Cartes du haut de l'écran : la bulle s'ouvre vers le bas, sous la barre. */
  readonly bulleEnDessous = input(false);
  /** En ligne, autre joueur humain : toucher son avatar ouvre le menu pour le couper ou le signaler. */
  readonly ouvrable = input(false);
  readonly coupe = input(false);
  readonly lancer = output<void>();
  readonly ouvrir = output<void>();

  /** En ligne : chances restantes avant la disqualification, en cœurs pleins puis vides. */
  readonly chances = computed(() => {
    const joueur = this.joueur();
    if (joueur.chancesPerdues === undefined || joueur.type === 'BOT' || joueur.disqualifie) return null;
    const restantes = Math.max(0, CHANCES_MAX - joueur.chancesPerdues);
    return { restantes, total: CHANCES_MAX, coeurs: Array.from({ length: CHANCES_MAX }, (_, i) => i < restantes) };
  });

  readonly icone = computed(() => {
    const joueur = this.joueur();
    if (!joueur.connecte) return 'cloud-offline-outline';
    return joueur.type === 'BOT' ? 'hardware-chip' : 'person';
  });

  constructor() {
    addIcons({ cloudOfflineOutline, hardwareChip, heart, heartOutline, mic, person, volumeMute });
  }
}
