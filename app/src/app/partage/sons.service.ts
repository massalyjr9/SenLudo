import { Injectable, signal } from '@angular/core';

/** Sons du jeu, tous synthétisés : aucun fichier audio à charger, aucun droit d'auteur. */
export type Son = 'DE' | 'PAS' | 'SORTIE' | 'CAPTURE' | 'ARRIVEE' | 'PERDU' | 'VICTOIRE';

const CLE_EFFETS = 'ludo-senegal.volume-effets';
const CLE_MUSIQUE = 'ludo-senegal.volume-musique';
/** Ancien réglage « sons coupés » : on le respecte au premier lancement. */
const CLE_ANCIENNE = 'ludo-senegal.sons';

/** Musique : gamme pentatonique de la mineur, façon kora, sur un rythme de djembé. */
const TEMPO = 96;
const DOUBLE = 60 / TEMPO / 2;
const ACCORDS = [220, 196, 174.6, 196]; // La, Sol, Fa, Sol : une basse par mesure
const MELODIE = [
  [440, 0, 523, 659, 0, 587, 523, 0],
  [392, 0, 494, 587, 0, 523, 494, 392],
  [349, 0, 440, 523, 0, 659, 587, 523],
  [392, 494, 0, 587, 659, 0, 587, 494],
];
// Djembé : B grave, T ton, S claqué, sur 8 doubles croches.
const RYTHME = ['B', '', 'S', 'T', 'B', 'T', 'S', ''];

@Injectable({ providedIn: 'root' })
export class SonsService {
  /** 0 à 1 ; 0 coupe les bruitages. */
  readonly volumeEffets = signal(lireVolume(CLE_EFFETS, 0.8));
  /** 0 à 1 ; 0 coupe la musique. */
  readonly volumeMusique = signal(lireVolume(CLE_MUSIQUE, 0.35));

  private contexte: AudioContext | null = null;
  private gainEffets: GainNode | null = null;
  private gainMusique: GainNode | null = null;
  private minuteurMusique: ReturnType<typeof setInterval> | null = null;
  private prochainPas = 0;
  private numeroPas = 0;

  constructor() {
    // Les navigateurs n'autorisent le son qu'après un geste : on débloque au premier toucher.
    document.addEventListener(
      'pointerdown',
      () => this.preparer()?.resume().then(() => this.suivreMusique()).catch(() => {}),
      { once: true },
    );
    // Application en arrière-plan : la musique se tait.
    document.addEventListener('visibilitychange', () => {
      const ctx = this.contexte;
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else ctx.resume().then(() => this.suivreMusique()).catch(() => {});
    });
  }

  reglerEffets(volume: number) {
    this.volumeEffets.set(volume);
    ecrire(CLE_EFFETS, volume);
    if (this.gainEffets) this.gainEffets.gain.value = volume;
  }

  reglerMusique(volume: number) {
    this.volumeMusique.set(volume);
    ecrire(CLE_MUSIQUE, volume);
    if (this.gainMusique) this.gainMusique.gain.value = volume * 0.5;
    this.suivreMusique();
  }

  jouer(son: Son) {
    if (this.volumeEffets() === 0) return;
    const ctx = this.preparer();
    const sortie = this.gainEffets;
    if (!ctx || !sortie || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    switch (son) {
      case 'DE':
        // Le dé roule : des chocs secs de plus en plus espacés.
        for (const decalage of [0, 0.08, 0.17, 0.27, 0.39, 0.53]) this.choc(sortie, t + decalage, 0.05, 2400, 0.5);
        break;
      case 'PAS':
        // Petit « toc » de bois à chaque case.
        this.note(sortie, t, 900, 0.06, 'triangle', 0.3, 600);
        this.choc(sortie, t, 0.025, 1800, 0.15);
        break;
      case 'SORTIE':
        this.note(sortie, t, 440, 0.16, 'sine', 0.5, 880);
        break;
      case 'CAPTURE':
        this.note(sortie, t, 220, 0.3, 'sine', 0.9, 55);
        this.choc(sortie, t, 0.12, 600, 0.6);
        break;
      case 'ARRIVEE':
        this.note(sortie, t, 784, 0.18, 'sine', 0.5);
        this.note(sortie, t + 0.12, 1175, 0.3, 'sine', 0.5);
        break;
      case 'PERDU':
        this.note(sortie, t, 392, 0.2, 'triangle', 0.4);
        this.note(sortie, t + 0.18, 294, 0.35, 'triangle', 0.4, 262);
        break;
      case 'VICTOIRE':
        [523, 659, 784, 1047].forEach((f, i) => this.note(sortie, t + i * 0.13, f, i === 3 ? 0.6 : 0.16, 'triangle', 0.5));
        break;
    }
  }

  private preparer(): AudioContext | null {
    if (this.contexte) return this.contexte;
    const Contexte = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Contexte) return null;
    const ctx = new Contexte();
    this.gainEffets = ctx.createGain();
    this.gainEffets.gain.value = this.volumeEffets();
    this.gainEffets.connect(ctx.destination);
    this.gainMusique = ctx.createGain();
    this.gainMusique.gain.value = this.volumeMusique() * 0.5;
    this.gainMusique.connect(ctx.destination);
    this.contexte = ctx;
    return ctx;
  }

  /** Lance ou arrête la boucle musicale selon le volume choisi. */
  private suivreMusique() {
    const ctx = this.contexte;
    const doitJouer = !!ctx && ctx.state === 'running' && this.volumeMusique() > 0;
    if (doitJouer && !this.minuteurMusique) {
      this.prochainPas = ctx.currentTime + 0.1;
      // Les notes sont programmées un peu à l'avance : la musique reste régulière même si l'écran est chargé.
      this.minuteurMusique = setInterval(() => this.programmerMusique(), 100);
    } else if (!doitJouer && this.minuteurMusique) {
      clearInterval(this.minuteurMusique);
      this.minuteurMusique = null;
    }
  }

  private programmerMusique() {
    const ctx = this.contexte;
    const sortie = this.gainMusique;
    if (!ctx || !sortie) return;
    if (ctx.state !== 'running') {
      this.suivreMusique();
      return;
    }
    while (this.prochainPas < ctx.currentTime + 0.4) {
      const t = this.prochainPas;
      const mesure = Math.floor(this.numeroPas / 8) % 4;
      const pas = this.numeroPas % 8;
      if (pas === 0) this.note(sortie, t, ACCORDS[mesure] / 2, DOUBLE * 7, 'sine', 0.55);
      const frequence = MELODIE[mesure][pas];
      if (frequence) this.kora(sortie, t, frequence);
      const frappe = RYTHME[pas];
      if (frappe === 'B') this.note(sortie, t, 110, 0.18, 'sine', 0.6, 55);
      if (frappe === 'T') this.choc(sortie, t, 0.08, 420, 0.35);
      if (frappe === 'S') this.choc(sortie, t, 0.05, 2600, 0.3);
      this.prochainPas += DOUBLE;
      this.numeroPas = (this.numeroPas + 1) % 32;
    }
  }

  /** Corde pincée : attaque nette, une octave douce au-dessus, longue chute. */
  private kora(sortie: AudioNode, debut: number, frequence: number) {
    this.note(sortie, debut, frequence, 0.7, 'triangle', 0.32);
    this.note(sortie, debut, frequence * 2, 0.25, 'sine', 0.1);
  }

  /** Note avec une attaque rapide et une chute douce, éventuellement glissée vers `vers`. */
  private note(sortie: AudioNode, debut: number, frequence: number, duree: number, forme: OscillatorType, volume: number, vers?: number) {
    const ctx = sortie.context;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = forme;
    osc.frequency.setValueAtTime(frequence, debut);
    if (vers) osc.frequency.exponentialRampToValueAtTime(vers, debut + duree);
    gain.gain.setValueAtTime(0.0001, debut);
    gain.gain.exponentialRampToValueAtTime(volume * 0.5, debut + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
    osc.connect(gain).connect(sortie);
    osc.start(debut);
    osc.stop(debut + duree + 0.02);
  }

  /** Bruit bref et filtré : choc du dé sur la table, peau du djembé, impact d'une capture. */
  private choc(sortie: AudioNode, debut: number, duree: number, frequence: number, volume: number) {
    const ctx = sortie.context;
    const tampon = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duree), ctx.sampleRate);
    const donnees = tampon.getChannelData(0);
    for (let i = 0; i < donnees.length; i++) donnees[i] = (Math.random() * 2 - 1) * (1 - i / donnees.length) ** 2;
    const source = ctx.createBufferSource();
    const filtre = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = tampon;
    filtre.type = 'bandpass';
    filtre.frequency.value = frequence;
    gain.gain.value = volume * 0.5;
    source.connect(filtre).connect(gain).connect(sortie);
    source.start(debut);
  }
}

function lireVolume(cle: string, defaut: number): number {
  try {
    if (localStorage.getItem(CLE_ANCIENNE) === 'non' && localStorage.getItem(cle) === null) return 0;
    const valeur = Number(localStorage.getItem(cle));
    return localStorage.getItem(cle) !== null && valeur >= 0 && valeur <= 1 ? valeur : defaut;
  } catch {
    return defaut;
  }
}

function ecrire(cle: string, valeur: number) {
  try {
    localStorage.setItem(cle, String(valeur));
  } catch {
    // Préférence non retenue, sans conséquence.
  }
}
