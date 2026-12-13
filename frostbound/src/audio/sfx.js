// Εφέ ήχου του Frostbound, όλα συνθεσμένα με κώδικα (Web Audio).
// Κάθε εφέ: (E, t, vol, pitch) → διάρκεια σε δευτερόλεπτα.
// E = { ctx, noise, out, send } (out: bus εφέ, send: reverb).

import { filt, chain, noiseSrc } from './dsp.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------ δομικά στοιχεία
function amp(E, t, peak, attack, release, dest = E.out) {
  const g = E.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  g.connect(dest);
  return g;
}

/** Θόρυβος μέσα από φίλτρο με σάρωση συχνότητας. */
function noise(E, t, { dur, type = 'lowpass', f0 = 1000, f1 = f0, q = 0.8, vol = 1, attack = 0.005, rate = 1, send = 0, dest }) {
  const src = noiseSrc(E.ctx, E.noise, t, dur + attack, rate);
  const f = filt(E.ctx, type, f0, q);
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + dur);
  const g = amp(E, t, vol, attack, dur, dest || E.out);
  chain(src, f, g);
  if (send) { const s = E.ctx.createGain(); s.gain.value = send; g.connect(s).connect(E.send); }
  return g;
}

/** Ταλαντωτής με γλίστρημα συχνότητας. */
function tone(E, t, { dur, type = 'sine', f0 = 440, f1 = f0, vol = 0.5, attack = 0.005, send = 0, detune = 0, dest, lp }) {
  const o = E.ctx.createOscillator();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + attack + dur);
  const g = amp(E, t, vol, attack, dur, dest || E.out);
  if (lp) { const f = filt(E.ctx, 'lowpass', lp, 0.8); o.connect(f).connect(g); } else o.connect(g);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
  if (send) { const s = E.ctx.createGain(); s.gain.value = send; g.connect(s).connect(E.send); }
  return o;
}

/** Φωνή (γρύλισμα/κραυγή): πριονωτός + θόρυβος μέσα από formant φίλτρα. */
const VOWELS = { a: [800, 1150, 2900], e: [400, 1700, 2600], o: [450, 800, 2830], u: [350, 600, 2700] };
function voice(E, t, { dur, f0, f1, vowel = 'a', vowel2, vol = 0.6, rasp = 0.5, attack = 0.02, send = 0.3, dist = 0 }) {
  const { ctx } = E;
  const bus = ctx.createGain();
  bus.gain.value = 1;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  // vibrato / τρεμούλιασμα
  const vib = ctx.createOscillator(); vib.frequency.value = rnd(5, 8);
  const vg = ctx.createGain(); vg.gain.value = f0 * 0.03;
  vib.connect(vg).connect(o.frequency);
  o.connect(bus);
  const n = noiseSrc(ctx, E.noise, t, dur + attack);
  const ng = ctx.createGain(); ng.gain.value = rasp;
  n.connect(ng).connect(bus);
  let src = bus;
  if (dist) {
    const sh = ctx.createWaveShaper();
    const c = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; c[i] = Math.tanh(x * dist); }
    sh.curve = c;
    bus.connect(sh);
    src = sh;
  }
  const g = amp(E, t, vol, attack, dur);
  const fs = VOWELS[vowel];
  const fe = VOWELS[vowel2 || vowel];
  fs.forEach((fr, i) => {
    const bp = filt(ctx, 'bandpass', fr, 6 + i * 2);
    bp.frequency.setValueAtTime(fr, t);
    bp.frequency.linearRampToValueAtTime(fe[i], t + dur);
    const fg = ctx.createGain(); fg.gain.value = [1, 0.6, 0.3][i] * 3;
    src.connect(bp).connect(fg).connect(g);
  });
  if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(E.send); }
  o.start(t); vib.start(t);
  o.stop(t + dur + attack + 0.05); vib.stop(t + dur + attack + 0.05);
}

function thump(E, t, f0, f1, dur, vol) { return tone(E, t, { f0, f1, dur, vol, type: 'sine', attack: 0.002 }); }

function crackles(E, t, count, span, vol = 0.3) {
  for (let i = 0; i < count; i++) {
    const tt = t + Math.random() * span;
    noise(E, tt, { dur: rnd(0.004, 0.02), type: 'highpass', f0: rnd(1500, 5000), vol: vol * rnd(0.3, 1), attack: 0.001 });
  }
}

function metalRing(E, t, base, dur, vol) {
  [1, 1.47, 2.09, 2.76, 3.52].forEach((r, i) => tone(E, t, { f0: base * r, dur: dur * (1 - i * 0.12), vol: vol / (i + 1.5), attack: 0.001, send: 0.3 }));
}

// ------------------------------------------------------------ τα εφέ
export const SFX = {
  step_snow(E, t, v, p) {
    const f = rnd(700, 1100) * p;
    noise(E, t, { dur: 0.06, type: 'lowpass', f0: f, f1: f * 0.5, vol: 0.35 * v, attack: 0.008 });
    noise(E, t + 0.025, { dur: 0.08, type: 'bandpass', f0: f * 1.8, q: 1.5, vol: 0.22 * v, attack: 0.005 });
    thump(E, t, 90 * p, 50, 0.07, 0.25 * v);
    return 0.15;
  },
  jump(E, t, v, p) {
    noise(E, t, { dur: 0.12, type: 'lowpass', f0: 800 * p, f1: 400, vol: 0.3 * v, attack: 0.01 });
    voice(E, t, { dur: 0.15, f0: 120 * p, f1: 105 * p, vowel: 'u', vol: 0.25 * v, rasp: 0.8, send: 0 });
    return 0.2;
  },
  land(E, t, v, p) {
    thump(E, t, 110 * p, 38, 0.18, 0.7 * v);
    noise(E, t, { dur: 0.22, type: 'lowpass', f0: 1200 * p, f1: 300, vol: 0.45 * v, attack: 0.004 });
    return 0.3;
  },
  roll(E, t, v, p) {
    noise(E, t, { dur: 0.42, type: 'bandpass', f0: 400 * p, f1: 1300 * p, q: 1.2, vol: 0.4 * v, attack: 0.05 });
    thump(E, t + 0.12, 80, 40, 0.12, 0.35 * v);
    thump(E, t + 0.3, 70, 40, 0.12, 0.3 * v);
    return 0.5;
  },
  swing_light(E, t, v, p) {
    noise(E, t, { dur: 0.16, type: 'bandpass', f0: 600 * p, f1: 2800 * p, q: 2.5, vol: 1.1 * v, attack: 0.03 });
    return 0.22;
  },
  swing_heavy(E, t, v, p) {
    noise(E, t, { dur: 0.32, type: 'bandpass', f0: 250 * p, f1: 1500 * p, q: 2, vol: 1.4 * v, attack: 0.08 });
    noise(E, t, { dur: 0.3, type: 'lowpass', f0: 300 * p, f1: 120, vol: 0.4 * v, attack: 0.08 });
    return 0.45;
  },
  hit_punch(E, t, v, p) {
    thump(E, t, 150 * p, 45, 0.12, 0.65 * v);
    noise(E, t, { dur: 0.06, type: 'lowpass', f0: 2500 * p, f1: 600, vol: 0.7 * v, attack: 0.001 });
    return 0.2;
  },
  hit_blade(E, t, v, p) {
    noise(E, t, { dur: 0.09, type: 'highpass', f0: 2500 * p, vol: 0.6 * v, attack: 0.001 });
    noise(E, t, { dur: 0.12, type: 'lowpass', f0: 1200, f1: 300, vol: 0.5 * v, attack: 0.001 });
    metalRing(E, t, 1150 * p * rnd(0.95, 1.05), 0.45, 0.35 * v);
    thump(E, t, 120, 50, 0.1, 0.5 * v);
    return 0.5;
  },
  hit_wood(E, t, v, p) {
    noise(E, t, { dur: 0.07, type: 'bandpass', f0: 900 * p, q: 4, vol: 0.9 * v, attack: 0.001 });
    tone(E, t, { type: 'triangle', f0: 330 * p, f1: 250 * p, dur: 0.12, vol: 0.5 * v, attack: 0.001 });
    thump(E, t, 130, 55, 0.1, 0.5 * v);
    return 0.2;
  },
  torch_whoosh(E, t, v, p) {
    noise(E, t, { dur: 0.4, type: 'bandpass', f0: 280 * p, f1: 1000 * p, q: 1.2, vol: 1.0 * v, attack: 0.06 });
    noise(E, t, { dur: 0.5, type: 'lowpass', f0: 500 * p, f1: 200, vol: 0.4 * v, attack: 0.08, rate: 0.6 });
    crackles(E, t + 0.1, 4, 0.4, 0.25 * v);
    return 0.6;
  },
  ignite(E, t, v, p) {
    noise(E, t, { dur: 0.35, type: 'lowpass', f0: 180 * p, f1: 3500 * p, q: 1.5, vol: 0.8 * v, attack: 0.04 });
    noise(E, t + 0.3, { dur: 1.3, type: 'lowpass', f0: 1800, f1: 400, vol: 0.55 * v, attack: 0.05, rate: 0.7, send: 0.3 });
    tone(E, t, { f0: 50, f1: 70, dur: 0.9, vol: 0.5 * v, attack: 0.2 });
    crackles(E, t + 0.2, 14, 1.4, 0.35 * v);
    return 1.7;
  },
  temple_collapse(E, t, v, p) {
    noise(E, t, { dur: 3.0, type: 'lowpass', f0: 220 * p, f1: 60, q: 1, vol: 0.9 * v, attack: 0.1, rate: 0.5, send: 0.5 });
    for (let i = 0; i < 6; i++) {
      const tt = t + rnd(0, 1.8);
      thump(E, tt, rnd(70, 110) * p, 30, rnd(0.3, 0.6), rnd(0.5, 0.9) * v);
      noise(E, tt, { dur: 0.25, type: 'bandpass', f0: rnd(400, 900), q: 1, vol: 0.4 * v, attack: 0.003 });
    }
    metalRing(E, t + 0.4, 320 * p, 1.6, 0.25 * v); // το σιδερένιο κλουβί
    crackles(E, t, 30, 2.8, 0.3 * v);
    return 3.2;
  },
  spirit_release(E, t, v, p) {
    // ο ουρανός «αναστενάζει» μια συγχορδία: χορωδία από formants σε D–A–D–F–A
    const notes = [146.83, 220, 293.66, 349.23, 440, 587.33];
    notes.forEach((f, i) => {
      const o = E.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * p; o.detune.value = rnd(-8, 8);
      const o2 = E.ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * p; o2.detune.value = rnd(-14, 14);
      const g = E.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.06 * v, t + 0.8 + i * 0.12);
      g.gain.setTargetAtTime(0.0001, t + 2.2, 0.7);
      g.connect(E.out);
      const s = E.ctx.createGain(); s.gain.value = 1.2; g.connect(s).connect(E.send);
      [800, 1150].forEach((fr) => { const bp = filt(E.ctx, 'bandpass', fr, 5); o.connect(bp).connect(g); o2.connect(bp); });
      o.start(t); o2.start(t); o.stop(t + 4.6); o2.stop(t + 4.6);
    });
    tone(E, t, { type: 'sine', f0: 600 * p, f1: 2400 * p, dur: 2.5, vol: 0.12 * v, attack: 0.4, send: 1 });
    tone(E, t + 0.3, { type: 'sine', f0: 1200 * p, f1: 4000 * p, dur: 2.2, vol: 0.06 * v, attack: 0.4, send: 1 });
    noise(E, t, { dur: 2.5, type: 'bandpass', f0: 3000, f1: 8000, q: 3, vol: 0.12 * v, attack: 0.5, send: 0.8 });
    return 4.6;
  },
  pickup(E, t, v, p) {
    tone(E, t, { type: 'triangle', f0: 587 * p, dur: 0.12, vol: 0.3 * v, send: 0.4 });
    tone(E, t + 0.08, { type: 'triangle', f0: 880 * p, dur: 0.3, vol: 0.3 * v, send: 0.5 });
    noise(E, t, { dur: 0.08, type: 'highpass', f0: 4000, vol: 0.15 * v });
    return 0.45;
  },
  weapon_switch(E, t, v, p) {
    noise(E, t, { dur: 0.18, type: 'highpass', f0: 3000 * p, f1: 6000 * p, vol: 0.35 * v, attack: 0.02 });
    metalRing(E, t + 0.05, 1800 * p, 0.3, 0.15 * v);
    return 0.4;
  },
  alarm_up(E, t, v, p) {
    // πολεμικό κέρας του Τάγματος
    [73.42, 110, 146.83].forEach((f, i) => tone(E, t, { type: 'sawtooth', f0: f * 0.94 * p, f1: f * p, dur: 1.2, vol: (0.28 - i * 0.06) * v, attack: 0.35, lp: 900, send: 0.7 }));
    thump(E, t, 60, 40, 0.8, 0.5 * v);
    return 1.7;
  },
  alarm_down(E, t, v, p) {
    [110, 164.8].forEach((f, i) => tone(E, t, { type: 'sawtooth', f0: f * p, f1: f * 0.8 * p, dur: 0.9, vol: (0.2 - i * 0.06) * v, attack: 0.15, lp: 600, send: 0.7 }));
    return 1.1;
  },
  guard_alert(E, t, v, p) {
    voice(E, t, { dur: 0.45, f0: 170 * p, f1: 230 * p, vowel: 'e', vowel2: 'a', vol: 0.55 * v, rasp: 0.4, dist: 3 });
    return 0.5;
  },
  guard_hurt(E, t, v, p) {
    voice(E, t, { dur: 0.22, f0: 160 * p, f1: 110 * p, vowel: 'u', vowel2: 'a', vol: 0.5 * v, rasp: 0.6 });
    return 0.3;
  },
  guard_death(E, t, v, p) {
    voice(E, t, { dur: 1.0, f0: 170 * p, f1: 65 * p, vowel: 'a', vowel2: 'o', vol: 0.55 * v, rasp: 0.6, dist: 2 });
    thump(E, t + 0.8, 90, 40, 0.25, 0.5 * v);
    return 1.2;
  },
  player_hurt(E, t, v, p) {
    voice(E, t, { dur: 0.25, f0: 115 * p, f1: 85 * p, vowel: 'u', vowel2: 'a', vol: 0.55 * v, rasp: 0.8, dist: 3 });
    return 0.3;
  },
  player_death(E, t, v, p) {
    // black metal κραυγή που σβήνει
    voice(E, t, { dur: 1.4, f0: 210 * p, f1: 80 * p, vowel: 'e', vowel2: 'u', vol: 0.6 * v, rasp: 1.4, dist: 6, send: 0.7 });
    thump(E, t + 1.0, 80, 35, 0.3, 0.6 * v);
    return 1.6;
  },
  van_door(E, t, v, p) {
    thump(E, t, 80 * p, 45, 0.15, 0.7 * v);
    noise(E, t, { dur: 0.12, type: 'bandpass', f0: 450 * p, q: 1.5, vol: 0.6 * v, attack: 0.002 });
    noise(E, t + 0.07, { dur: 0.03, type: 'highpass', f0: 3000, vol: 0.4 * v, attack: 0.001 });
    metalRing(E, t, 600 * p, 0.2, 0.08 * v);
    return 0.35;
  },
  van_horn(E, t, v, p) {
    [370, 466].forEach((f) => tone(E, t, { type: 'square', f0: f * p, dur: 0.6, vol: 0.18 * v, attack: 0.01, lp: 2200, send: 0.3 }));
    return 0.7;
  },
  van_impact(E, t, v, p) {
    thump(E, t, 70 * p, 28, 0.4, 1.0 * v);
    noise(E, t, { dur: 0.4, type: 'lowpass', f0: 1800 * p, f1: 200, vol: 0.8 * v, attack: 0.002 });
    metalRing(E, t, 420 * p, 0.5, 0.25 * v);
    crackles(E, t, 6, 0.3, 0.3 * v);
    return 0.6;
  },
  gate_open(E, t, v, p) {
    const g = noise(E, t, { dur: 2.6, type: 'lowpass', f0: 320 * p, f1: 160, q: 2, vol: 0.7 * v, attack: 0.2, rate: 0.4, send: 0.5 });
    const lfo = E.ctx.createOscillator(); lfo.frequency.value = 11;
    const lg = E.ctx.createGain(); lg.gain.value = 0.25 * v;
    lfo.connect(lg).connect(g.gain); lfo.start(t); lfo.stop(t + 2.9);
    tone(E, t, { type: 'sawtooth', f0: 48 * p, f1: 40 * p, dur: 2.4, vol: 0.2 * v, attack: 0.3, lp: 300 });
    thump(E, t + 2.4, 70, 30, 0.6, 0.8 * v);
    return 3.1;
  },
  rival_scream(E, t, v, p) {
    voice(E, t, { dur: 1.3, f0: 290 * p, f1: 200 * p, vowel: 'e', vowel2: 'a', vol: 0.75 * v, rasp: 1.6, dist: 8, attack: 0.08, send: 0.8 });
    voice(E, t, { dur: 1.3, f0: 145 * p, f1: 100 * p, vowel: 'a', vowel2: 'o', vol: 0.45 * v, rasp: 1.0, dist: 5, attack: 0.08, send: 0.5 });
    return 1.5;
  },
  rival_leap(E, t, v, p) {
    voice(E, t, { dur: 0.3, f0: 120 * p, f1: 160 * p, vowel: 'u', vowel2: 'a', vol: 0.45 * v, rasp: 1, dist: 4 });
    noise(E, t + 0.1, { dur: 0.6, type: 'bandpass', f0: 250, f1: 1200, q: 1.5, vol: 0.6 * v, attack: 0.1 });
    return 0.8;
  },
  rival_slam(E, t, v, p) {
    thump(E, t, 60 * p, 24, 0.7, 1.1 * v);
    noise(E, t, { dur: 0.7, type: 'lowpass', f0: 1000 * p, f1: 120, vol: 0.9 * v, attack: 0.002, send: 0.5 });
    metalRing(E, t, 260 * p, 0.8, 0.2 * v);
    crackles(E, t, 12, 0.8, 0.35 * v);
    return 0.9;
  },
  rival_hurt(E, t, v, p) {
    voice(E, t, { dur: 0.3, f0: 105 * p, f1: 80 * p, vowel: 'a', vowel2: 'u', vol: 0.6 * v, rasp: 1.2, dist: 5 });
    return 0.35;
  },
  rival_death(E, t, v, p) {
    voice(E, t, { dur: 2.6, f0: 260 * p, f1: 55 * p, vowel: 'e', vowel2: 'o', vol: 0.75 * v, rasp: 1.6, dist: 8, attack: 0.05, send: 1 });
    thump(E, t + 2.2, 70, 30, 0.6, 0.9 * v);
    return 3.0;
  },
  ui_click(E, t, v, p) {
    tone(E, t, { type: 'square', f0: 1700 * p, f1: 1500 * p, dur: 0.03, vol: 0.12 * v, attack: 0.001 });
    noise(E, t, { dur: 0.02, type: 'highpass', f0: 4000, vol: 0.1 * v, attack: 0.001 });
    return 0.06;
  },
  ui_back(E, t, v, p) {
    tone(E, t, { type: 'square', f0: 900 * p, f1: 600 * p, dur: 0.06, vol: 0.12 * v, attack: 0.001 });
    return 0.09;
  },
};

// ------------------------------------------------------------ βρόχοι
export function engineLoop(E) {
  const { ctx } = E;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 18;
  const o3 = ctx.createOscillator(); o3.type = 'square';
  const chug = ctx.createOscillator(); chug.type = 'sine'; // κύλινδροι
  const cg = ctx.createGain(); cg.gain.value = 0.35;
  const lp = filt(ctx, 'lowpass', 400, 2.5);
  const sh = ctx.createWaveShaper();
  const c = new Float32Array(512);
  for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; c[i] = Math.tanh(x * 2.5); }
  sh.curve = c;
  const am = ctx.createGain(); am.gain.value = 0.65;
  const out = ctx.createGain(); out.gain.value = 0.0001;
  const g3 = ctx.createGain(); g3.gain.value = 0.5;
  o1.connect(lp); o2.connect(lp); o3.connect(g3).connect(lp);
  chug.connect(cg).connect(am.gain);
  chain(lp, sh, am, out, E.out);
  const rumble = noiseSrc(ctx, E.noise, ctx.currentTime, 3600, 0.3);
  const rl = filt(ctx, 'lowpass', 180, 1);
  const rg = ctx.createGain(); rg.gain.value = 0.25;
  chain(rumble, rl, rg, out);
  const t0 = ctx.currentTime;
  [o1, o2, o3, chug].forEach((o) => o.start(t0));
  out.gain.setTargetAtTime(0.32, t0, 0.15);
  let stopped = false;
  return {
    set(level) {
      const l = Math.max(0, Math.min(1, level));
      const t = ctx.currentTime;
      const f = 38 + l * 92;
      o1.frequency.setTargetAtTime(f, t, 0.12);
      o2.frequency.setTargetAtTime(f * 1.5, t, 0.12);
      o3.frequency.setTargetAtTime(f / 2, t, 0.12);
      chug.frequency.setTargetAtTime(f / 2, t, 0.12);
      lp.frequency.setTargetAtTime(300 + l * 1700, t, 0.15);
      out.gain.setTargetAtTime(0.26 + l * 0.14, t, 0.2);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      out.gain.setTargetAtTime(0.0001, t, 0.15);
      [o1, o2, o3, chug, rumble].forEach((o) => { try { o.stop(t + 0.8); } catch { /* */ } });
    },
  };
}

export function fireLoopNode(E) {
  const { ctx } = E;
  const src = noiseSrc(ctx, E.noise, ctx.currentTime, 3600, 0.8);
  const lp = filt(ctx, 'lowpass', 700, 1.2);
  const bp = filt(ctx, 'bandpass', 220, 0.8);
  const out = ctx.createGain(); out.gain.value = 0.0001;
  const roar = ctx.createGain(); roar.gain.value = 0.5;
  // «ανάσα» της φωτιάς: δύο αργά LFO στη στάθμη και στο φίλτρο
  const l1 = ctx.createOscillator(); l1.frequency.value = 0.7;
  const l2 = ctx.createOscillator(); l2.frequency.value = 1.9;
  const g1 = ctx.createGain(); g1.gain.value = 0.18;
  const g2 = ctx.createGain(); g2.gain.value = 260;
  l1.connect(g1).connect(roar.gain);
  l2.connect(g2).connect(lp.frequency);
  src.connect(lp).connect(roar);
  src.connect(bp).connect(roar);
  roar.connect(out).connect(E.out);
  const s = ctx.createGain(); s.gain.value = 0.2; out.connect(s).connect(E.send);
  l1.start(); l2.start();
  out.gain.setTargetAtTime(0.7, ctx.currentTime, 0.4);
  let stopped = false;
  return {
    crackle(t) {
      if (stopped) return;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const tt = t + Math.random() * 0.03;
        const nn = noiseSrc(ctx, E.noise, tt, 0.03);
        const hp = filt(ctx, 'highpass', rnd(1200, 4500), 1);
        const g = ctx.createGain();
        const pk = rnd(0.1, 0.5);
        g.gain.setValueAtTime(pk, tt);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + rnd(0.004, 0.025));
        chain(nn, hp, g, out);
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      out.gain.setTargetAtTime(0.0001, t, 0.4);
      [src, l1, l2].forEach((o) => { try { o.stop(t + 2); } catch { /* */ } });
    },
  };
}
