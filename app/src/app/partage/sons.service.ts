import { Injectable, signal } from '@angular/core';

/** Sons du jeu, tous synthétisés : aucun fichier audio à charger. */
export type Son = 'DE' | 'PAS' | 'SORTIE' | 'CAPTURE' | 'ARRIVEE' | 'PERDU' | 'VICTOIRE';

const CLE_SONS = 'ludo-senegal.sons';
const VOLUME = 0.5;

@Injectable({ providedIn: 'root' })
export class SonsService {
  readonly actifs = signal(lireActifs());
  private contexte: AudioContext | null = null;

  constructor() {
    // Les navigateurs n'autorisent le son qu'après un geste : on débloque au premier toucher.
    document.addEventListener('pointerdown', () => this.preparer()?.resume().catch(() => {}), { once: true });
  }

  activer(actifs: boolean) {
    this.actifs.set(actifs);
    try {
      localStorage.setItem(CLE_SONS, actifs ? 'oui' : 'non');
    } catch {
      // Préférence non retenue, sans conséquence.
    }
    if (actifs) this.jouer('PAS');
  }

  jouer(son: Son) {
    if (!this.actifs()) return;
    const ctx = this.preparer();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    switch (son) {
      case 'DE':
        // Le dé roule : des chocs secs de plus en plus espacés.
        for (const decalage of [0, 0.08, 0.17, 0.27, 0.39, 0.53]) this.choc(ctx, t + decalage, 0.05, 2400, 0.5);
        break;
      case 'PAS':
        this.note(ctx, t, 1100, 0.05, 'triangle', 0.25);
        break;
      case 'SORTIE':
        this.note(ctx, t, 440, 0.16, 'sine', 0.5, 880);
        break;
      case 'CAPTURE':
        this.note(ctx, t, 220, 0.3, 'sine', 0.9, 55);
        this.choc(ctx, t, 0.12, 600, 0.6);
        break;
      case 'ARRIVEE':
        this.note(ctx, t, 784, 0.18, 'sine', 0.5);
        this.note(ctx, t + 0.12, 1175, 0.3, 'sine', 0.5);
        break;
      case 'PERDU':
        this.note(ctx, t, 392, 0.2, 'triangle', 0.4);
        this.note(ctx, t + 0.18, 294, 0.35, 'triangle', 0.4, 262);
        break;
      case 'VICTOIRE':
        [523, 659, 784, 1047].forEach((f, i) => this.note(ctx, t + i * 0.13, f, i === 3 ? 0.6 : 0.16, 'triangle', 0.5));
        break;
    }
  }

  private preparer(): AudioContext | null {
    if (this.contexte) return this.contexte;
    const Contexte = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Contexte) return null;
    this.contexte = new Contexte();
    return this.contexte;
  }

  /** Note avec une attaque rapide et une chute douce, éventuellement glissée vers `vers`. */
  private note(ctx: AudioContext, debut: number, frequence: number, duree: number, forme: OscillatorType, volume: number, vers?: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = forme;
    osc.frequency.setValueAtTime(frequence, debut);
    if (vers) osc.frequency.exponentialRampToValueAtTime(vers, debut + duree);
    gain.gain.setValueAtTime(0.0001, debut);
    gain.gain.exponentialRampToValueAtTime(volume * VOLUME, debut + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
    osc.connect(gain).connect(ctx.destination);
    osc.start(debut);
    osc.stop(debut + duree + 0.02);
  }

  /** Bruit bref et filtré : choc du dé sur la table, impact d'une capture. */
  private choc(ctx: AudioContext, debut: number, duree: number, frequence: number, volume: number) {
    const tampon = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duree), ctx.sampleRate);
    const donnees = tampon.getChannelData(0);
    for (let i = 0; i < donnees.length; i++) donnees[i] = (Math.random() * 2 - 1) * (1 - i / donnees.length) ** 2;
    const source = ctx.createBufferSource();
    const filtre = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = tampon;
    filtre.type = 'bandpass';
    filtre.frequency.value = frequence;
    gain.gain.value = volume * VOLUME;
    source.connect(filtre).connect(gain).connect(ctx.destination);
    source.start(debut);
  }
}

function lireActifs(): boolean {
  try {
    return localStorage.getItem(CLE_SONS) !== 'non';
  } catch {
    return true;
  }
}
