import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { IonIcon, IonRange } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bookOutline, close, contrastOutline, moonOutline, musicalNotes, sunnyOutline, volumeHighOutline, volumeMuteOutline } from 'ionicons/icons';
import { ReglagesService, Vitesse } from './reglages.service';
import { SonsService } from './sons.service';
import { PreferenceTheme, ThemeService } from './theme.service';

/** Contenu de la fenêtre Paramètres : apparence, volumes, vitesse. */
@Component({
  selector: 'app-parametres',
  imports: [IonIcon, IonRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="parametres">
      <header>
        <h2 class="titre-jeu">Paramètres</h2>
        <button type="button" class="bouton-rond" aria-label="Fermer" (click)="fermer.emit()"><ion-icon name="close" /></button>
      </header>

      <p class="etiquette">Apparence</p>
      <div class="pastilles-choix" role="radiogroup" aria-label="Apparence">
        @for (t of themes; track t.valeur) {
          <button
            type="button"
            role="radio"
            [class.choisi]="theme.preference() === t.valeur"
            [attr.aria-checked]="theme.preference() === t.valeur"
            (click)="theme.choisir(t.valeur)"
          >
            <ion-icon [name]="t.icone" /> {{ t.libelle }}
          </button>
        }
      </div>
      @if (theme.preference() === 'AUTO') {
        <p class="aide texte-doux">Sombre de 19 h à 7 h, clair le jour.</p>
      }

      <p class="etiquette">Musique</p>
      <div class="volume">
        <button type="button" class="muet" [attr.aria-label]="sons.volumeMusique() ? 'Couper la musique' : 'Remettre la musique'" (click)="sons.reglerMusique(sons.volumeMusique() ? 0 : 0.35)">
          <ion-icon [name]="sons.volumeMusique() ? 'musical-notes' : 'volume-mute-outline'" />
        </button>
        <ion-range aria-label="Volume de la musique" [min]="0" [max]="100" [value]="sons.volumeMusique() * 100" (ionInput)="sons.reglerMusique(+$event.detail.value / 100)" />
      </div>

      <p class="etiquette">Bruitages</p>
      <div class="volume">
        <button type="button" class="muet" [attr.aria-label]="sons.volumeEffets() ? 'Couper les bruitages' : 'Remettre les bruitages'" (click)="sons.reglerEffets(sons.volumeEffets() ? 0 : 0.8)">
          <ion-icon [name]="sons.volumeEffets() ? 'volume-high-outline' : 'volume-mute-outline'" />
        </button>
        <ion-range aria-label="Volume des bruitages" [min]="0" [max]="100" [value]="sons.volumeEffets() * 100" (ionInput)="sons.reglerEffets(+$event.detail.value / 100)" (ionKnobMoveEnd)="sons.jouer('PAS')" />
      </div>

      <p class="etiquette">Vitesse du jeu</p>
      <div class="pastilles-choix" role="radiogroup" aria-label="Vitesse du jeu">
        @for (v of vitesses; track v.valeur) {
          <button
            type="button"
            role="radio"
            [class.choisi]="reglages.vitesse() === v.valeur"
            [attr.aria-checked]="reglages.vitesse() === v.valeur"
            (click)="reglages.choisirVitesse(v.valeur)"
          >
            {{ v.libelle }}
          </button>
        }
      </div>

      @if (avecRegles()) {
        <button type="button" class="bouton-jeu discret large regles" (click)="regles.emit()"><ion-icon name="book-outline" /> Règles du jeu</button>
      }
    </div>
  `,
  styles: `
    .parametres {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 20px 18px calc(var(--ion-safe-area-bottom, 0px) + 24px);
    }
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 28px; }
    .etiquette {
      margin: 6px 0 -4px;
      color: var(--ludo-texte-doux);
      font-size: 14px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .aide { margin: -4px 0 0; font-size: 14px; }
    .pastilles-choix button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 16px; }
    .volume { display: flex; align-items: center; gap: 8px; }
    .muet {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      flex: none;
      border: 0;
      border-radius: 50%;
      background: var(--ludo-creux);
      color: var(--ludo-or-texte);
      font-size: 22px;
      cursor: pointer;
    }
    .regles { display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 8px; }
    ion-range { --bar-height: 6px; --bar-border-radius: 3px; --bar-background-active: var(--ludo-or); --knob-size: 26px; padding: 0 4px; }
  `,
})
export class ParametresComponent {
  readonly theme = inject(ThemeService);
  readonly sons = inject(SonsService);
  readonly reglages = inject(ReglagesService);
  readonly fermer = output();
  /** En partie : le bouton Règles quitte la barre du haut et vient ici. */
  readonly avecRegles = input(false);
  readonly regles = output();

  readonly themes: { valeur: PreferenceTheme; libelle: string; icone: string }[] = [
    { valeur: 'AUTO', libelle: 'Auto', icone: 'contrast-outline' },
    { valeur: 'CLAIR', libelle: 'Clair', icone: 'sunny-outline' },
    { valeur: 'SOMBRE', libelle: 'Sombre', icone: 'moon-outline' },
  ];
  readonly vitesses: { valeur: Vitesse; libelle: string }[] = [
    { valeur: 'LENTE', libelle: 'Lente' },
    { valeur: 'NORMALE', libelle: 'Normale' },
    { valeur: 'RAPIDE', libelle: 'Rapide' },
  ];

  constructor() {
    addIcons({ bookOutline, close, contrastOutline, moonOutline, musicalNotes, sunnyOutline, volumeHighOutline, volumeMuteOutline });
  }
}
