import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { COULEURS, Coup, Couleur, EtatPartie, Position, cleePosition } from 'ludo-senegal-moteur';
import {
  CASES_PISTE,
  COIN_BASE,
  COULOIRS,
  Point,
  TRIANGLES,
  emplacementsBase,
  placerPions,
  pointDestination,
} from './geometrie';
import { libelleCoup } from './libelles';

interface Destination {
  cle: string;
  point: Point;
  coups: Coup[];
  valeur: string;
}

interface Choix {
  coup: Coup;
  libelle: string;
}

const CASES_DEPART: Record<number, Couleur> = { 0: 'ROUGE', 13: 'VERT', 26: 'JAUNE', 39: 'BLEU' };

@Component({
  selector: 'app-plateau',
  templateUrl: 'plateau.component.html',
  styleUrls: ['plateau.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlateauComponent {
  readonly etat = input.required<EtatPartie>();
  readonly surcharges = input<Record<string, Position>>({});
  /** Coups que le joueur peut choisir ; vide quand ce n'est pas à lui. */
  readonly coups = input<Coup[]>([]);
  readonly rotation = input(0);
  readonly coupChoisi = output<Coup>();

  readonly couleurs = COULEURS;
  readonly casesPiste = CASES_PISTE.map((point, numero) => {
    const suivante = CASES_PISTE[(numero + 1) % CASES_PISTE.length];
    const angle = (Math.atan2(suivante.y - point.y, suivante.x - point.x) * 180) / Math.PI;
    return { point, depart: CASES_DEPART[numero] ?? null, angle };
  });
  readonly couloirs = COULEURS.flatMap((couleur) => COULOIRS[couleur].map((point) => ({ point, couleur })));
  readonly bases = COULEURS.map((couleur) => ({ couleur, coin: COIN_BASE[couleur], emplacements: emplacementsBase(couleur) }));
  readonly triangles = COULEURS.map((couleur) => ({
    couleur,
    points: TRIANGLES[couleur].map((p) => `${p.x},${p.y}`).join(' '),
  }));

  readonly pionSelectionne = signal<string | null>(null);

  readonly places = computed(() => placerPions(this.etat(), this.surcharges()));

  readonly coupsParPion = computed(() => {
    const parPion = new Map<string, Coup[]>();
    for (const coup of this.coups()) parPion.set(coup.pionId, [...(parPion.get(coup.pionId) ?? []), coup]);
    return parPion;
  });

  readonly blocages = computed(() => {
    const vus = new Set<string>();
    return this.places().filter((p) => {
      if (p.pile < 2) return false;
      const cle = cleePosition(p.pion.position);
      if (vus.has(cle)) return false;
      vus.add(cle);
      return true;
    });
  });

  private readonly couleurSelection = computed(() => {
    const id = this.pionSelectionne();
    return this.etat().pions.find((p) => p.id === id)?.couleur ?? null;
  });

  readonly destinations = computed((): Destination[] => {
    const id = this.pionSelectionne();
    const couleur = this.couleurSelection();
    if (!id || !couleur) return [];
    const parCle = new Map<string, Destination>();
    for (const coup of this.coupsParPion().get(id) ?? []) {
      const point = pointDestination(coup.destination, couleur);
      if (!point) continue;
      const cle = cleePosition(coup.destination);
      const existante = parCle.get(cle);
      if (existante) existante.coups.push(coup);
      else parCle.set(cle, { cle, point, coups: [coup], valeur: coup.des.join('+') });
    }
    return [...parCle.values()];
  });

  readonly choix = computed((): Choix[] => {
    const id = this.pionSelectionne();
    const couleur = this.couleurSelection();
    if (!id || !couleur) return [];
    const coups = this.coupsParPion().get(id) ?? [];
    return coups.map((coup) => ({ coup, libelle: libelleCoup(coup, couleur, coups) }));
  });

  constructor() {
    // Nouvelle liste de coups (nouveau lancer, autre joueur) : on oublie la sélection.
    effect(() => {
      this.coups();
      this.pionSelectionne.set(null);
    });
  }

  estJouable(pionId: string): boolean {
    return this.coupsParPion().has(pionId);
  }

  toucherPion(pionId: string) {
    const coups = this.coupsParPion().get(pionId);
    if (!coups) {
      this.pionSelectionne.set(null);
      return;
    }
    if (coups.length === 1) {
      this.choisir(coups[0]);
      return;
    }
    this.pionSelectionne.set(this.pionSelectionne() === pionId ? null : pionId);
  }

  toucherDestination(destination: Destination) {
    // Plusieurs coups mènent à la même case : le choix se fait dans la liste.
    if (destination.coups.length === 1) this.choisir(destination.coups[0]);
  }

  choisir(coup: Coup) {
    this.pionSelectionne.set(null);
    this.coupChoisi.emit(coup);
  }

  transformation(point: Point): string {
    return `translate(${point.x}px, ${point.y}px)`;
  }
}
