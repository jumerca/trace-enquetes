// Ambiance sonore procédurale (Web Audio, aucun fichier) : oiseaux, vent, eau, grillons, impacts de balle,
// putts, tondeuses, voitures, conversations lointaines, applaudissements. Chaque catégorie se règle séparément.
export type SoundCat = 'nature' | 'golf' | 'vehicles' | 'voices' | 'crowd' | 'ui';
export const SOUND_LABEL: Record<SoundCat, string> = { nature: 'Nature (oiseaux, vent, eau)', golf: 'Golf (impacts, putts)', vehicles: 'Véhicules et tondeuses', voices: 'Conversations', crowd: 'Spectateurs', ui: 'Interface' };

export interface AmbientParams { zoom: number; water: number; people: number; mowers: number; cars: number; wind: number; day: number; summer: number; rain: number }

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  cats = {} as Record<SoundCat, GainNode>;
  vol: Record<SoundCat, number> = { nature: 0.8, golf: 0.9, vehicles: 0.6, voices: 0.5, crowd: 0.8, ui: 0.5 };
  masterVol = 0.7;
  private noise: AudioBuffer | null = null;
  private loops: { wind?: GainNode; windF?: BiquadFilterNode; water?: GainNode; mower?: GainNode; mowerO?: OscillatorNode; murmur?: GainNode; rain?: GainNode; car?: GainNode } = {};
  private nextBird = 0;
  private nextCricket = 0;

  constructor() {
    try { const v = JSON.parse(localStorage.getItem('grm-audio') ?? 'null'); if (v) { this.vol = { ...this.vol, ...v.vol }; this.masterVol = v.master ?? 0.7; } } catch { /* stockage indisponible */ }
  }

  /** à appeler sur un geste utilisateur (politique d'autoplay) */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.masterVol; this.master.connect(ctx.destination);
    for (const k of Object.keys(this.vol) as SoundCat[]) { const g = ctx.createGain(); g.gain.value = this.vol[k]; g.connect(this.master); this.cats[k] = g; }
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.02) * 0.9; }
    this.noise = buf;
    this.loops.wind = this.loopNoise('nature', 'lowpass', 500, 0);
    this.loops.windF = (this.loops.wind as GainNode & { f?: BiquadFilterNode }).f;
    this.loops.water = this.loopNoise('nature', 'bandpass', 1300, 0, 0.6);
    this.loops.rain = this.loopNoise('nature', 'highpass', 2500, 0);
    this.loops.murmur = this.loopNoise('voices', 'bandpass', 650, 0, 2.2);
    this.loops.car = this.loopNoise('vehicles', 'lowpass', 220, 0);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 74;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(f).connect(g).connect(this.cats.vehicles); o.start();
    this.loops.mower = g; this.loops.mowerO = o;
  }

  private loopNoise(cat: SoundCat, type: BiquadFilterType, freq: number, gain: number, q = 0.7) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain() as GainNode & { f?: BiquadFilterNode }; g.gain.value = gain; g.f = f;
    src.connect(f).connect(g).connect(this.cats[cat]); src.start();
    return g;
  }

  setVolume(cat: SoundCat | 'master', v: number) {
    if (cat === 'master') { this.masterVol = v; if (this.master) this.master.gain.value = v; }
    else { this.vol[cat] = v; if (this.cats[cat]) this.cats[cat].gain.value = v; }
    try { localStorage.setItem('grm-audio', JSON.stringify({ vol: this.vol, master: this.masterVol })); } catch { /* */ }
  }

  /** mise à jour continue de l'ambiance selon ce que la caméra voit */
  ambient(p: AmbientParams) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const near = Math.max(0, Math.min(1, 1 - (p.zoom - 20) / 700));
    const set = (g: GainNode | undefined, v: number) => g?.gain.setTargetAtTime(v, t, 0.6);
    set(this.loops.wind, 0.05 + Math.min(1, p.wind / 12) * 0.3 * (0.5 + 0.5 * (1 - near)));
    this.loops.windF?.frequency.setTargetAtTime(300 + p.wind * 60, t, 1);
    set(this.loops.water, p.water * 0.22 * near);
    set(this.loops.rain, p.rain * 0.28);
    set(this.loops.murmur, Math.min(1, p.people / 25) * 0.16 * near * p.day);
    set(this.loops.mower, Math.min(1, p.mowers) * 0.06 * near);
    set(this.loops.car, Math.min(1, p.cars / 4) * 0.12 * near);
    // oiseaux le jour (surtout au printemps et en été), grillons les nuits d'été
    if (t > this.nextBird && p.day > 0.3 && p.rain < 0.3) { this.bird(near); this.nextBird = t + 0.6 + Math.random() * (5 - p.summer * 3); }
    if (t > this.nextCricket && p.day < 0.2 && p.summer > 0.5) { this.cricket(); this.nextCricket = t + 0.25 + Math.random() * 0.6; }
  }

  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private bird(near: number) {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 5), base = 2200 + Math.random() * 2600;
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.cats.nature);
    for (let k = 0; k < notes; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      const st = t + k * (0.09 + Math.random() * 0.08);
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), st);
      o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.8), st + 0.08);
      this.env(g, st, 0.01, 0.05 * (0.4 + near * 0.6), 0.09);
      o.connect(g).connect(pan); o.start(st); o.stop(st + 0.2);
    }
  }

  private cricket() {
    const ctx = this.ctx!; const t = ctx.currentTime;
    for (let k = 0; k < 3; k++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 4300 + Math.random() * 300; this.env(g, t + k * 0.05, 0.005, 0.015, 0.03); o.connect(g).connect(this.cats.nature); o.start(t + k * 0.05); o.stop(t + k * 0.05 + 0.06); }
  }

  /** impact de club : bois/fer (sec), approche (mat), putt (doux), balle au trou */
  hit(kind: 'drive' | 'iron' | 'chip' | 'bunker' | 'putt' | 'cup', vol = 1) {
    const ctx = this.ctx; if (!ctx || vol <= 0.02) return;
    const t = ctx.currentTime;
    if (kind === 'cup') {
      for (let k = 0; k < 3; k++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 1800 - k * 300; this.env(g, t + k * 0.07, 0.002, 0.08 * vol, 0.06); o.connect(g).connect(this.cats.golf); o.start(t + k * 0.07); o.stop(t + k * 0.07 + 0.1); }
      return;
    }
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.value = kind === 'drive' ? 3200 : kind === 'iron' ? 2600 : kind === 'putt' ? 1500 : kind === 'bunker' ? 900 : 2000; f.Q.value = kind === 'bunker' ? 0.6 : 3;
    const g = ctx.createGain();
    this.env(g, t, 0.001, (kind === 'putt' ? 0.25 : 0.7) * vol, kind === 'bunker' ? 0.3 : 0.07);
    src.connect(f).connect(g).connect(this.cats.golf); src.start(t, Math.random()); src.stop(t + 0.4);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = kind === 'putt' ? 900 : 1500; this.env(og, t, 0.001, 0.12 * vol, 0.05);
    o.connect(og).connect(this.cats.golf); o.start(t); o.stop(t + 0.1);
  }

  applause(vol = 1, dur = 3) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const n = Math.round(30 * dur);
    for (let k = 0; k < n; k++) {
      const st = t + Math.random() * dur * (Math.random() < 0.7 ? 0.6 : 1);
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1200 + Math.random() * 1800; f.Q.value = 1.5;
      const g = ctx.createGain(); this.env(g, st, 0.002, 0.05 * vol, 0.04);
      src.connect(f).connect(g).connect(this.cats.crowd); src.start(st, Math.random() * 1.5); src.stop(st + 0.08);
    }
  }

  click() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; this.env(g, t, 0.002, 0.05, 0.05); o.connect(g).connect(this.cats.ui); o.start(t); o.stop(t + 0.08);
  }
}

export const audio = new AudioEngine();
