// Γέφυρα προς το API του Καλλιτέχνη (src/art, src/audio, σύμβαση 0.4/0.6).
// Τυλίγει κάθε κλήση ώστε ένα λάθος ή ένα παιδί που λείπει να δίνει προσωρινό σχήμα
// με console.warn, όχι κόλλημα. Η αντικατάσταση των assets δεν αλλάζει τίποτα εδώ.
import * as THREE from 'three';
import { loadArt } from './art/index.js';
import { createAudio } from './audio/index.js';

const warned = new Set();
const warn = (what, e) => { if (warned.has(what)) return; warned.add(what); console.warn(`[frostbound] art: ${what}`, e?.message || e || ''); };
const lambert = (c) => new THREE.MeshLambertMaterial({ color: c });
const stubFx = () => ({ object: new THREE.Group(), update() {}, setIntensity() {}, setOpen() {}, done: true });
const HEIGHTS = { hero: 1.85, acolyte: 1.8, warden: 1.9, rival: 2.05 };

function ensureChild(root, name, pos) {
  let o = root.getObjectByName(name);
  if (!o) { o = new THREE.Object3D(); o.name = name; if (pos) o.position.set(...pos); root.add(o); }
  return o;
}

function placeholderCharacter(kind) {
  const h = HEIGHTS[kind] || 1.8;
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, h - 0.6, 4, 8), lambert(kind === 'hero' ? 0x111111 : 0xb8bcc4));
  body.position.y = h / 2; root.add(body);
  const handR = new THREE.Object3D(); handR.position.set(-0.35, h * 0.55, 0.1); root.add(handR);
  const back = new THREE.Object3D(); back.position.set(0, h * 0.7, -0.25); root.add(back);
  return { root, clips: {}, sockets: { handR, back }, height: h };
}

export async function loadArtSafe(onProgress) {
  let art = null;
  try { art = await loadArt({ onProgress }); } catch (e) { warn('loadArt', e); }
  art = art || {};
  const fx = art.fx || {};
  const wrapFx = (name) => (...a) => {
    try { const r = fx[name] && fx[name](...a); if (r && r.object) return { update() {}, setIntensity() {}, setOpen() {}, ...r, get done() { return !!r.done; } }; } catch (e) { warn(`fx.${name}`, e); }
    return stubFx();
  };
  const materials = { snow: lambert(0xe6ecf2), ice: lambert(0x9fc0d8), water: lambert(0x0a1420), road: lambert(0xb8c2cc), rockCliff: lambert(0x3a4656), ...(art.materials || {}) };
  return {
    character(kind) {
      let c = null;
      try { c = art.character(kind); } catch (e) { warn(`character(${kind})`, e); }
      if (!c || !c.root) c = placeholderCharacter(kind);
      c.clips = c.clips || {};
      c.sockets = c.sockets || {};
      if (!c.sockets.handR) c.sockets.handR = ensureChild(c.root, 'handR', [-0.35, 1, 0.1]);
      if (!c.sockets.back) c.sockets.back = ensureChild(c.root, 'back', [0, 1.3, -0.25]);
      c.height = c.height || HEIGHTS[kind] || 1.8;
      return c;
    },
    prop(name) {
      let o = null;
      try { o = art.prop(name); } catch (e) { warn(`prop(${name})`, e); }
      if (!o) { o = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), lambert(0x777777)); o.geometry.translate(0, 0.5, 0); }
      if (name === 'torch') ensureChild(o, 'tip', [0, 0.7, 0]);
      return o;
    },
    build(name, variant = 0) {
      let o = null;
      try { o = art.build(name, variant); } catch (e) { warn(`build(${name})`, e); }
      if (!o) { o = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), lambert(0x333333)); o.geometry.translate(0, 1, 0); }
      if (name === 'van') {
        for (const [n, p] of [['wheelFL', [0.9, 0.4, 1.6]], ['wheelFR', [-0.9, 0.4, 1.6]], ['wheelRL', [0.9, 0.4, -1.6]], ['wheelRR', [-0.9, 0.4, -1.6]], ['seat', [0.45, 0.9, 1.1]], ['doorL', [1, 1, 1.1]]]) ensureChild(o, n, p);
      }
      if (name === 'templePrison') {
        ensureChild(o, 'spiritAnchor', [0, 2, 0]);
        const fa = ensureChild(o, 'fireAnchors');
        if (!fa.children.length) for (let i = 0; i < 4; i++) { const a = new THREE.Object3D(); a.position.set(Math.cos(i * 1.57) * 3, 1, Math.sin(i * 1.57) * 3); fa.add(a); }
      }
      return o;
    },
    instanced(name, transforms) {
      try { const o = art.instanced(name, transforms); if (o) return o; } catch (e) { warn(`instanced(${name})`, e); }
      return new THREE.Group();
    },
    fx: { fire: wrapFx('fire'), snow: wrapFx('snow'), spirit: wrapFx('spirit'), ash: wrapFx('ash'), sealBarrier: wrapFx('sealBarrier') },
    materials,
    sky(scene, renderer) {
      try { const s = art.sky(scene, renderer); if (s) return { update() {}, ...s }; } catch (e) { warn('sky', e); }
      return { update() {} };
    },
  };
}

/** Ήχος: ποτέ δεν πετάει. Καταγράφει ονόματα για το state().audio. */
export function createAudioBus() {
  let a = null;
  try { a = createAudio(); } catch (e) { warn('createAudio', e); }
  const safe = (fn) => (...args) => { try { return a && a[fn] ? a[fn](...args) : undefined; } catch (e) { warn(`audio.${fn}`, e); return undefined; } };
  const bus = {
    sfxLog: [], music: null, muted: false,
    unlock: safe('unlock'), engine: safe('engine'), fireLoop: safe('fireLoop'), suspend: safe('suspend'), resume: safe('resume'),
    playMusic(name) { bus.music = name ?? null; safe('music')(bus.music); },
    sfx(name, opts) { bus.sfxLog.push(name); if (bus.sfxLog.length > 20) bus.sfxLog.shift(); safe('sfx')(name, opts); },
    setMuted(b) { bus.muted = !!b; safe('setMuted')(bus.muted); },
  };
  return bus;
}
