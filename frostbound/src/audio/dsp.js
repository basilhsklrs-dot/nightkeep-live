// Βοηθητικά DSP για το Web Audio του Frostbound. Όλα συνθεσμένα με κώδικα.

/** Λευκός θόρυβος (mono buffer), κοινός για όλους. */
export function makeNoise(ctx, seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    d[i] = (seed / 4294967296) * 2 - 1;
  }
  return buf;
}

/** Καμπύλη παραμόρφωσης: σκληρό tanh, ασύμμετρο λίγο για «σάπιο» χρώμα. */
export function distCurve(k = 30, n = 2048) {
  const c = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x + 0.15 * k * x * x * 0.1) / norm;
  }
  return c;
}

/** Κρουστική απόκριση reverb: στερεοφωνικός θόρυβος που σβήνει (παγωμένη αίθουσα). */
export function makeIR(ctx, seconds = 2.6, decay = 2.8) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = ch ? 777 : 4242;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const r = (seed / 4294967296) * 2 - 1;
      // ήπιο lowpass που «σκοτεινιάζει» την ουρά με τον χρόνο
      const k = 0.25 + 0.7 * (1 - i / len);
      lp += k * (r - lp);
      const pre = i < ctx.sampleRate * 0.012 ? 0 : 1; // pre-delay 12 ms
      d[i] = pre * lp * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const D2 = midiHz(38); // 73.42
export const D3 = midiHz(50); // 146.83

/** Φτιάχνει ένα envelope gain: attack, μετά εκθετική πτώση. */
export function envGain(ctx, t, peak, attack, decay, dest) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(0.0001, t + attack, decay / 4);
  if (dest) g.connect(dest);
  return g;
}

/** Πηγή θορύβου από τον κοινό buffer με τυχαίο offset. */
export function noiseSrc(ctx, buf, t, dur, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(t, Math.random() * (buf.duration - 0.1));
  s.stop(t + dur + 0.05);
  return s;
}

export function filt(ctx, type, freq, Q = 0.7, gain = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  if (gain) f.gain.value = gain;
  return f;
}

/** Αλυσίδα κόμβων: chain(a, b, c) συνδέει a→b→c και επιστρέφει το c. */
export function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}
