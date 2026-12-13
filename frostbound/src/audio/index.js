// API ήχου του Frostbound (σύμβαση 0.6). Όλα με Web Audio, χωρίς αρχεία.
// Κανόνες: δεν πετάει ποτέ, δεν γράφει console.error, αγνοεί άγνωστα ονόματα,
// δουλεύει (σιωπηλά) και χωρίς AudioContext (headless).

import { makeNoise, makeIR } from './dsp.js';
import { createTrack, TRACK_NAMES } from './music.js';
import { SFX, engineLoop, fireLoopNode } from './sfx.js';

const MAX_VOICES = 24;
const LOOKAHEAD = 0.2; // δ
const TICK_MS = 30;

export function createAudio() {
  let ctx = null;
  let failed = false;
  let muted = false;
  let current = null;
  let track = null;
  let timer = null;
  let engine = null;
  let fire = null;
  let fireOn = false;
  let voices = 0;
  let musicVoices = 0;
  let E = null; // περιβάλλον εφέ
  let M = null; // περιβάλλον μουσικής
  let master = null;

  const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { try { console.warn('[audio]', e?.message || e); } catch { /* */ } return undefined; } };

  function init() {
    if (ctx || failed) return ctx;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) { failed = true; return null; }
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      failed = true;
      return null;
    }
    const noise = makeNoise(ctx, 2);
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);
    const reverb = ctx.createConvolver();
    reverb.buffer = makeIR(ctx, 2.6, 2.6);
    const revOut = ctx.createGain(); revOut.gain.value = 0.55;
    reverb.connect(revOut).connect(master);
    const musicBus = ctx.createGain(); musicBus.gain.value = 0.8; musicBus.connect(master);
    const sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    E = { ctx, noise, out: sfxBus, send: reverb };
    M = {
      ctx, noise, out: musicBus, send: reverb,
      voiceOk: () => musicVoices < 40,
      hold: (sec) => { musicVoices++; setTimeout(() => { musicVoices--; }, Math.max(0, sec * 1000) + 30); },
    };
    timer = setInterval(safe(tick), TICK_MS);
    return ctx;
  }

  function running() { return ctx && ctx.state === 'running'; }

  function tick() {
    if (!running()) return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    if (track) track.scheduleUntil(horizon);
    if (fire && fireOn && Math.random() < 0.45) fire.crackle(ctx.currentTime + 0.05 + Math.random() * 0.1);
  }

  function startTrack(name) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (track) { track.fadeOut(t, 1.5); track = null; }
    if (name && TRACK_NAMES.includes(name)) track = createTrack(M, name);
  }

  const api = {
    unlock: safe(() => {
      const first = !ctx;
      if (!init()) return;
      if (ctx.state !== 'running') {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      if (first && current) startTrack(current);
    }),
    music: safe((name) => {
      const n = name == null ? null : String(name);
      if (n === current) return;
      current = n;
      if (ctx) startTrack(TRACK_NAMES.includes(n) ? n : null);
    }),
    sfx: safe((name, { volume = 1, pitch = 1 } = {}) => {
      const fn = SFX[name];
      if (!fn || !ctx || muted || !running()) return;
      if (voices >= MAX_VOICES) return;
      const dur = fn(E, ctx.currentTime + 0.005, Math.max(0, volume), Math.max(0.25, Math.min(4, pitch || 1))) || 0.5;
      voices++;
      setTimeout(() => { voices--; }, dur * 1000 + 50);
    }),
    engine: safe((level) => {
      if (level == null) { if (engine) { engine.stop(); engine = null; } return; }
      if (!ctx) return;
      if (!engine) engine = engineLoop(E);
      engine.set(Number(level) || 0);
    }),
    fireLoop: safe((on) => {
      fireOn = !!on;
      if (!ctx) return;
      if (fireOn && !fire) fire = fireLoopNode(E);
      if (!fireOn && fire) { fire.stop(); fire = null; }
    }),
    setMuted: safe((b) => {
      muted = !!b;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
    }),
    suspend: safe(() => {
      if (ctx && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); }
    }),
    resume: safe(() => {
      if (ctx && ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    }),
    get muted() { return muted; },
    get current() { return current; },
  };
  return api;
}
