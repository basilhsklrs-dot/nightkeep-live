// API τέχνης του Frostbound (σύμβαση 0.4). Ό,τι επιστρέφει είναι ήδη σε τελική κλίμακα
// (1 μονάδα = 1 μ.), κοιτάζει +z και πατά στο y=0.
//
// Πηγή: όλα παράγονται με κώδικα (χαρακτήρες με σκελετό και κινήσεις, κτίσματα, τοπίο,
// εφέ, ουρανός). Το manifest.json μπορεί να δηλώσει εξωτερικά .glb (CC0/MIT)· τότε
// φορτώνονται αυτά και, αν αποτύχουν, μένει η εκδοχή του κώδικα (console.warn, όχι error).

import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildCharacterTemplate, CLIP_NAMES } from './characters.js';
import { makeProp } from './props.js';
import { makeBuild, BUILD_NAMES } from './builds.js';
import { makeInstanced } from './nature.js';
import * as FX from './fx.js';
import { createSky } from './sky.js';
import { makeMaterials } from './materials.js';

const KINDS = ['hero', 'acolyte', 'warden', 'rival'];
const PROPS = ['sword', 'torch', 'club', 'guardSword', 'rivalBlade'];

const warn = (...a) => { try { console.warn('[art]', ...a); } catch { /* */ } };

async function readManifest() {
  try {
    if (typeof fetch === 'undefined' || typeof document === 'undefined') return null;
    const url = new URL('assets/manifest.json', document.baseURI).href;
    const res = await fetch(url);
    if (!res.ok) { warn('manifest', res.status); return null; }
    return await res.json();
  } catch (e) {
    warn('manifest', e?.message || e);
    return null;
  }
}

/** Προαιρετικό: χαρακτήρας από .glb του manifest. Επιστρέφει πρότυπο ή null. */
async function loadGltfCharacter(kind, entry) {
  try {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(new URL(entry.url, document.baseURI).href);
    const root = new THREE.Group();
    const model = gltf.scene;
    model.scale.setScalar(entry.scale ?? 1);
    root.add(model);
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const byName = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
    const clips = {};
    for (const [ours, theirs] of Object.entries(entry.clips || {})) if (byName[theirs]) clips[ours] = byName[theirs].clone(), clips[ours].name = ours;
    const sockets = {};
    for (const [k, boneName] of Object.entries(entry.sockets || {})) {
      const b = model.getObjectByName(boneName);
      if (b) { const s = new THREE.Object3D(); s.name = `socket_${k}`; b.add(s); sockets[k] = s.name; }
    }
    return { root, clips, height: entry.height ?? 1.8, gltf: true };
  } catch (e) {
    warn('gltf', kind, e?.message || e);
    return null;
  }
}

export async function loadArt({ onProgress } = {}) {
  const progress = (p) => { try { onProgress?.(p); } catch { /* */ } };
  progress(0);
  const manifest = await readManifest();
  progress(0.1);

  // πρότυπα χαρακτήρων (κώδικας)
  const templates = {};
  for (let i = 0; i < KINDS.length; i++) {
    const kind = KINDS[i];
    try {
      templates[kind] = buildCharacterTemplate(kind);
    } catch (e) {
      warn('character', kind, e?.message || e);
    }
    progress(0.1 + 0.4 * ((i + 1) / KINDS.length));
  }
  // εξωτερικά .glb αν τα δηλώνει το manifest (συμπληρώνουν/αντικαθιστούν)
  const chars = manifest?.characters || {};
  for (const kind of Object.keys(chars)) {
    if (!KINDS.includes(kind) || !chars[kind]?.url) continue;
    const t = await loadGltfCharacter(kind, chars[kind]);
    if (t) {
      // όσα clips λείπουν από το .glb τα παίρνει από την εκδοχή του κώδικα
      const fallback = templates[kind]?.clips || {};
      for (const n of CLIP_NAMES[kind]) if (!t.clips[n] && fallback[n]) t.clips[n] = fallback[n];
      templates[kind] = t;
    }
  }
  progress(0.6);

  let materials;
  try { materials = makeMaterials(); } catch (e) {
    warn('materials', e?.message || e);
    const m = (c) => new THREE.MeshLambertMaterial({ color: c });
    materials = { snow: m(0xe6ecf2), ice: m(0x8fb3c9), water: m(0x0a1622), road: m(0xb8c2cc), rockCliff: m(0x3a4656) };
  }
  // προθέρμανση: χτίζει μία φορά τα κτίσματα (cache) ώστε το παιχνίδι να μη «κολλά» αργότερα
  for (let i = 0; i < BUILD_NAMES.length; i++) {
    try { makeBuild(BUILD_NAMES[i], 0); } catch (e) { warn('build', BUILD_NAMES[i], e?.message || e); }
  }
  progress(1);

  const fallbackBox = (h = 1.8) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, 0.35), new THREE.MeshLambertMaterial({ color: 0x222222 }));
    m.position.y = h / 2;
    g.add(m);
    return g;
  };

  const art = {
    character(kind) {
      const t = templates[kind] || templates.hero;
      if (!t) {
        const root = fallbackBox();
        const s = new THREE.Object3D(); root.add(s);
        const b = new THREE.Object3D(); root.add(b);
        const clips = {};
        for (const n of CLIP_NAMES[kind] || CLIP_NAMES.hero) clips[n] = new THREE.AnimationClip(n, 1, []);
        return { root, clips, sockets: { handR: s, back: b }, height: 1.8 };
      }
      const root = skeletonClone(t.root);
      const handR = root.getObjectByName('socket_handR') || root;
      const back = root.getObjectByName('socket_back') || root;
      return { root, clips: { ...t.clips }, sockets: { handR, back }, height: t.height };
    },
    prop(name) {
      try { return makeProp(PROPS.includes(name) ? name : 'sword'); } catch (e) { warn('prop', name, e?.message || e); return new THREE.Group(); }
    },
    build(name, variant = 0) {
      try {
        const o = makeBuild(name, variant);
        if (o) return o;
        warn('unknown build', name);
      } catch (e) { warn('build', name, e?.message || e); }
      return fallbackBox(2);
    },
    instanced(name, transforms = []) {
      try { return makeInstanced(name, transforms); } catch (e) { warn('instanced', name, e?.message || e); return new THREE.Group(); }
    },
    fx: {
      fire: (scale = 1) => FX.fire(scale),
      snow: (count = 1500) => FX.snow(count),
      spirit: () => FX.spirit(),
      ash: (pos) => FX.ash(pos),
      sealBarrier: () => FX.sealBarrier(),
    },
    materials,
    sky(scene, renderer) {
      try { return createSky(scene, renderer); } catch (e) { warn('sky', e?.message || e); return { update() {} }; }
    },
  };
  return art;
}
