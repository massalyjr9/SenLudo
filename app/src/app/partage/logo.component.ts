import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Logo de SenLudo : un plateau miniature et un dé. */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <rect x="4" y="8" width="112" height="112" rx="26" fill="rgb(0 0 0 / 25%)" />
      <rect x="4" y="2" width="112" height="112" rx="26" fill="#fff9ec" />
      <rect x="12" y="10" width="44" height="44" rx="12" fill="var(--ludo-rouge)" />
      <rect x="64" y="10" width="44" height="44" rx="12" fill="var(--ludo-vert)" />
      <rect x="12" y="62" width="44" height="44" rx="12" fill="var(--ludo-bleu)" />
      <rect x="64" y="62" width="44" height="44" rx="12" fill="var(--ludo-jaune)" />
      <g class="de">
        <rect x="38" y="36" width="44" height="44" rx="11" fill="#fff" stroke="#3b2a1e" stroke-width="3.5" />
        <circle cx="50" cy="48" r="4.5" fill="#3b2a1e" />
        <circle cx="60" cy="58" r="4.5" fill="#3b2a1e" />
        <circle cx="70" cy="68" r="4.5" fill="#3b2a1e" />
      </g>
    </svg>
  `,
  styles: `
    :host { display: inline-block; width: 112px; height: 112px; }
    svg { width: 100%; height: 100%; overflow: visible; }
    .de { transform-origin: 60px 58px; animation: balancer 3.2s ease-in-out infinite; }
    @keyframes balancer {
      0%, 70%, 100% { transform: rotate(0deg); }
      78% { transform: rotate(-14deg); }
      86% { transform: rotate(10deg); }
      93% { transform: rotate(-4deg); }
    }
    @media (prefers-reduced-motion: reduce) { .de { animation: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogoComponent {}
