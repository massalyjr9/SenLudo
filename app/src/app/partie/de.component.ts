import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const POINTS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

@Component({
  selector: 'app-de',
  template: `
    <svg
      viewBox="0 0 100 100"
      [class.roule]="roule()"
      [style.width.px]="dimension()"
      [style.height.px]="dimension()"
      [attr.aria-label]="'Dé : ' + valeur()"
    >
      <rect x="6" y="12" width="88" height="88" rx="20" class="ombre" />
      <rect x="6" y="4" width="88" height="88" rx="20" class="face" />
      @for (p of points(); track $index) {
        <circle [attr.cx]="p[0]" [attr.cy]="p[1] - 2" r="9.5" class="point" />
      }
    </svg>
  `,
  styles: `
    :host { display: inline-block; }
    svg { display: block; overflow: visible; }
    .ombre { fill: rgb(0 0 0 / 35%); }
    .face { fill: #fff; stroke: #d9cdb4; stroke-width: 3; }
    .point { fill: #2b1f17; }
    .roule { animation: roulement 0.35s linear infinite; }
    @keyframes roulement {
      0% { transform: rotate(0deg) scale(1); }
      50% { transform: rotate(180deg) scale(0.88); }
      100% { transform: rotate(360deg) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) { .roule { animation: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeComponent {
  readonly valeur = input.required<number>();
  readonly roule = input(false);
  readonly petit = input(false);
  /** Taille en pixels ; par défaut 56, ou 24 pour un petit dé. */
  readonly taille = input<number | null>(null);
  readonly dimension = computed(() => this.taille() ?? (this.petit() ? 24 : 56));
  readonly points = computed(() => POINTS[this.valeur()] ?? []);
}
