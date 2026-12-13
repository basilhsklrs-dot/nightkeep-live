// Βοηθητικά γεωμετρίας για το low-poly στυλ του Frostbound.
// Όλα τα μέρη ενός αντικειμένου μαζεύονται σε «κάδους» (solid / glow / …) και
// ενώνονται σε ΕΝΑ mesh ανά κάδο, με vertex colors: λίγα draw calls.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PAL = {
  black: 0x05070a, leather: 0x15161a, leather2: 0x1e2026, iron: 0x2b2f36, steel: 0xa8b4c0,
  blueGrey: 0x3a4656, blueGrey2: 0x8a97a8, snow: 0xe6ecf2, fire: 0xff7a1a, spirit: 0x9fe8ff,
  order: 0x7a2050, orderGlow: 0xc0408a, corpse: 0xf4f4f0, skin: 0xd9d2c6, wood: 0x2a1f18,
  wood2: 0x3b2c20, stone: 0x2c3038, stone2: 0x3a3f48, darkStone: 0x1c2027, robe: 0xb9bec6,
  robeDark: 0x2a2e36, silver: 0xc8ccd2, glass: 0x0a0e14, window: 0xffa040,
};

/** Ντετερμινιστικό RNG (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  _e.set(rot[0], rot[1], rot[2]);
  _q.setFromEuler(_e);
  _p.set(pos[0], pos[1], pos[2]);
  _s.set(...(typeof scl === 'number' ? [scl, scl, scl] : scl));
  return new THREE.Matrix4().compose(_p, _q, _s);
}

/** Μη-indexed γεωμετρία με position/normal/color (και τίποτα άλλο), για merge. */
export function prep(geo, color, matrix, perFace = false) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  if (matrix) g.applyMatrix4(matrix);
  g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  if (typeof color === 'function' && perFace) {
    // ένα χρώμα ανά τρίγωνο, από το κέντρο του (για πέτρινους όγκους, χιόνι σε ακμές)
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    for (let t = 0; t < n; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
      const cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
      const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      _c.set(color(cx, cy, cz, nor.getX(t), nor.getY(t), nor.getZ(t), t / 3));
      for (let k = 0; k < 3; k++) { col[(t + k) * 3] = _c.r; col[(t + k) * 3 + 1] = _c.g; col[(t + k) * 3 + 2] = _c.b; }
    }
  } else if (typeof color === 'function') {
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    for (let i = 0; i < n; i++) {
      _c.set(color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), i));
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
  } else {
    _c.set(color);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Μετακινεί τις κορυφές με y>0 (πάνω) ή y<0 (κάτω) σε στένωση. */
export function taper(geo, top = 1, bottom = 1, topZ = top, bottomZ = bottom) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 0) { p.setX(i, p.getX(i) * top); p.setZ(i, p.getZ(i) * topZ); }
    else if (y < 0) { p.setX(i, p.getX(i) * bottom); p.setZ(i, p.getZ(i) * bottomZ); }
  }
  return geo;
}

/** Τυχαία μετατόπιση κορυφών (ενώνει πρώτα τις ίδιες κορυφές ώστε να μη σκίζεται). */
export function jitter(geo, amount, rand, yScale = 1) {
  const p = geo.attributes.position;
  const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = map.get(key);
    if (!d) { d = [(rand() - 0.5) * amount, (rand() - 0.5) * amount * yScale, (rand() - 0.5) * amount]; map.set(key, d); }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  return geo;
}

// ---------------------------------------------------------------- υλικά (κοινά)
const MATS = {};
export function material(kind) {
  if (MATS[kind]) return MATS[kind];
  let m;
  switch (kind) {
    case 'glow': m = new THREE.MeshBasicMaterial({ vertexColors: true }); break;
    case 'glass': m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 120, specular: 0xb8cce8, emissive: 0x0a1018, flatShading: true }); break;
    case 'metal': m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0xa0b0c4, flatShading: true }); break;
    case 'skinned': m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); break;
    case 'skinnedGlow': m = new THREE.MeshBasicMaterial({ vertexColors: true }); break;
    default: m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  }
  m.name = `fb_${kind}`;
  MATS[kind] = m;
  return m;
}

/**
 * Συλλέκτης μερών. add(geo, color, {pos, rot, scale, bucket}) και build() → Group
 * με ένα Mesh ανά κάδο.
 */
export class Kit {
  constructor() { this.b = {}; }
  add(geo, color, { pos, rot, scale, bucket = 'solid', matrix, perFace = false } = {}) {
    const m = matrix || mat4(pos, rot, scale ?? 1);
    (this.b[bucket] ||= []).push(prep(geo, color, m, perFace));
    return this;
  }
  box(w, h, d, color, pos, opt = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (opt.taper) taper(g, ...opt.taper);
    return this.add(g, color, { ...opt, pos });
  }
  geometry(bucket) {
    const list = this.b[bucket];
    if (!list || !list.length) return null;
    return mergeGeometries(list, false);
  }
  build({ shadow = false, receive = false, name } = {}) {
    const group = new THREE.Group();
    if (name) group.name = name;
    for (const k of Object.keys(this.b)) {
      const geo = this.geometry(k);
      if (!geo) continue;
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material(k));
      mesh.name = `${name || 'mesh'}_${k}`;
      if (k !== 'glow') { mesh.castShadow = shadow; mesh.receiveShadow = receive; }
      group.add(mesh);
    }
    return group;
  }
}

/** Κώνος-αγκάθι από το σημείο p προς την κατεύθυνση dir. */
export function spike(kit, r, h, p, dir, color = PAL.steel, bucket = 'solid', segs = 4) {
  const g = new THREE.ConeGeometry(r, h, segs);
  g.translate(0, h / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1));
  kit.add(g, color, { matrix: m, bucket });
}

/** Τριγωνικό πρίσμα (στέγη): πλάτος W στο x, ύψος H, μήκος L στο z, βάση στο y=0. */
export function prism(W, H, L) {
  const g = new THREE.CylinderGeometry(1, 1, L, 3, 1);
  g.rotateX(-Math.PI / 2);
  g.scale(W / Math.sqrt(3), H / 1.5, 1);
  g.translate(0, H / 3, 0);
  return g;
}

/** Εξάγωνο του Τάγματος με κλειστό μάτι (επινοημένο σύμβολο), επίπεδο XY, κοιτάζει +z. */
export function orderSigil(kit, size, pos, rotY = 0, color = PAL.orderGlow, bucket = 'glow') {
  const base = mat4(pos, [0, rotY, 0]);
  const th = size * 0.09;
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
    const x0 = Math.cos(a0) * size, y0 = Math.sin(a0) * size, x1 = Math.cos(a1) * size, y1 = Math.sin(a1) * size;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const g = new THREE.BoxGeometry(len + th, th, th * 0.6);
    const m = mat4([(x0 + x1) / 2, (y0 + y1) / 2, 0], [0, 0, Math.atan2(y1 - y0, x1 - x0)]);
    kit.add(g, color, { matrix: base.clone().multiply(m), bucket });
  }
  // κλειστό μάτι: τόξο (3 τμήματα) + 4 βλεφαρίδες προς τα κάτω
  const r = size * 0.55;
  const segs = [[-1, -0.35], [0, 0], [1, 0.35]];
  for (const [k, ang] of segs) {
    const g = new THREE.BoxGeometry(r * 0.72, th * 0.8, th * 0.6);
    const m = mat4([k * r * 0.62, -Math.abs(k) * r * 0.12 + r * 0.05, 0], [0, 0, ang]);
    kit.add(g, color, { matrix: base.clone().multiply(m), bucket });
  }
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * r * 0.42;
    const g = new THREE.BoxGeometry(th * 0.5, r * 0.28, th * 0.6);
    const m = mat4([x, -r * 0.18 - Math.abs(x) * 0.12, 0], [0, 0, x * 0.6]);
    kit.add(g, color, { matrix: base.clone().multiply(m), bucket });
  }
}

/** Canvas (για υφές). Επιστρέφει null αν δεν υπάρχει document. */
export function canvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function canvasTexture(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export { _m as TMP_MATRIX };
