import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { COULEURS, Coup, Couleur, EtatPartie, Position, cleePosition } from 'ludo-senegal-moteur';
import {
  CASES_PISTE,
  COIN_BASE,
  COULOIRS,
  Destination,
  Point,
  TRIANGLES,
  destinationsDuPion,
  emplacementsBase,
  placerPions,
} from './geometrie';
import { ReglagesService } from '../partage/reglages.service';
import { DUREE_PAS } from './controleur-partie';
import { libelleCoup } from './libelles';

interface Choix {
  coup: Coup;
  libelle: string;
}

/** Les cases d'arrivée ignorent les touches juste après leur apparition : un double tap trop rapide ne joue rien. */
const DELAI_PROTECTION = 300;

const CASES_DEPART: Record<number, Couleur> = { 0: 'ROUGE', 13: 'VERT', 26: 'JAUNE', 39: 'BLEU' };

/** Durée du vol d'un pion capturé vers sa prison ou sa base (voir .projete). */
const DUREE_PROJECTION = 700;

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
  /** Renoncer à ses valeurs : une croix rouge sur le pion choisi, quand entrer chez l'adversaire est le seul coup. */
  readonly coupPasser = input<Coup | null>(null);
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

  /** Un pion avance d'un saut par case, au rythme des pas du contrôleur. */
  private readonly reglages = inject(ReglagesService);
  readonly dureePas = computed(() => DUREE_PAS * this.reglages.facteur());
  /** Pions qui viennent d'être capturés : ils s'envolent en tournoyant. */
  readonly projetes = signal<ReadonlySet<string>>(new Set());
  private typesAvant = new Map<string, Position['type']>();

  readonly pionSelectionne = signal<string | null>(null);
  /** Secours : liste ouverte quand plusieurs coups mènent à la même case. */
  private readonly listeOuverte = signal<Coup[] | null>(null);
  private selectionLe = 0;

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
      // Des intrus dans la maison d'un autre ne forment pas de blocage.
      const position = p.pion.position;
      if (position.type === 'MAISON' && position.couleur !== p.pion.couleur) return false;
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
    return destinationsDuPion(this.coupsParPion().get(id) ?? [], couleur);
  });

  /** Position de la croix « passer » : sur le pion choisi. */
  readonly croixPasser = computed(() => {
    const id = this.pionSelectionne();
    if (!id || !this.coupPasser()) return null;
    return this.places().find((p) => p.pion.id === id)?.point ?? null;
  });

  readonly choix = computed((): Choix[] => {
    const id = this.pionSelectionne();
    const couleur = this.couleurSelection();
    const liste = this.listeOuverte();
    if (!id || !couleur || !liste) return [];
    const coups = this.coupsParPion().get(id) ?? [];
    return liste.map((coup) => ({ coup, libelle: libelleCoup(coup, couleur, coups) }));
  });

  constructor() {
    effect(() => {
      const pions = this.etat().pions;
      const captures = pions
        .filter((p) => ['PISTE', 'MAISON'].includes(this.typesAvant.get(p.id) ?? '') && ['BASE', 'PRISONNIER'].includes(p.position.type))
        .map((p) => p.id);
      this.typesAvant = new Map(pions.map((p) => [p.id, p.position.type]));
      if (captures.length === 0) return;
      this.projetes.set(new Set(captures));
      setTimeout(() => this.projetes.set(new Set()), DUREE_PROJECTION);
    });
    // Nouvelle liste de coups (nouveau lancer, autre joueur) : on oublie la sélection.
    effect(() => {
      this.coups();
      this.deselectionner();
    });
  }

  estJouable(pionId: string): boolean {
    return this.coupsParPion().has(pionId);
  }

  /** Pas d'annulation : une fois un pion choisi, il reste choisi. On peut seulement passer à un autre pion jouable. */
  toucherPion(pionId: string) {
    const coups = this.coupsParPion().get(pionId);
    if (!coups || this.pionSelectionne() === pionId) return;
    // Avec « passer » possible, le joueur doit voir la case d'arrivée et la croix avant de décider.
    if (coups.length === 1 && !this.coupPasser()) {
      this.choisir(coups[0]);
      return;
    }
    // Plusieurs coups : les cases d'arrivée s'allument, le joueur touche celle qu'il veut.
    this.listeOuverte.set(null);
    this.pionSelectionne.set(pionId);
    this.selectionLe = Date.now();
  }

  toucherDestination(destination: Destination) {
    if (Date.now() - this.selectionLe < DELAI_PROTECTION) return;
    if (destination.coups.length === 1) this.choisir(destination.coups[0]);
    else this.listeOuverte.set(destination.coups);
  }

  toucherCroix() {
    const passer = this.coupPasser();
    if (passer && Date.now() - this.selectionLe >= DELAI_PROTECTION) this.choisir(passer);
  }

  private deselectionner() {
    this.pionSelectionne.set(null);
    this.listeOuverte.set(null);
  }

  choisir(coup: Coup) {
    this.deselectionner();
    this.coupChoisi.emit(coup);
  }

  transformation(point: Point): string {
    return `translate(${point.x}px, ${point.y}px)`;
  }
}
