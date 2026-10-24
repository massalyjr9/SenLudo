import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'accueil',
    loadComponent: () => import('./accueil/accueil.page').then((m) => m.AccueilPage),
  },
  {
    path: 'partie/:mode',
    loadComponent: () => import('./partie/partie.page').then((m) => m.PartiePage),
  },
  {
    path: 'en-ligne',
    loadComponent: () => import('./en-ligne/en-ligne.page').then((m) => m.EnLignePage),
  },
  {
    // Lien d'invitation envoyé par WhatsApp : ouvre l'écran en ligne et entre dans le salon.
    path: 'r/:invitation',
    loadComponent: () => import('./en-ligne/en-ligne.page').then((m) => m.EnLignePage),
  },
  {
    path: 'regles',
    loadComponent: () => import('./regles/regles.page').then((m) => m.ReglesPage),
  },
  {
    path: '',
    redirectTo: 'accueil',
    pathMatch: 'full',
  },
];
