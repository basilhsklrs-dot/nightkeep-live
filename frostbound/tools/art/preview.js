// Προβολή όλων των assets (για τον Καλλιτέχνη). npx vite → /tools/art/preview.html
// ?view=lineup|village|temple|castle|fire|van  &clip=Run  &t=0.3
import * as THREE from 'three';
import { loadArt } from '../../src/art/index.js';
import { makeNoise, makeIR } from '../../src/audio/dsp.js';
import { createTrack, TRACK_NAMES } from '../../src/audio/music.js';
import { SFX } from '../../src/audio/sfx.js';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'lineup';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 220);
const art = await loadArt({});
const sky = art.sky(scene, renderer);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 40, 40), art.materials.snow);
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const mixers = []; const fxs = [];
const clipName = q.get('clip'); const clipT = parseFloat(q.get('t') || '0.3');

const turn = q.get('turn') ? Math.PI : 0;
function addChar(kind, x, z, rotY = 0, prop) {
  const c = art.character(kind);
  c.root.position.set(x, 0, z); c.root.rotation.y = rotY + turn; scene.add(c.root);
  if (prop) c.sockets.handR.add(art.prop(prop));
  const m = new THREE.AnimationMixer(c.root);
  const name = clipName && c.clips[clipName] ? clipName : 'Idle';
  const a = m.clipAction(c.clips[name]); a.play();
  m.setTime(c.clips[name].duration * clipT);
  mixers.push(m);
  return c;
}

if (view === 'lineup') {
  addChar('hero', 0, 0, 0, q.get('prop') || 'sword');
  addChar('acolyte', -1.4, -0.5, 0.3, 'club');
  addChar('warden', 1.4, -0.5, -0.3, 'guardSword');
  addChar('rival', 3.0, -1.0, -0.5, 'rivalBlade');
  camera.position.set(0.6, 1.6, 4.2); camera.lookAt(0.6, 1.1, 0);
} else if (view === 'face') {
  addChar('hero', 0, 0, 0, 'torch');
  addChar('rival', 0.9, -0.4, -0.3, 'rivalBlade');
  camera.position.set(0.35, 1.75, 1.3); camera.lookAt(0.3, 1.7, 0);
} else if (view === 'portrait') {
  addChar('hero', 0, 0, 0.25, 'torch');
  addChar('rival', 1.6, -2.4, -0.4, 'rivalBlade');
  camera.position.set(0.1, 1.82, 0.75); camera.lookAt(0.25, 1.62, 0);
} else if (view === 'back') {
  // ήρωας από πίσω, όπως τον βλέπει η κάμερα του παιχνιδιού (κοιτάζει βόρεια)
  addChar('hero', 0, 0, Math.PI, q.get('prop') || 'torch');
  addChar('hero', -1.5, -3, Math.PI * 0.75, 'sword');
  camera.position.set(0.3, 2.3, 3.6); camera.lookAt(0, 1.2, -1);
} else if (view === 'clips') {
  const kind = q.get('kind') || 'hero';
  const c0 = art.character(kind);
  const names = Object.keys(c0.clips);
  names.forEach((n, i) => {
    const c = art.character(kind);
    const x = (i % 8) * 1.6 - 5.6, z = -Math.floor(i / 8) * 2.5;
    c.root.position.set(x, 0, z); scene.add(c.root);
    c.sockets.handR.add(art.prop(kind === 'hero' ? (n.includes('Torch') || n === 'BurnHold' ? 'torch' : 'sword') : kind === 'rival' ? 'rivalBlade' : 'club'));
    const m = new THREE.AnimationMixer(c.root); m.clipAction(c.clips[n]).play(); m.setTime(c.clips[n].duration * clipT); mixers.push(m);
  });
  camera.position.set(0, 5, 9); camera.lookAt(0, 0.5, -2);
} else if (view === 'village') {
  { const lh = art.build('longhouse'); lh.position.set(-10, 0, -6); scene.add(lh); }
  [0, 1, 2].forEach((v, i) => { const h = art.build('house', v); h.position.set(4 + i * 9, 0, -8); h.rotation.y = 0.3 * i; scene.add(h); });
  const v = art.build('van'); v.position.set(6, 0, 4); v.rotation.y = -0.8; scene.add(v);
  const b = art.build('brazier'); b.position.set(-2, 0, 3); scene.add(b);
  const f = art.fx.fire(0.6); f.object.position.copy(b.getObjectByName('fireAnchor').getWorldPosition(new THREE.Vector3())); scene.add(f.object); fxs.push(f);
  const cairn = art.build('cairn'); cairn.position.set(-6, 0, 4); scene.add(cairn);
  const sp = art.build('signpost'); sp.position.set(1, 0, 6); scene.add(sp);
  for (let i = 0; i < 4; i++) { const fe = art.build('fence'); fe.position.set(-14 + i * 4.1, 0, 9); scene.add(fe); }
  const tr = []; for (let i = 0; i < 60; i++) tr.push({ x: (Math.random() - 0.5) * 120, y: 0, z: -25 - Math.random() * 60, rotY: Math.random() * 6, scale: 0.7 + Math.random() * 0.6 });
  scene.add(art.instanced('pine', tr));
  const dt = []; for (let i = 0; i < 8; i++) dt.push({ x: 20 + Math.random() * 30, y: 0, z: Math.random() * 20 - 10, rotY: Math.random() * 6, scale: 1 });
  scene.add(art.instanced('deadTree', dt));
  const rk = []; for (let i = 0; i < 15; i++) rk.push({ x: (Math.random() - 0.5) * 60, y: 0, z: 10 + Math.random() * 20, rotY: Math.random() * 6, scale: 0.6 + Math.random() * 1.5 });
  scene.add(art.instanced('rock', rk));
  [0, 1, 2].forEach((v) => { const m = art.build('mountain', v); m.position.set(-80 + v * 80, 0, -140); scene.add(m); });
  const h = addChar('hero', 0, 5, Math.PI * 0.9, 'torch');
  const tf = art.fx.fire(0.35); h.root.updateMatrixWorld(true); const tip = h.sockets.handR.children[0].getObjectByName('tip'); tip.add(tf.object); fxs.push(tf);
  const pl = new THREE.PointLight(0xff8a3a, 6, 8, 1.6); pl.position.set(0, 1.8, 5.3); scene.add(pl);
  const snow = art.fx.snow(1500); scene.add(snow.object); fxs.push({ update: (d) => snow.update(d, camera.position) });
  camera.position.set(2, 3.2, 13); camera.lookAt(-1, 1.6, 0);
} else if (view === 'temple') {
  const t = art.build('templePrison'); scene.add(t);
  const tb = art.build('templeBurned'); tb.position.set(12, 0, -4); scene.add(tb);
  const isl = art.build('islandRock'); isl.position.set(-14, 0, -6); scene.add(isl);
  addChar('acolyte', -2, 5, 0.4, 'club'); addChar('warden', 2.5, 5, -0.4, 'guardSword');
  if (q.get('burn')) {
    t.updateMatrixWorld(true);
    t.getObjectByName('fireAnchors').children.forEach((a) => { const f = art.fx.fire(1.4); f.object.position.copy(a.getWorldPosition(new THREE.Vector3())); scene.add(f.object); fxs.push(f); });
    const sp = art.fx.spirit(); sp.object.position.set(0, 2, 0); scene.add(sp.object); fxs.push(sp);
  }
  const a = art.fx.ash(new THREE.Vector3(2.5, 1.3, 5)); scene.add(a.object); fxs.push(a);
  camera.position.set(3, 4, 15); camera.lookAt(2, 3, 0);
} else if (view === 'castle') {
  for (const x of [-15, -25]) { const w = art.build('castleWall'); w.position.set(x + 4, 0, 0); scene.add(w); }
  for (const x of [11, 21]) { const w = art.build('castleWall'); w.position.set(x, 0, 0); scene.add(w); }
  const g = art.build('castleGate'); scene.add(g);
  const tw = art.build('castleTower'); tw.position.set(-27, 0, 0); scene.add(tw);
  const tw2 = art.build('castleTower'); tw2.position.set(27, 0, 0); scene.add(tw2);
  const s = art.fx.sealBarrier(); s.object.position.set(0, 0, 0); scene.add(s.object); fxs.push(s);
  addChar('rival', 0, -4, 0, 'rivalBlade');
  camera.position.set(4, 4, 18); camera.lookAt(0, 4, 0);
}

let frames = 0;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const d = Math.min(0.05, clock.getDelta());
  sky.update(d, camera.position);
  for (const f of fxs) f.update(d);
  renderer.render(scene, camera);
  frames++;
  window.__preview = { ready: frames > 30, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
});

// έλεγχος ήχου offline: επιστρέφει peak/rms/NaN ανά κομμάτι και εφέ
window.__audioCheck = async (secs = 6) => {
  const out = {};
  const run = async (name, fn) => {
    const ctx = new OfflineAudioContext(2, 44100 * secs, 44100);
    const noise = makeNoise(ctx, 2);
    const rev = ctx.createConvolver(); rev.buffer = makeIR(ctx, 2.6, 2.6);
    const bus = ctx.createGain(); bus.connect(ctx.destination); rev.connect(bus);
    fn(ctx, noise, bus, rev);
    const buf = await ctx.startRendering();
    let peak = 0, sum = 0, nan = 0; const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const v = d[i]; if (Number.isNaN(v)) nan++; else { peak = Math.max(peak, Math.abs(v)); sum += v * v; } }
    out[name] = { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), nan };
  };
  for (const t of TRACK_NAMES) {
    await run(`music:${t}`, (ctx, noise, bus, rev) => {
      const tr = createTrack({ ctx, noise, out: bus, send: rev, voiceOk: () => true, hold: () => {} }, t);
      tr.scheduleUntil(secs);
    });
  }
  for (const n of Object.keys(SFX)) {
    await run(`sfx:${n}`, (ctx, noise, bus, rev) => { SFX[n]({ ctx, noise, out: bus, send: rev }, 0.01, 1, 1); });
  }
  return out;
};
