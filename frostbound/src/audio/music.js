// Μουσική του Frostbound: raw, παγωμένο black metal σε Web Audio.
// Κάθε κομμάτι είναι ένα μικρό «συγκρότημα»: δύο παραμορφωμένες κιθάρες με tremolo
// picking (ρυθμική power chords αριστερά, μελωδική δεξιά), μπάσο, pad 3 ταλαντωτών με
// detune και αργό φίλτρο, άνεμος, drone, και τύμπανα (kick/snare/hat/crash/toms)
// με blast beats. Scheduler με lookahead: ο ήχος προγραμματίζεται λίγο πριν παίξει.

import { D2, D3, distCurve, filt, chain, noiseSrc } from './dsp.js';

const st = (semi) => Math.pow(2, semi / 12);

// ---------------------------------------------------------------- μοτίβα τυμπάνων
// 16 βήματα ανά μέτρο. K kick, S snare, H hat, R ride, C crash, T tom (χαμηλώνει προς το τέλος)
const DRUMS = {
  none: {},
  toll: { T: 'x...............' },
  sparse: { K: 'x.........x.....', S: '........x.......', H: '..x...x...x...x.' },
  sparse2: { K: 'x.....x...x.....', S: '........x.......', H: 'x.x.x.x.x.x.x.x.', T: '............x.x.' },
  dbeat: { K: 'x.xx..x.x.xx..x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
  blast: { K: 'x.x.x.x.x.x.x.x.', S: '.x.x.x.x.x.x.x.x', R: 'x.x.x.x.x.x.x.x.' },
  hammer: { K: 'xxxxxxxxxxxxxxxx', S: '.x.x.x.x.x.x.x.x', R: 'x...x...x...x...' },
  halftime: { K: 'x.....x.x.......', S: '........x.......', R: 'x...x...x...x...' },
  fill: { K: 'x.x.x.x.........', S: '.x.x.x.x....xxxx', T: '........xxxx....' },
  march: { K: 'x.......x.......', S: '....x.......x...', T: '..............xx' },
};

// ---------------------------------------------------------------- κομμάτια
// Ημιτόνια σχετικά με το D. Συγχορδίες: [ρίζα, 'm'|'M'].
// mel: μελωδία της lead κιθάρας (μήκος 8 = όγδοα, 16 = δέκατα έκτα), null = σιωπή.
// rr: ρυθμική κιθάρα με δικό της riff (ημιτόνια, ίδια λογική), αλλιώς παίζει τη ρίζα.
const B = (chord, opt = {}) => ({ chord, ...opt });
const Dm = [0, 'm'], Bb = [-4, 'M'], C = [-2, 'M'], Am = [-5, 'm'], A = [-5, 'M'], Gm = [5, 'm'],
  F = [3, 'M'], Eb = [1, 'M'], Cm = [-2, 'm'], G = [5, 'M'], DM = [0, 'M'], Bm = [-3, 'm'];

const TRACKS = {
  title: {
    bpm: 60, trem: 2, loop: true,
    mix: { rhythm: 0, lead: 0.16, leadLP: 1400, bass: 0, pad: 0.22, wind: 0.32, drone: 0.2, drums: 0.5, rev: 0.9 },
    bars: [
      B(Dm, { d: 'toll' }), B(Bb), B(Gm, { d: 'toll' }), B(A),
      B(Dm, { d: 'toll', mel: [24, 24, 24, 22, 22, 22, 21, 21] }),
      B(Bb, { mel: [20, 20, 20, 20, 19, 19, 17, 17] }),
      B(Gm, { d: 'toll', mel: [17, 17, 19, 19, 20, 20, 19, 19] }),
      B(A, { mel: [19, 19, 19, 19, 16, 16, 13, 13] }),
    ],
  },
  explore: {
    bpm: 70, trem: 2, loop: true,
    mix: { rhythm: 0.1, rhythmLP: 1800, lead: 0.13, leadLP: 2000, bass: 0.12, pad: 0.2, wind: 0.2, drone: 0.16, drums: 0.55, rev: 0.7 },
    bars: [
      B(Dm, { d: 'sparse', rg: false }), B(Dm, { d: 'sparse', rg: false }), B(Bb, { d: 'sparse', rg: false }), B(C, { d: 'sparse2', rg: false }),
      B(Dm, { d: 'sparse' }), B(Gm, { d: 'sparse' }), B(Bb, { d: 'sparse' }), B(A, { d: 'sparse2' }),
      B(Dm, { d: 'sparse', mel: [12, 12, 15, 15, 19, 19, 17, 15] }),
      B(Bb, { d: 'sparse', mel: [14, 14, 15, 15, 17, 17, 15, 14] }),
      B(Gm, { d: 'sparse', mel: [17, 17, 15, 15, 14, 14, 12, 12] }),
      B(A, { d: 'sparse2', mel: [13, 13, 13, 13, 16, 16, 19, 19] }),
      B(Dm, { d: 'none', rg: false }), B(C, { d: 'none', rg: false }), B(Bb, { d: 'sparse', rg: false }), B(A, { d: 'sparse2', rg: false }),
    ],
  },
  alarm: {
    bpm: 160, trem: 1, loop: true,
    mix: { rhythm: 0.3, lead: 0.2, leadLP: 3000, bass: 0.22, pad: 0.08, wind: 0.04, drone: 0, drums: 0.9, rev: 0.35 },
    bars: [
      B(Dm, { d: 'dbeat', mel: [12, 12, 15, 15, 19, 19, 15, 15] }),
      B(Bb, { d: 'dbeat', mel: [20, 20, 19, 19, 15, 15, 12, 12] }),
      B(C, { d: 'dbeat', mel: [22, 22, 19, 19, 17, 17, 14, 14] }),
      B(A, { d: 'dbeat', mel: [19, 19, 23, 23, 26, 26, 25, 25] }),
      B(Dm, { d: 'blast', crash: 1, mel: [24, 24, 22, 22, 20, 20, 19, 19] }),
      B(Bb, { d: 'blast', mel: [17, 17, 19, 19, 20, 20, 22, 22] }),
      B(Gm, { d: 'blast', mel: [22, 22, 20, 20, 19, 19, 17, 17] }),
      B(A, { d: 'blast', mel: [16, 16, 19, 19, 25, 25, 28, 28] }),
      B(Dm, { d: 'dbeat', crash: 1, rr: [0, 0, 0, 0, 3, 3, 1, 1], mel: null }),
      B(Dm, { d: 'dbeat', rr: [0, 0, 0, 0, 5, 5, 3, 3], mel: null }),
      B(Bb, { d: 'dbeat', rr: [-4, -4, -4, -4, -2, -2, -5, -5], mel: null }),
      B(A, { d: 'fill', mel: null }),
      B(Dm, { d: 'blast', crash: 1, mel: [12, 15, 19, 24, 12, 15, 19, 24] }),
      B(Bb, { d: 'blast', mel: [10, 14, 17, 22, 10, 14, 17, 22] }),
      B(C, { d: 'blast', mel: [10, 14, 19, 22, 10, 14, 19, 22] }),
      B(A, { d: 'blast', mel: [9, 13, 16, 21, 9, 13, 16, 25] }),
    ],
  },
  boss: {
    bpm: 190, trem: 1, loop: true,
    mix: { rhythm: 0.32, lead: 0.22, leadLP: 3000, bass: 0.24, pad: 0.1, wind: 0, drone: 0.06, drums: 1, rev: 0.3 },
    // φρυγικός του D: D Eb F G A Bb C
    bars: [
      B(Dm, { d: 'hammer', crash: 1, mel: [12, 13, 12, 13, 15, 15, 13, 13] }),
      B(Eb, { d: 'hammer', mel: [13, 13, 17, 17, 20, 20, 17, 13] }),
      B(Dm, { d: 'hammer', mel: [12, 13, 15, 17, 19, 17, 15, 13] }),
      B(C, { d: 'hammer', mel: [10, 10, 13, 13, 15, 15, 13, 10] }),
      B(Dm, { d: 'blast', crash: 1, mel: [24, 24, 25, 25, 24, 24, 22, 22] }),
      B(Eb, { d: 'blast', mel: [25, 25, 24, 24, 20, 20, 19, 19] }),
      B(F, { d: 'blast', mel: [24, 24, 22, 22, 20, 20, 15, 15] }),
      B(Eb, { d: 'blast', mel: [19, 19, 20, 20, 25, 25, 24, 24] }),
      B(Dm, { d: 'dbeat', crash: 1, rr: [0, 0, 1, 1, 0, 0, -2, -2], mel: null }),
      B(Dm, { d: 'dbeat', rr: [0, 0, 1, 1, 3, 3, 1, 1], mel: null }),
      B(Dm, { d: 'dbeat', rr: [0, 0, 1, 1, 0, 0, -2, -2], mel: null }),
      B(Eb, { d: 'fill', mel: null }),
      B(Gm, { d: 'hammer', crash: 1, mel: [17, 20, 24, 29, 17, 20, 24, 29] }),
      B(Eb, { d: 'hammer', mel: [13, 17, 20, 25, 13, 17, 20, 25] }),
      B(Cm, { d: 'hammer', mel: [10, 13, 17, 22, 10, 13, 17, 22] }),
      B(Eb, { d: 'fill', mel: [13, 17, 20, 25, 25, 24, 25, 24] }),
    ],
  },
  victory: {
    bpm: 66, trem: 2, loop: false, fadeBars: 3,
    mix: { rhythm: 0.16, rhythmLP: 2400, lead: 0.17, leadLP: 2400, bass: 0.16, pad: 0.24, wind: 0.12, drone: 0, drums: 0.7, rev: 0.85 },
    bars: [
      B(DM, { d: 'halftime', crash: 1, mel: [18, 18, 19, 19, 21, 21, 23, 23] }),
      B([-5, 'M'], { d: 'halftime', mel: [21, 21, 21, 21, 16, 16, 19, 19] }),
      B(Bm, { d: 'halftime', mel: [18, 18, 21, 21, 26, 26, 24, 24] }),
      B(G, { d: 'march', mel: [23, 23, 21, 21, 19, 19, 17, 17] }),
      B(DM, { d: 'halftime', crash: 1, mel: [26, 26, 26, 26, 25, 25, 23, 23] }),
      B([-5, 'M'], { d: 'halftime', mel: [21, 21, 19, 19, 18, 18, 16, 16] }),
      B(G, { d: 'march', mel: [19, 19, 23, 23, 26, 26, 23, 23] }),
      B(DM, { d: 'toll', crash: 1, mel: [24, 24, 24, 24, 24, 24, 24, 24].map(() => 26) }),
      B(DM, { d: 'none', mel: null }),
    ],
  },
  death: {
    bpm: 120, trem: 2, loop: false, fadeBars: 1,
    mix: { rhythm: 0.22, rhythmLP: 2000, lead: 0.12, leadLP: 1600, bass: 0.18, pad: 0.22, wind: 0.15, drone: 0, drums: 0.8, rev: 0.9 },
    bars: [
      B(Bb, { len: 8, d: 'toll', crash: 1, mel: [17, 17] }),
      B(A, { len: 8, d: 'toll', crash: 1, mel: [16, 16] }),
      B(Dm, { len: 16, d: 'toll', crash: 1, mel: [15, 15, 14, 14] }),
    ],
  },
};

export const TRACK_NAMES = Object.keys(TRACKS);

// ---------------------------------------------------------------- όργανα
let CURVE = null;

function guitar(env, dest, { pan = 0, fifth = 0.8, lp = 3000, level = 0.3 }) {
  const { ctx } = env;
  if (!CURVE) CURVE = distCurve(40);
  const ratios = [1, 1.0045, 0.9962, 1.4983, 2.0];
  const gains = [0.5, 0.4, 0.35, fifth * 0.45, 0.15];
  const mix = ctx.createGain();
  mix.gain.value = 0.9;
  const oscs = ratios.map((r, i) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 147 * r;
    const g = ctx.createGain();
    g.gain.value = gains[i];
    o.connect(g).connect(mix);
    o.start();
    return o;
  });
  const shaper = ctx.createWaveShaper();
  shaper.curve = CURVE;
  shaper.oversample = '2x';
  const hp = filt(ctx, 'highpass', 140, 0.7);
  const scoop = filt(ctx, 'peaking', 650, 1.2, -7); // μεσαία σκαμμένα: «λεπτός», ψυχρός ήχος
  const fizz = filt(ctx, 'peaking', 2400, 1.0, 4);
  const lpF = filt(ctx, 'lowpass', lp, 0.9);
  const lp2 = filt(ctx, 'lowpass', lp * 1.4, 0.6);
  const pick = ctx.createGain();
  pick.gain.value = 0;
  const out = ctx.createGain();
  out.gain.value = level;
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  chain(mix, shaper, hp, scoop, fizz, lpF, lp2, pick, out);
  if (p) { p.pan.value = pan; out.connect(p).connect(dest); } else out.connect(dest);
  let last = 0;
  return {
    out,
    pickAt(t, f, dur, vel = 1) {
      if (f !== last) oscs.forEach((o, i) => o.frequency.setValueAtTime(f * ratios[i], t));
      last = f;
      pick.gain.setValueAtTime(0.25 * vel, t);
      pick.gain.linearRampToValueAtTime(vel, t + 0.004);
      pick.gain.setTargetAtTime(0.42 * vel, t + 0.006, dur * 0.35);
    },
    mute(t) { pick.gain.setTargetAtTime(0, t, 0.04); },
    stop(t) { oscs.forEach((o) => { try { o.stop(t); } catch { /* */ } }); },
  };
}

function bass(env, dest, level) {
  const { ctx } = env;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const o2 = ctx.createOscillator();
  o2.type = 'square';
  const g2 = ctx.createGain();
  g2.gain.value = 0.4;
  const lp = filt(ctx, 'lowpass', 420, 1.5);
  const amp = ctx.createGain();
  amp.gain.value = 0;
  const out = ctx.createGain();
  out.gain.value = level;
  o.connect(lp);
  o2.connect(g2).connect(lp);
  chain(lp, amp, out, dest);
  o.start(); o2.start();
  return {
    pickAt(t, f, dur) {
      o.frequency.setValueAtTime(f, t);
      o2.frequency.setValueAtTime(f / 2, t);
      amp.gain.setValueAtTime(0.9, t);
      amp.gain.setTargetAtTime(0.5, t + 0.01, dur);
    },
    mute(t) { amp.gain.setTargetAtTime(0, t, 0.05); },
    stop(t) { try { o.stop(t); o2.stop(t); } catch { /* */ } },
  };
}

function pad(env, dest, send, level, rev) {
  const { ctx } = env;
  const detune = [-9, 6, 11];
  const oscs = detune.map((dt) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.detune.value = dt;
    o.start();
    return o;
  });
  const sub = ctx.createOscillator();
  sub.type = 'triangle';
  sub.start();
  const lp = filt(ctx, 'lowpass', 900, 2.5);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 550;
  lfo.connect(lfoG).connect(lp.frequency);
  lfo.start();
  const out = ctx.createGain();
  out.gain.value = 0;
  oscs.forEach((o) => o.connect(lp));
  const sg = ctx.createGain(); sg.gain.value = 0.8; sub.connect(sg).connect(lp);
  lp.connect(out);
  out.connect(dest);
  const s = ctx.createGain(); s.gain.value = rev; out.connect(s).connect(send);
  out.gain.setTargetAtTime(level * 0.33, ctx.currentTime, 1.2);
  return {
    chord(t, root, q) {
      // τρίφωνο κοντά στο D3–A4: ρίζα, τρίτη, πέμπτη
      const r = root < -2 ? root + 12 : root;
      const third = q === 'm' ? 3 : 4;
      const f = [r, r + third + 12, r + 7];
      oscs.forEach((o, i) => o.frequency.setTargetAtTime(D3 * st(f[i]), t, 0.25));
      sub.frequency.setTargetAtTime(D2 * st(r) / 1, t, 0.25);
    },
    fade(t, dur) { out.gain.setTargetAtTime(0.0001, t, dur / 3); },
    stop(t) { [...oscs, sub, lfo].forEach((o) => { try { o.stop(t); } catch { /* */ } }); },
  };
}

function wind(env, dest, send, level) {
  const { ctx, noise } = env;
  const src = ctx.createBufferSource();
  src.buffer = noise; src.loop = true; src.playbackRate.value = 0.5;
  const bp = filt(ctx, 'bandpass', 500, 3.5);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lg = ctx.createGain(); lg.gain.value = 320;
  lfo.connect(lg).connect(bp.frequency);
  const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.23;
  const lg2 = ctx.createGain(); lg2.gain.value = level * 0.5;
  const out = ctx.createGain(); out.gain.value = level;
  lfo2.connect(lg2).connect(out.gain);
  // δεύτερη «σφυριχτή» μπάντα
  const bp2 = filt(ctx, 'bandpass', 1400, 9);
  const lfo3 = ctx.createOscillator(); lfo3.frequency.value = 0.05;
  const lg3 = ctx.createGain(); lg3.gain.value = 600;
  lfo3.connect(lg3).connect(bp2.frequency);
  const g2 = ctx.createGain(); g2.gain.value = 0.5;
  src.connect(bp).connect(out);
  src.connect(bp2).connect(g2).connect(out);
  out.connect(dest);
  const s = ctx.createGain(); s.gain.value = 0.4; out.connect(s).connect(send);
  [src, lfo, lfo2, lfo3].forEach((n) => n.start());
  return { stop(t) { [src, lfo, lfo2, lfo3].forEach((n) => { try { n.stop(t); } catch { /* */ } }); } };
}

function drone(env, dest, send, level) {
  const { ctx } = env;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = D2 / 2;
  const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = D2 * 1.4983 / 2; o2.detune.value = 4;
  const lp = filt(ctx, 'lowpass', 260, 4);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.04;
  const lg = ctx.createGain(); lg.gain.value = 140;
  lfo.connect(lg).connect(lp.frequency);
  const out = ctx.createGain(); out.gain.value = level;
  o1.connect(lp); o2.connect(lp); lp.connect(out).connect(dest);
  const s = ctx.createGain(); s.gain.value = 0.5; out.connect(s).connect(send);
  [o1, o2, lfo].forEach((n) => n.start());
  return { stop(t) { [o1, o2, lfo].forEach((n) => { try { n.stop(t); } catch { /* */ } }); } };
}

// ---------------------------------------------------------------- τύμπανα (one-shots)
function drumHit(env, dest, send, kind, t, vel, extra = 0) {
  const { ctx, noise } = env;
  if (!env.voiceOk()) return;
  const out = ctx.createGain();
  out.gain.value = vel;
  out.connect(dest);
  let end = t + 0.3;
  if (kind === 'K') {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(1.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.22);
    const n = noiseSrc(ctx, noise, t, 0.01);
    const hp = filt(ctx, 'highpass', 2500);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    chain(n, hp, ng, out);
    end = t + 0.22;
  } else if (kind === 'S') {
    const n = noiseSrc(ctx, noise, t, 0.2);
    const bp = filt(ctx, 'bandpass', 2200, 0.7);
    const hp = filt(ctx, 'highpass', 600);
    const g = ctx.createGain(); g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    chain(n, bp, hp, g, out);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(170, t + 0.06);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.7, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.1);
    const s = ctx.createGain(); s.gain.value = 0.35; out.connect(s).connect(send);
    end = t + 0.2;
  } else if (kind === 'H' || kind === 'R') {
    const n = noiseSrc(ctx, noise, t, kind === 'R' ? 0.35 : 0.06);
    const hp = filt(ctx, 'highpass', kind === 'R' ? 5000 : 7500);
    const pk = filt(ctx, 'peaking', kind === 'R' ? 6500 : 10000, 2, 6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(kind === 'R' ? 0.35 : 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'R' ? 0.3 : 0.045));
    chain(n, hp, pk, g, out);
    end = t + 0.35;
  } else if (kind === 'C') {
    const n = noiseSrc(ctx, noise, t, 1.8);
    const hp = filt(ctx, 'highpass', 3500);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
    chain(n, hp, g, out);
    const s = ctx.createGain(); s.gain.value = 0.5; out.connect(s).connect(send);
    end = t + 1.8;
  } else if (kind === 'T') {
    const f0 = 130 - extra * 40;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0 * 1.6, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.08);
    const g = ctx.createGain(); g.gain.setValueAtTime(1.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.75);
    const s = ctx.createGain(); s.gain.value = 0.6; out.connect(s).connect(send);
    end = t + 0.75;
  }
  env.hold(end - ctx.currentTime);
}

// ---------------------------------------------------------------- κομμάτι
export function createTrack(env, name) {
  const def = TRACKS[name];
  if (!def) return null;
  const { ctx } = env;
  const m = def.mix;
  const out = ctx.createGain();
  out.gain.value = 0.0001;
  out.connect(env.out);
  const send = ctx.createGain();
  send.gain.value = m.rev;
  send.connect(env.send);
  const bus = ctx.createGain();
  bus.connect(out);
  bus.connect(send);
  const dry = ctx.createGain(); // ό,τι δεν θέλει send από το bus
  dry.connect(out);

  const parts = [];
  const rg = m.rhythm ? guitar(env, bus, { pan: -0.55, fifth: 1, lp: m.rhythmLP || 3000, level: m.rhythm }) : null;
  const rg2 = m.rhythm ? guitar(env, bus, { pan: 0.55, fifth: 1, lp: (m.rhythmLP || 3000) * 0.9, level: m.rhythm * 0.8 }) : null;
  const lead = m.lead ? guitar(env, bus, { pan: 0.25, fifth: 0, lp: m.leadLP || 3000, level: m.lead }) : null;
  const bs = m.bass ? bass(env, dry, m.bass) : null;
  const pd = m.pad ? pad(env, dry, env.send, m.pad, 0.9) : null;
  const wd = m.wind ? wind(env, dry, env.send, m.wind) : null;
  const dr = m.drone ? drone(env, dry, env.send, m.drone) : null;
  for (const p of [rg, rg2, lead, bs, pd, wd, dr]) if (p) parts.push(p);
  const drumBus = ctx.createGain();
  drumBus.gain.value = m.drums * 0.4;
  drumBus.connect(out);
  const drumSend = ctx.createGain();
  drumSend.gain.value = 0.6;
  drumSend.connect(env.send);

  const stepDur = 60 / def.bpm / 4;
  let next = ctx.currentTime + 0.08;
  let barIdx = 0;
  let stepInBar = 0;
  let finished = false;
  const totalBars = def.bars.length;

  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5);

  function playStep(t) {
    const bar = def.bars[barIdx];
    const len = bar.len || 16;
    const s = stepInBar;
    const [root, q] = bar.chord;
    if (s === 0) {
      pd?.chord(t, root, q);
      if (bar.crash) drumHit(env, drumBus, drumSend, 'C', t, 0.8);
      if (!def.loop && barIdx >= totalBars - (def.fadeBars || 1)) {
        // κλείσιμο: σβήνει αργά
        out.gain.setTargetAtTime(0.0001, t, (stepDur * len * (def.fadeBars || 1)) / 3.5);
      }
    }
    // ρυθμική κιθάρα (power chords, tremolo)
    if (rg) {
      if (bar.rg === false) { rg.mute(t); rg2.mute(t); }
      else {
        const semi = bar.rr ? bar.rr[Math.floor((s * bar.rr.length) / len)] : root;
        const f = D2 * st(semi < -5 ? semi + 12 : semi) * 2 * (semi > 7 ? 0.5 : 1);
        const sub = def.trem;
        for (let k = 0; k < sub; k++) {
          const tt = t + (k * stepDur) / sub;
          const acc = (s % 4 === 0 && k === 0) ? 1 : 0.8;
          rg.pickAt(tt, f, stepDur / sub, acc);
          rg2.pickAt(tt + 0.006, f * 1.002, stepDur / sub, acc * 0.9);
        }
      }
    }
    // lead
    if (lead) {
      if (!bar.mel) lead.mute(t);
      else {
        const note = bar.mel[Math.floor((s * bar.mel.length) / len)];
        if (note == null || note < -24) lead.mute(t);
        else {
          const f = D3 * st(note);
          const sub = def.trem;
          for (let k = 0; k < sub; k++) lead.pickAt(t + (k * stepDur) / sub, f, stepDur / sub, 0.9);
        }
      }
    }
    // μπάσο στα όγδοα
    if (bs && s % 2 === 0) {
      if (bar.d === 'none' || bar.d === 'toll') { if (s === 0) bs.pickAt(t, D2 * st(root < -2 ? root + 12 : root), stepDur * 8); }
      else bs.pickAt(t, D2 * st(root < -2 ? root + 12 : root) , stepDur * 1.5);
    }
    // τύμπανα
    const pat = DRUMS[bar.d || 'none'];
    for (const lane of ['K', 'S', 'H', 'R', 'T']) {
      const str = pat[lane];
      if (!str) continue;
      const idx = Math.floor((s * 16) / len);
      if (len < 16 && s * 16 % len !== 0) continue;
      if (str[idx] === 'x') {
        const vel = lane === 'H' ? (idx % 4 === 0 ? 0.8 : 0.5) : lane === 'S' && bar.d === 'blast' ? 0.75 : 1;
        drumHit(env, drumBus, drumSend, lane, t, vel * (0.92 + Math.random() * 0.08), lane === 'T' ? idx / 16 : 0);
      }
    }
  }

  return {
    name,
    scheduleUntil(tEnd) {
      while (!finished && next < tEnd) {
        playStep(next);
        next += stepDur;
        stepInBar++;
        const len = def.bars[barIdx].len || 16;
        if (stepInBar >= len) {
          stepInBar = 0;
          barIdx++;
          if (barIdx >= totalBars) {
            if (def.loop) barIdx = 0;
            else {
              finished = true;
              rg?.mute(next); rg2?.mute(next); lead?.mute(next); bs?.mute(next);
              this.stop(next + 3);
            }
          }
        }
      }
    },
    fadeOut(t, dur = 1.5) {
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0.0001, t + dur);
      finished = true;
      this.stop(t + dur + 0.1);
    },
    stop(t) {
      parts.forEach((p) => p.stop(t));
      setTimeout(() => { try { out.disconnect(); send.disconnect(); } catch { /* */ } }, Math.max(0, (t - ctx.currentTime) * 1000 + 200));
    },
  };
}
