import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { IonContent, IonIcon, IonInput, IonModal, IonSpinner, IonToggle, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { COULEURS, LONGUEUR_NOM_MAX } from 'ludo-senegal-moteur';
import { add, arrowBack, close, copyOutline, enterOutline, flash, logoWhatsapp, people, play, refresh, shareSocialOutline, star } from 'ionicons/icons';
import { environment } from '../../environments/environment';
import { NOMS_COULEURS } from '../partie/libelles';
import { StatistiquesService } from '../partage/statistiques.service';
import { PartieEnLigneService } from '../partie/partie-en-ligne.service';

const CLE_NOM = 'ludo-senegal.nom';

type Fenetre = 'RAPIDE' | 'CREER' | 'REJOINDRE';

@Component({
  selector: 'app-en-ligne',
  templateUrl: 'en-ligne.page.html',
  styleUrls: ['en-ligne.page.scss'],
  imports: [IonContent, IonIcon, IonInput, IonModal, IonToggle, IonSpinner, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnLignePage {
  /** Code du salon lu dans un lien d'invitation (/r/CODE). */
  readonly invitation = input<string>();
  readonly partie = inject(PartieEnLigneService);
  private readonly navigation = inject(NavController);
  private readonly statistiques = inject(StatistiquesService);

  readonly noms = NOMS_COULEURS;
  readonly longueurNomMax = LONGUEUR_NOM_MAX;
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
  /** Fenêtre ouverte par l'un des trois boutons ; elle se ferme quand le salon ou la recherche commence. */
  readonly fenetre = signal<Fenetre | null>(null);
  readonly titres: Record<Fenetre, string> = { RAPIDE: 'Partie en ligne', CREER: 'Créer un salon', REJOINDRE: 'Rejoindre un salon' };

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

  /** Lien d'invitation du salon, à envoyer par WhatsApp ou autre. */
  readonly lien = computed(() => {
    const code = this.salon()?.code;
    return code ? `${environment.siteUrl}/r/${code}` : '';
  });
  readonly lienWhatsapp = computed(() => {
    const message = `Viens jouer au Ludo avec moi sur SenLudo ! Touche le lien pour rejoindre mon salon : ${this.lien()}`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  });
  readonly partagePossible = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  readonly lienCopie = signal(false);

  readonly nombreHumains = computed(() => this.salon()?.joueurs.filter((j) => !j.bot).length ?? 0);
  readonly peutDemarrer = computed(() => {
    const salon = this.salon();
    if (!salon || !this.partie.suisHote()) return false;
    return this.completerAvecBots() || this.nombreHumains() >= 2;
  });

  constructor() {
    addIcons({ add, arrowBack, close, copyOutline, enterOutline, flash, logoWhatsapp, people, play, refresh, shareSocialOutline, star });
    this.partie.preparer();
    effect(() => {
      if (this.salon() || this.recherche()) this.fenetre.set(null);
    });
    // La partie a démarré : on passe sur le plateau.
    effect(() => {
      if (this.salon()?.demarre && this.partie.etat()) {
        this.navigation.navigateRoot('/partie/en-ligne');
      }
    });
  }

  ionViewWillEnter() {
    this.suivreInvitation();
    const exclusion = this.partie.exclusion();
    if (!exclusion) return;
    this.partie.exclusion.set(null);
    this.session.set(null);
    this.erreur.set(exclusion);
  }

  /** Arrivé par un lien d'invitation : entre dans le salon si le nom est connu, sinon le demande. */
  private suivreInvitation() {
    const code = this.invitation()?.trim().toUpperCase();
    if (!code || this.salon()?.code === code) return;
    this.code.set(code);
    this.statistiques.envoyer('invitation_ouverte');
    if (this.nomValide()) this.rejoindre();
    else this.fenetre.set('REJOINDRE');
  }

  ouvrirFenetre(fenetre: Fenetre) {
    this.erreur.set(null);
    this.fenetre.set(fenetre);
  }

  invitationEnvoyee(canal: 'whatsapp' | 'partage') {
    this.statistiques.envoyer('invitation_envoyee', { canal });
  }

  /** Feuille de partage du téléphone, ou copie du lien si elle n'existe pas. */
  async partager() {
    this.invitationEnvoyee('partage');
    const lien = this.lien();
    try {
      if (this.partagePossible) {
        await navigator.share({ title: 'SenLudo', text: 'Viens jouer au Ludo avec moi sur SenLudo !', url: lien });
        return;
      }
      await navigator.clipboard.writeText(lien);
      this.lienCopie.set(true);
      setTimeout(() => this.lienCopie.set(false), 2000);
    } catch {
      // Partage annulé ou impossible : le code reste affiché.
    }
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
    // Un nom enregistré avant la limite de longueur est raccourci.
    return (localStorage.getItem(CLE_NOM) ?? '').slice(0, LONGUEUR_NOM_MAX);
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
