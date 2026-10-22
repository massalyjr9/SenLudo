import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { IonContent, IonIcon, IonInput, IonSpinner, IonToggle, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { COULEURS } from 'ludo-senegal-moteur';
import { add, arrowBack, copyOutline, enterOutline, people, play, refresh, star } from 'ionicons/icons';
import { NOMS_COULEURS } from '../partie/libelles';
import { PartieEnLigneService } from '../partie/partie-en-ligne.service';

const CLE_NOM = 'ludo-senegal.nom';

@Component({
  selector: 'app-en-ligne',
  templateUrl: 'en-ligne.page.html',
  styleUrls: ['en-ligne.page.scss'],
  imports: [IonContent, IonIcon, IonInput, IonToggle, IonSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnLignePage {
  readonly partie = inject(PartieEnLigneService);
  private readonly navigation = inject(NavController);

  readonly noms = NOMS_COULEURS;
  readonly nom = signal(lireNom());
  readonly code = signal('');
  readonly nombreJoueurs = signal(2);
  readonly completerAvecBots = signal(false);
  readonly erreur = signal<string | null>(null);
  readonly enCours = signal(false);
  /** Ce que le joueur voit pendant l'attente (création, entrée dans un salon…). */
  readonly libelleAttente = signal('');
  readonly session = signal(this.partie.sessionEnregistree());
  readonly codeCopie = signal(false);

  readonly salon = this.partie.salon;
  readonly recherche = this.partie.recherche;
  readonly couleurs = COULEURS;
  readonly nomValide = computed(() => this.nom().trim().length >= 2);

  readonly places = computed(() => {
    const salon = this.salon();
    if (!salon) return [];
    return salon.places.map((couleur) => ({
      couleur,
      joueur: salon.joueurs.find((j) => j.couleur === couleur) ?? null,
    }));
  });

  readonly nombreHumains = computed(() => this.salon()?.joueurs.filter((j) => !j.bot).length ?? 0);
  readonly peutDemarrer = computed(() => {
    const salon = this.salon();
    if (!salon || !this.partie.suisHote()) return false;
    return this.completerAvecBots() || this.nombreHumains() >= 2;
  });

  constructor() {
    addIcons({ add, arrowBack, copyOutline, enterOutline, people, play, refresh, star });
    this.partie.preparer();
    // La partie a démarré : on passe sur le plateau.
    effect(() => {
      if (this.salon()?.demarre && this.partie.etat()) {
        this.navigation.navigateRoot('/partie/en-ligne');
      }
    });
  }

  ionViewWillEnter() {
    const exclusion = this.partie.exclusion();
    if (!exclusion) return;
    this.partie.exclusion.set(null);
    this.session.set(null);
    this.erreur.set(exclusion);
  }

  retour() {
    this.partie.annulerRecherche();
    this.navigation.navigateBack('/accueil');
  }

  async copierCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      this.codeCopie.set(true);
      setTimeout(() => this.codeCopie.set(false), 2000);
    } catch {
      // Copie impossible : le code reste affiché.
    }
  }

  async chercherPartie() {
    await this.action(() => this.partie.chercherPartie(this.nom().trim()), 'Connexion au serveur…');
  }

  annulerRecherche() {
    this.partie.annulerRecherche();
  }

  async creer() {
    await this.action(() => this.partie.creer(this.nom().trim(), this.nombreJoueurs()), 'Création du salon…');
  }

  async rejoindre() {
    await this.action(() => this.partie.rejoindre(this.code(), this.nom().trim()), 'Connexion au salon…');
  }

  async reprendre() {
    await this.action(async () => ((await this.partie.reprendre()) ? null : 'Cette partie n’existe plus.'), 'Reprise de la partie…');
    if (this.erreur()) this.oublierSession();
  }

  async demarrer() {
    await this.action(() => this.partie.demarrer(this.completerAvecBots()), 'Lancement de la partie…');
  }

  quitter() {
    this.partie.quitter();
    this.session.set(null);
  }

  oublierSession() {
    this.partie.quitter();
    this.session.set(null);
  }

  private async action(tache: () => Promise<string | null>, libelle: string) {
    if (this.enCours()) return;
    this.enCours.set(true);
    this.libelleAttente.set(libelle);
    this.erreur.set(null);
    ecrireNom(this.nom().trim());
    try {
      this.erreur.set(await tache());
    } finally {
      this.enCours.set(false);
    }
  }
}

function lireNom(): string {
  try {
    return localStorage.getItem(CLE_NOM) ?? '';
  } catch {
    return '';
  }
}

function ecrireNom(nom: string) {
  try {
    localStorage.setItem(CLE_NOM, nom);
  } catch {
    // Le nom sera simplement redemandé.
  }
}
