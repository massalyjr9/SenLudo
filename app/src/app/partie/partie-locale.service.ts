import { Injectable, computed, inject } from '@angular/core';
import {
  COULEURS,
  Coup,
  Couleur,
  EtatPartie,
  NiveauBot,
  choisirCoupBot,
  creerPartie,
  jouer,
  joueurActif,
  joueursEnCourse,
  lancerDe,
  nomOrdi,
  terminerPartie,
  tirerDe,
} from 'ludo-senegal-moteur';
import { PosthogService } from '../partage/posthog.service';
import { StatistiquesService } from '../partage/statistiques.service';
import { ControleurPartie, JoueurPartie } from './controleur-partie';
import { NOMS_COULEURS } from './libelles';

const CLE_SAUVEGARDE = 'ludo-senegal.partie-locale';
const DELAI_BOT = 650;

export type Place = 'ABSENT' | 'HUMAIN' | 'BOT';

interface Sauvegarde {
  etat: EtatPartie;
  joueurs: JoueurPartie[];
  /** Absent dans les sauvegardes d'avant les niveaux. */
  niveau?: NiveauBot;
}

/** Partie jouée sur un seul téléphone, avec des joueurs humains et des bots. */
@Injectable({ providedIn: 'root' })
export class PartieLocaleService extends ControleurPartie {
  readonly couleursLocales = computed(() =>
    this.joueurs()
      .filter((j) => j.type === 'HUMAIN')
      .map((j) => j.couleur),
  );

  private minuterieBot: ReturnType<typeof setTimeout> | null = null;
  private active = false;
  private niveau: NiveauBot = 'NORMAL';
  private readonly posthog = inject(PosthogService);
  private readonly statistiques = inject(StatistiquesService);
  /** Heure de début, pour la durée des parties (inconnue pour une partie reprise). */
  private debut: number | null = null;

  /** Recommence une partie avec les mêmes joueurs. */
  rejouer() {
    const places = { ROUGE: 'ABSENT', VERT: 'ABSENT', JAUNE: 'ABSENT', BLEU: 'ABSENT' } as Record<Couleur, Place>;
    for (const joueur of this.joueurs()) places[joueur.couleur] = joueur.type === 'BOT' ? 'BOT' : 'HUMAIN';
    this.demarrer(places, this.niveau);
  }

  demarrer(places: Record<Couleur, Place>, niveau: NiveauBot) {
    this.niveau = niveau;
    const couleurs = COULEURS.filter((c) => places[c] !== 'ABSENT');
    let ordis = 0;
    const joueurs = couleurs.map((couleur): JoueurPartie => {
      const bot = places[couleur] === 'BOT';
      return {
        couleur,
        nom: bot ? nomOrdi(++ordis) : NOMS_COULEURS[couleur],
        type: bot ? 'BOT' : 'HUMAIN',
        connecte: true,
      };
    });
    this.joueurs.set(joueurs);
    this.active = true;
    this.debut = Date.now();
    const composition = this.composition();
    this.posthog.logInfo('local game started', {
      game_mode: 'local',
      player_count: composition.joueurs,
      bot_count: composition.ordis,
    });
    this.statistiques.envoyer('partie_commencee', { mode: 'locale', ...composition });
    this.afficherEtat(creerPartie(couleurs));
  }

  sauvegardeDisponible(): boolean {
    const sauvegarde = lireSauvegarde();
    return sauvegarde !== null && sauvegarde.etat.phase !== 'TERMINEE';
  }

  reprendre(): boolean {
    const sauvegarde = lireSauvegarde();
    if (!sauvegarde) return false;
    this.joueurs.set(sauvegarde.joueurs);
    this.niveau = sauvegarde.niveau ?? 'NORMAL';
    this.active = true;
    this.debut = null;
    this.statistiques.envoyer('partie_reprise', { mode: 'locale' });
    // Les sauvegardes plus anciennes n'ont ni classement, ni disqualifiés, ni relance, ni tours sans 6.
    const etat = sauvegarde.etat;
    this.afficherEtat({
      ...etat,
      relance: etat.relance ?? false,
      toursSansSix: etat.toursSansSix ?? {},
      classement: etat.classement ?? [],
      disqualifies: etat.disqualifies ?? [],
    });
    return true;
  }

  /** Abandonne la partie pour de bon : elle ne pourra pas être reprise. */
  abandonner() {
    if (this.etat()?.phase !== 'TERMINEE') this.statistiques.envoyer('partie_abandonnee', { mode: 'locale', ...this.composition() });
    this.suspendre();
    // Après la fin d'une animation éventuelle, qui sauvegarde encore l'état.
    this.enFile(async () => {
      effacerSauvegarde();
      this.etat.set(null);
    });
  }

  /** Coupe les bots quand on quitte l'écran de la partie. */
  suspendre() {
    this.active = false;
    if (this.minuterieBot) clearTimeout(this.minuterieBot);
    this.minuterieBot = null;
  }

  lancer() {
    if (this.peutAgir() && this.etat()?.phase === 'LANCER') this.lancerPour();
  }

  jouer(coup: Coup) {
    if (this.peutAgir() && this.etat()?.phase === 'JOUER') this.jouerPour(coup);
  }

  private lancerPour() {
    const etat = this.etat()!;
    const valeur = tirerDe(etat);
    this.afficherLancer(valeur, lancerDe(etat, valeur));
  }

  private jouerPour(coup: Coup) {
    const etat = this.etat()!;
    this.afficherCoup(etat, coup, jouer(etat, coup));
  }

  protected override apresChangement(etat: EtatPartie) {
    ecrireSauvegarde({ etat, joueurs: this.joueurs(), niveau: this.niveau });
    // Tous les humains ont fini : inutile de regarder les ordis jouer la fin.
    const humainEnCourse = joueursEnCourse(etat).some((c) => this.couleursLocales().includes(c));
    if (etat.phase !== 'TERMINEE' && !humainEnCourse) {
      this.afficherEtat(terminerPartie(etat));
      return;
    }
    this.planifierBot(etat);
  }

  protected override surFinDePartie(etat: EtatPartie) {
    const gagnant = this.joueurs().find((j) => j.couleur === etat.gagnant);
    this.statistiques.envoyer('partie_terminee', {
      mode: 'locale',
      ...this.composition(),
      gagnant: gagnant?.type === 'BOT' ? 'ordi' : 'humain',
      ...(this.debut ? { duree_minutes: Math.round((Date.now() - this.debut) / 60000) } : {}),
    });
  }

  /** Qui joue, pour les statistiques : jamais de nom. */
  private composition() {
    const joueurs = this.joueurs();
    const ordis = joueurs.filter((j) => j.type === 'BOT').length;
    return {
      joueurs: joueurs.length,
      humains: joueurs.length - ordis,
      ordis,
      ...(ordis > 0 ? { niveau: this.niveau.toLowerCase() } : {}),
    };
  }

  private planifierBot(etat: EtatPartie) {
    if (!this.active || etat.phase === 'TERMINEE') return;
    const couleur = joueurActif(etat);
    if (this.joueurs().find((j) => j.couleur === couleur)?.type !== 'BOT') return;
    if (this.minuterieBot) clearTimeout(this.minuterieBot);
    this.minuterieBot = setTimeout(() => {
      this.minuterieBot = null;
      if (!this.active || this.etat() !== etat) return;
      if (etat.phase === 'LANCER') {
        this.lancerPour();
      } else {
        const coup = choisirCoupBot(etat, Math.random, this.niveau);
        if (coup) this.jouerPour(coup);
      }
    }, DELAI_BOT * this.reglages.facteur());
  }
}

function lireSauvegarde(): Sauvegarde | null {
  try {
    const texte = localStorage.getItem(CLE_SAUVEGARDE);
    return texte ? (JSON.parse(texte) as Sauvegarde) : null;
  } catch {
    return null;
  }
}

function ecrireSauvegarde(sauvegarde: Sauvegarde) {
  try {
    localStorage.setItem(CLE_SAUVEGARDE, JSON.stringify(sauvegarde));
  } catch {
    // Stockage indisponible : la partie continue sans sauvegarde.
  }
}

function effacerSauvegarde() {
  try {
    localStorage.removeItem(CLE_SAUVEGARDE);
  } catch {
    // Rien à faire.
  }
}
