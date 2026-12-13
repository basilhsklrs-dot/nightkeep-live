// Χαρακτήρες του Frostbound, φτιαγμένοι εξ ολοκλήρου με κώδικα:
// low-poly σώματα με «άκαμπτο» skinning (κάθε κορυφή σε ένα οστό), ένα SkinnedMesh
// ανά χαρακτήρα (+1 για τα φωτεινά μέρη), και όλες οι κινήσεις ως keyframes σε οστά.
//
// Σύμβαση: κοιτάζει +z, πόδια στο y=0, ύψος σε μέτρα (ήρωας 1.85).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAL, prep, taper, mat4, material, orderSigil, Kit } from './util.js';

// ---------------------------------------------------------------- σκελετός
const HIPS_Y = 0.98;
const BONES = [
  ['hips', null, [0, HIPS_Y, 0]],
  ['spine', 'hips', [0, 0.1, 0]],
  ['chest', 'spine', [0, 0.22, 0]],
  ['neck', 'chest', [0, 0.3, 0]],
  ['head', 'neck', [0, 0.08, 0]],
  ['hair', 'head', [0, 0.2, -0.02]],
  ['upperArmL', 'chest', [0.22, 0.26, 0]],
  ['lowerArmL', 'upperArmL', [0, -0.3, 0]],
  ['handL', 'lowerArmL', [0, -0.27, 0]],
  ['upperArmR', 'chest', [-0.22, 0.26, 0]],
  ['lowerArmR', 'upperArmR', [0, -0.3, 0]],
  ['handR', 'lowerArmR', [0, -0.27, 0]],
  ['upperLegL', 'hips', [0.11, -0.05, 0]],
  ['lowerLegL', 'upperLegL', [0, -0.45, 0]],
  ['footL', 'lowerLegL', [0, -0.45, 0]],
  ['upperLegR', 'hips', [-0.11, -0.05, 0]],
  ['lowerLegR', 'upperLegR', [0, -0.45, 0]],
  ['footR', 'lowerLegR', [0, -0.45, 0]],
];
const BONE_NAMES = BONES.map((b) => b[0]);

function makeSkeleton() {
  const bones = {};
  const list = [];
  for (const [name, parent, pos] of BONES) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...pos);
    bones[name] = b;
    list.push(b);
    if (parent) bones[parent].add(b);
  }
  return { bones, list };
}

// ---------------------------------------------------------------- σώματα
// Κάθε μέρος: [οστό, γεωμετρία σε τοπικές συντεταγμένες οστού, χρώμα, κάδος]
class Body {
  constructor() { this.parts = []; }
  add(bone, geo, color, matrix, bucket = 'solid') { this.parts.push({ bone, geo, color, matrix, bucket }); return this; }
  box(bone, w, h, d, color, pos, opt = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (opt.taper) taper(g, ...opt.taper);
    return this.add(bone, g, color, mat4(pos, opt.rot || [0, 0, 0]), opt.bucket);
  }
  spike(bone, r, h, pos, dir, color = PAL.steel) {
    const g = new THREE.ConeGeometry(r, h, 4);
    g.translate(0, h / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
    return this.add(bone, g, color, new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(1, 1, 1)));
  }
  /** Μέρη από ένα Kit (π.χ. σύμβολο του Τάγματος) πάνω σε οστό. */
  kit(bone, kit) {
    for (const bucket of Object.keys(kit.b)) for (const g of kit.b[bucket]) this.parts.push({ bone, geo: g, color: null, matrix: null, bucket, ready: true });
    return this;
  }
}

function addSpikedBracer(body, bone, side) {
  body.box(bone, 0.115, 0.19, 0.115, PAL.leather2, [0, -0.16, 0]);
  body.box(bone, 0.12, 0.025, 0.12, PAL.blueGrey2, [0, -0.07, 0]);
  body.box(bone, 0.12, 0.025, 0.12, PAL.blueGrey2, [0, -0.245, 0]);
  for (const y of [-0.11, -0.2]) {
    body.spike(bone, 0.014, 0.055, [0.057 * side, y, 0], [side, 0, 0]);
    body.spike(bone, 0.014, 0.055, [0, y, 0.057], [0, 0, 1]);
    body.spike(bone, 0.014, 0.055, [0, y, -0.057], [0, 0, -1]);
  }
}

function corpseFace(body, { cracks = false } = {}) {
  const B = 'head';
  const z = 0.111;
  const black = PAL.black;
  // μαύρες κόγχες ματιών με «αγκάθια» προς τα πάνω και στάλες προς τα κάτω
  for (const s of [-1, 1]) {
    body.box(B, 0.072, 0.062, 0.01, black, [0.047 * s, 0.128, z]);
    body.box(B, 0.05, 0.05, 0.01, black, [0.062 * s, 0.152, z], { rot: [0, 0, -0.6 * s] });
    body.box(B, 0.016, 0.08, 0.01, black, [0.072 * s, 0.195, z], { rot: [0, 0, -0.3 * s] });
    body.box(B, 0.012, 0.055, 0.01, black, [0.032 * s, 0.18, z], { rot: [0, 0, 0.15 * s] });
    body.box(B, 0.03, 0.03, 0.01, black, [0.052 * s, 0.098, z], { rot: [0, 0, 0.785] });
    body.box(B, 0.01, 0.05, 0.01, black, [0.05 * s, 0.07, z]);
  }
  // μύτη και στόμα
  body.box(B, 0.034, 0.055, 0.03, PAL.corpse, [0, 0.098, z + 0.01]);
  body.box(B, 0.02, 0.012, 0.012, black, [0, 0.074, z + 0.024]);
  body.box(B, 0.095, 0.018, 0.01, black, [0, 0.045, z]);
  for (const s of [-1, 1]) body.box(B, 0.012, 0.06, 0.01, black, [0.045 * s, 0.02, z], { rot: [0, 0, -0.15 * s] });
  body.box(B, 0.01, 0.04, 0.01, black, [0, 0.02, z]);
  if (cracks) {
    // ρωγμές ιώδους φωτός (Αντίπαλος)
    const g = 'glow';
    body.box(B, 0.008, 0.09, 0.008, PAL.orderGlow, [-0.02, 0.17, z + 0.004], { rot: [0, 0, 0.5], bucket: g });
    body.box(B, 0.008, 0.06, 0.008, PAL.orderGlow, [0.07, 0.06, z + 0.004], { rot: [0, 0, -0.4], bucket: g });
    body.box(B, 0.008, 0.05, 0.008, PAL.orderGlow, [-0.07, 0.04, z + 0.004], { rot: [0, 0, 0.7], bucket: g });
    body.box(B, 0.03, 0.012, 0.008, 0xd060ff, [0.047, 0.128, z + 0.008], { bucket: g });
    body.box(B, 0.03, 0.012, 0.008, 0xd060ff, [-0.047, 0.128, z + 0.008], { bucket: g });
  }
}

function longHair(body, color) {
  const H = 'hair';
  body.box(H, 0.225, 0.06, 0.25, color, [0, 0.0, 0.03]);
  body.box(H, 0.25, 0.62, 0.06, color, [0, -0.3, -0.1], { taper: [1, 1.15] });
  body.box(H, 0.2, 0.5, 0.05, color, [0, -0.26, -0.13], { rot: [0.1, 0, 0] });
  for (const s of [-1, 1]) {
    body.box(H, 0.045, 0.5, 0.09, color, [0.118 * s, -0.24, 0.02], { taper: [1, 1.2] });
    body.box(H, 0.04, 0.36, 0.05, color, [0.09 * s, -0.33, 0.07], { rot: [0.12, 0, 0.05 * s] });
  }
}

function legs(body, { pants, boot, sole = 0x34373c, buckle = PAL.blueGrey2, wide = 1 }) {
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) {
    body.box(`upperLeg${L}`, 0.14 * wide, 0.46, 0.15, pants, [0, -0.22, 0], { taper: [1.05, 0.85] });
    body.box(`lowerLeg${L}`, 0.115 * wide, 0.16, 0.12, pants, [0, -0.07, 0]);
    body.box(`lowerLeg${L}`, 0.14 * wide, 0.3, 0.15, boot, [0, -0.3, 0.005], { taper: [1.08, 1] });
    body.box(`lowerLeg${L}`, 0.145 * wide, 0.02, 0.155, buckle, [0, -0.22, 0.005]);
    body.box(`lowerLeg${L}`, 0.145 * wide, 0.02, 0.155, buckle, [0, -0.34, 0.005]);
    body.box(`foot${L}`, 0.14 * wide, 0.1, 0.27, boot, [0, 0.025, 0.05], { taper: [0.95, 1] });
    body.box(`foot${L}`, 0.15 * wide, 0.035, 0.29, sole, [0, -0.012, 0.05]);
    body.box(`foot${L}`, 0.13 * wide, 0.04, 0.05, PAL.blueGrey2, [0, 0.03, 0.17]);
    void s;
  }
}

function heroBody() {
  const b = new Body();
  const L = PAL.leather;
  // λεκάνη, ζώνη με καρφιά
  b.box('hips', 0.32, 0.2, 0.2, L, [0, -0.02, 0]);
  b.box('hips', 0.34, 0.065, 0.22, 0x26282d, [0, 0.07, 0]);
  b.box('hips', 0.06, 0.05, 0.02, PAL.steel, [0, 0.07, 0.115]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    b.spike('hips', 0.012, 0.04, [Math.sin(a) * 0.17, 0.07, Math.cos(a) * 0.11], [Math.sin(a), 0, Math.cos(a)]);
  }
  // κορμός: δερμάτινο, φαρδύς ώμος
  b.box('spine', 0.29, 0.24, 0.19, L, [0, 0.11, 0]);
  b.box('chest', 0.4, 0.34, 0.22, L, [0, 0.15, 0], { taper: [1.05, 0.78] });
  b.box('chest', 0.42, 0.06, 0.23, PAL.leather2, [0, 0.29, 0]);
  // λουρί χιαστί με καρφιά
  b.box('chest', 0.05, 0.42, 0.015, 0x2c2e33, [0, 0.14, 0.115], { rot: [0, 0, 0.62] });
  for (let i = -2; i <= 2; i++) b.box('chest', 0.018, 0.018, 0.02, PAL.steel, [i * -0.06 * 0.6, 0.14 + i * 0.06 * 0.8, 0.125]);
  // λαιμός, κεφάλι με corpse paint
  b.add('neck', new THREE.CylinderGeometry(0.055, 0.065, 0.12, 6), PAL.corpse, mat4([0, 0.04, 0]));
  b.box('head', 0.2, 0.17, 0.22, PAL.corpse, [0, 0.14, 0]);
  b.box('head', 0.17, 0.08, 0.2, PAL.corpse, [0, 0.03, 0.005], { taper: [1, 0.8] });
  corpseFace(b);
  longHair(b, 0x0a0a0c);
  // χέρια: δερμάτινο μανίκι, καρφωτά περιβραχιόνια, χλωμά χέρια
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    b.box(`upperArm${S}`, 0.12, 0.12, 0.13, PAL.leather2, [0, -0.02, 0]);
    b.box(`upperArm${S}`, 0.1, 0.3, 0.1, L, [0, -0.15, 0]);
    b.box(`lowerArm${S}`, 0.085, 0.08, 0.085, PAL.skin, [0, -0.03, 0]);
    addSpikedBracer(b, `lowerArm${S}`, s);
    b.box(`hand${S}`, 0.08, 0.095, 0.09, PAL.skin, [0, -0.045, 0.005]);
  }
  legs(b, { pants: L, boot: 0x0b0b0d });
  return b;
}

function robedBody({ robe, robeShade, hood, face, wide = 1, mask = false }) {
  const b = new Body();
  b.box('hips', 0.34 * wide, 0.22, 0.22, robe, [0, -0.02, 0]);
  b.box('hips', 0.4 * wide, 0.46, 0.27, robe, [0, -0.3, 0], { taper: [0.95, 1.15] });
  b.box('hips', 0.36 * wide, 0.05, 0.24, robeShade, [0, 0.07, 0]);
  b.box('spine', 0.32 * wide, 0.24, 0.21, robe, [0, 0.11, 0]);
  b.box('chest', 0.42 * wide, 0.34, 0.24, robe, [0, 0.15, 0], { taper: [1.05, 0.8] });
  // μανδύας στην πλάτη ως τα γόνατα
  b.box('chest', 0.46 * wide, 0.95, 0.04, robeShade, [0, -0.2, -0.13], { taper: [1, 1.25] });
  // ώμοι με κάπα
  b.box('chest', 0.52 * wide, 0.12, 0.28, robeShade, [0, 0.28, 0], { taper: [0.8, 1] });
  // κουκούλα: πρόσωπο στη σκιά
  b.add('neck', new THREE.CylinderGeometry(0.06, 0.07, 0.12, 6), face, mat4([0, 0.04, 0]));
  b.box('head', 0.19, 0.21, 0.2, face, [0, 0.11, 0]);
  if (mask) {
    b.box('head', 0.17, 0.2, 0.04, PAL.blueGrey2, [0, 0.11, 0.1], { taper: [1, 0.8] });
    b.box('head', 0.12, 0.012, 0.01, 0x15181c, [0, 0.13, 0.121]);
  }
  b.box('head', 0.27, 0.06, 0.29, hood, [0, 0.245, -0.01]);
  for (const s of [-1, 1]) b.box('head', 0.05, 0.3, 0.29, hood, [0.12 * s, 0.1, -0.01]);
  b.box('head', 0.27, 0.32, 0.06, hood, [0, 0.1, -0.13]);
  const tip = new THREE.ConeGeometry(0.08, 0.18, 4);
  b.add('head', tip, hood, mat4([0, 0.3, -0.12], [-0.9, Math.PI / 4, 0]));
  b.box('head', 0.25, 0.05, 0.05, hood, [0, 0.27, 0.12]);
  // σύμβολο του Τάγματος στο στήθος (επινοημένο: εξάγωνο με κλειστό μάτι)
  const k = new Kit();
  orderSigil(k, 0.07, [0, 0.17, 0.125], 0, PAL.orderGlow, 'glow');
  b.kit('chest', k);
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    b.box(`upperArm${S}`, 0.13 * wide, 0.32, 0.13, robe, [0, -0.14, 0], { taper: [1, 1.1] });
    b.box(`lowerArm${S}`, 0.12 * wide, 0.27, 0.12, robe, [0, -0.13, 0], { taper: [1, 1.2] });
    b.box(`hand${S}`, 0.08, 0.09, 0.09, 0x3a3530, [0, -0.045, 0.005]);
    void s;
  }
  legs(b, { pants: robeShade, boot: 0x1a1a1c, wide });
  return b;
}

function wardenBody() {
  const b = robedBody({ robe: PAL.robeDark, robeShade: 0x1b1e24, hood: 0x22262d, face: 0x08090b, wide: 1.15, mask: true });
  // μεταλλικοί ώμοι
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    b.box(`upperArm${S}`, 0.17, 0.1, 0.18, PAL.blueGrey, [0.02 * s, 0.0, 0], { taper: [0.7, 1] });
  }
  b.box('hips', 0.48, 0.06, 0.3, 0x3a3f48, [0, 0.07, 0]);
  return b;
}

function acolyteBody() {
  return robedBody({ robe: PAL.robe, robeShade: 0x8d939c, hood: 0xa8aeb7, face: 0x050608 });
}

function rivalBody() {
  const b = new Body();
  const L = PAL.leather;
  b.box('hips', 0.32, 0.2, 0.2, L, [0, -0.02, 0]);
  b.box('hips', 0.34, 0.065, 0.22, 0x26282d, [0, 0.07, 0]);
  b.box('spine', 0.29, 0.24, 0.19, L, [0, 0.11, 0]);
  b.box('chest', 0.4, 0.34, 0.22, L, [0, 0.15, 0], { taper: [1.05, 0.78] });
  // μανδύας του Τάγματος πάνω από τα δερμάτινα
  b.box('chest', 0.46, 0.12, 0.26, 0x5a626e, [0, 0.29, 0], { taper: [0.85, 1] });
  b.box('chest', 0.48, 1.05, 0.04, 0x4a515c, [0, -0.25, -0.13], { taper: [1, 1.3] });
  b.box('hips', 0.42, 0.42, 0.04, 0x4a515c, [0.0, -0.28, -0.13], { taper: [1.1, 1.3] });
  const k = new Kit();
  orderSigil(k, 0.11, [0, -0.05, -0.155], Math.PI, PAL.orderGlow, 'glow');
  b.kit('chest', k);
  b.add('neck', new THREE.CylinderGeometry(0.055, 0.065, 0.12, 6), PAL.corpse, mat4([0, 0.04, 0]));
  b.box('head', 0.2, 0.17, 0.22, PAL.corpse, [0, 0.14, 0]);
  b.box('head', 0.17, 0.08, 0.2, PAL.corpse, [0, 0.03, 0.005], { taper: [1, 0.8] });
  corpseFace(b, { cracks: true });
  longHair(b, PAL.silver);
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    b.box(`upperArm${S}`, 0.12, 0.12, 0.13, 0x5a626e, [0, -0.02, 0]);
    b.box(`upperArm${S}`, 0.1, 0.3, 0.1, L, [0, -0.15, 0]);
    addSpikedBracer(b, `lowerArm${S}`, s);
    b.box(`lowerArm${S}`, 0.085, 0.08, 0.085, PAL.skin, [0, -0.03, 0]);
    b.box(`hand${S}`, 0.08, 0.095, 0.09, PAL.skin, [0, -0.045, 0.005]);
  }
  legs(b, { pants: L, boot: 0x0b0b0d });
  return b;
}

// ---------------------------------------------------------------- SkinnedMesh
function skinBody(body, { bones, list }) {
  const root = new THREE.Group();
  root.add(bones.hips);
  root.updateMatrixWorld(true);
  const byBucket = {};
  for (const p of body.parts) {
    const bi = BONE_NAMES.indexOf(p.bone);
    const bone = bones[p.bone];
    const m = bone.matrixWorld.clone();
    let g;
    if (p.ready) { g = p.geo.clone(); g.applyMatrix4(m); }
    else g = prep(p.geo, p.color, m.multiply(p.matrix));
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    (byBucket[p.bucket] ||= []).push(g);
  }
  const skeleton = new THREE.Skeleton(list);
  const meshes = [];
  for (const k of Object.keys(byBucket)) {
    const geo = mergeGeometries(byBucket[k], false);
    const mesh = new THREE.SkinnedMesh(geo, material(k === 'glow' ? 'skinnedGlow' : 'skinned'));
    mesh.name = `body_${k}`;
    mesh.castShadow = k !== 'glow';
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.bind(skeleton);
    meshes.push(mesh);
  }
  return root;
}

// ---------------------------------------------------------------- κινήσεις
const BASE = {
  upperArmL: [0.05, 0, 0.12], upperArmR: [0.05, 0, -0.12],
  lowerArmL: [-0.15, 0, 0], lowerArmR: [-0.15, 0, 0], handR: [0.3, 0, 0],
};
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Καθρέφτισμα στάσης αριστερά↔δεξιά. */
function mirror(p) {
  const o = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'y' || k === 'z' || k === 'x') { o[k] = k === 'x' ? -v : v; continue; }
    const nk = k.endsWith('L') ? `${k.slice(0, -1)}R` : k.endsWith('R') ? `${k.slice(0, -1)}L` : k;
    o[nk] = [v[0], -v[1], -v[2]];
  }
  return o;
}

/**
 * Φτιάχνει AnimationClip. frames: [[t (0..1), pose]], pose = { bone: [x,y,z], y: Δύψος λεκάνης, z: Δz λεκάνης }.
 * Κάθε στάση ξεκινά από τη BASE. Όλα τα οστά έχουν track σε κάθε clip.
 */
function makeClip(name, dur, frames) {
  const times = frames.map((f) => f[0] * dur);
  const tracks = [];
  for (const bone of BONE_NAMES) {
    const vals = [];
    let prev = null;
    for (const [, pose] of frames) {
      const r = pose[bone] || BASE[bone] || [0, 0, 0];
      _e.set(r[0], r[1], r[2]);
      _q.setFromEuler(_e);
      if (prev && prev.dot(_q) < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      prev = _q.clone();
      vals.push(_q.x, _q.y, _q.z, _q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, vals));
  }
  const pv = [];
  for (const [, pose] of frames) pv.push(pose.x || 0, HIPS_Y + (pose.y || 0), pose.z || 0);
  tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, pv));
  return new THREE.AnimationClip(name, dur, tracks);
}

const P = (o) => ({ ...BASE, ...o });

function gait({ leg, knee, arm, elbow, lean, bounce, kick = 0.3 }) {
  // t=0: αριστερό πόδι μπροστά (επαφή), t=.25 πέρασμα, t=.5 δεξί μπροστά
  const contact = P({
    upperLegL: [-leg, 0, 0], lowerLegL: [kick * 0.4, 0, 0], footL: [leg * 0.4, 0, 0],
    upperLegR: [leg * 0.8, 0, 0], lowerLegR: [knee * 0.6, 0, 0], footR: [0.2, 0, 0],
    upperArmL: [arm, 0, 0.12], upperArmR: [-arm, 0, -0.12], lowerArmL: [-elbow, 0, 0], lowerArmR: [-elbow * 1.2, 0, 0],
    spine: [lean, 0.06, 0], chest: [lean * 0.4, -0.1, 0], y: 0,
  });
  const pass = P({
    upperLegL: [0.15, 0, 0], lowerLegL: [0.1, 0, 0], footL: [-0.1, 0, 0],
    upperLegR: [-leg * 0.4, 0, 0], lowerLegR: [knee, 0, 0], footR: [0.1, 0, 0],
    upperArmL: [0, 0, 0.12], upperArmR: [0, 0, -0.12], lowerArmL: [-elbow, 0, 0], lowerArmR: [-elbow, 0, 0],
    spine: [lean, 0, 0], chest: [lean * 0.4, 0, 0], y: bounce,
  });
  return [[0, contact], [0.25, pass], [0.5, mirror(contact)], [0.75, mirror(pass)], [1, contact]];
}

const GUARD = P({
  upperArmL: [-0.55, 0, 0.3], lowerArmL: [-1.9, 0, 0], upperArmR: [-0.55, 0, -0.3], lowerArmR: [-1.9, 0, 0],
  spine: [0.1, 0, 0], upperLegL: [-0.25, 0, 0], lowerLegL: [0.3, 0, 0], upperLegR: [0.15, 0, 0], lowerLegR: [0.25, 0, 0], y: -0.04,
});
const STANCE = { upperLegL: [-0.25, 0, 0], lowerLegL: [0.3, 0, 0], footL: [-0.05, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.25, 0, 0], footR: [-0.4, 0, 0], y: -0.05 };

function heroClips() {
  const c = {};
  c.Idle = makeClip('Idle', 2.6, [
    [0, P({ chest: [0.02, 0, 0], head: [0.03, 0, 0], hair: [0.02, 0, 0] })],
    [0.5, P({ chest: [-0.03, 0, 0], head: [-0.02, 0.05, 0], hair: [0.1, 0, 0.03], upperArmL: [0.05, 0, 0.16], upperArmR: [0.05, 0, -0.16], y: -0.012 })],
    [1, P({ chest: [0.02, 0, 0], head: [0.03, 0, 0], hair: [0.02, 0, 0] })],
  ]);
  c.Walk = makeClip('Walk', 1.0, gait({ leg: 0.45, knee: 0.8, arm: 0.35, elbow: 0.2, lean: 0.04, bounce: 0.03 }));
  c.Run = makeClip('Run', 0.7, gait({ leg: 0.85, knee: 1.6, arm: 0.85, elbow: 1.3, lean: 0.22, bounce: 0.06, kick: 0.6 }).map(([t, p]) => [t, { ...p, hair: [0.35, 0, 0] }]));
  c.Sprint = makeClip('Sprint', 0.52, gait({ leg: 1.05, knee: 1.9, arm: 1.1, elbow: 1.5, lean: 0.38, bounce: 0.08, kick: 0.8 }).map(([t, p]) => [t, { ...p, hair: [0.6, 0, 0] }]));
  const crouch = P({ upperLegL: [-0.7, 0, 0], lowerLegL: [1.2, 0, 0], footL: [-0.5, 0, 0], upperLegR: [-0.7, 0, 0], lowerLegR: [1.2, 0, 0], footR: [-0.5, 0, 0], spine: [0.3, 0, 0], upperArmL: [0.5, 0, 0.2], upperArmR: [0.5, 0, -0.2], y: -0.2 });
  const air = P({ upperLegL: [-0.6, 0, 0], lowerLegL: [0.9, 0, 0], upperLegR: [0.1, 0, 0], lowerLegR: [0.6, 0, 0], upperArmL: [-0.4, 0, 0.9], upperArmR: [-0.4, 0, -0.9], lowerArmL: [-0.5, 0, 0], lowerArmR: [-0.5, 0, 0], hair: [0.4, 0, 0] });
  c.Jump = makeClip('Jump', 0.4, [[0, crouch], [0.45, P({ upperArmL: [-2.4, 0, 0.3], upperArmR: [-2.4, 0, -0.3], spine: [-0.1, 0, 0], footL: [0.6, 0, 0], footR: [0.6, 0, 0], y: 0.04 })], [1, air]]);
  c.Fall = makeClip('Fall', 0.8, [[0, air], [0.5, { ...air, upperArmL: [-0.6, 0, 1.1], upperArmR: [-0.2, 0, -0.8], hair: [-0.5, 0, 0] }], [1, air]]);
  c.Land = makeClip('Land', 0.2, [[0, air], [0.35, crouch], [1, P({ y: 0 })]]);
  const tuck = { upperLegL: [-2.0, 0, 0], lowerLegL: [2.2, 0, 0], upperLegR: [-2.0, 0, 0], lowerLegR: [2.2, 0, 0], upperArmL: [-1.0, 0, 0.3], upperArmR: [-1.0, 0, -0.3], lowerArmL: [-1.6, 0, 0], lowerArmR: [-1.6, 0, 0], spine: [0.6, 0, 0], chest: [0.4, 0, 0], head: [0.5, 0, 0] };
  c.Roll = makeClip('Roll', 0.5, [
    [0, P({ ...crouch })],
    [0.25, P({ ...tuck, hips: [Math.PI * 0.5, 0, 0], y: -0.45, z: 0.3 })],
    [0.5, P({ ...tuck, hips: [Math.PI, 0, 0], y: -0.55, z: 0.1 })],
    [0.75, P({ ...tuck, hips: [Math.PI * 1.5, 0, 0], y: -0.45, z: -0.1 })],
    [1, P({ ...crouch, hips: [Math.PI * 2, 0, 0], y: -0.1 })],
  ]);
  // γροθιές: κορύφωση στο 0.3
  const jab = (S, sign) => P({ ...GUARD, ...(S === 'R'
    ? { upperArmR: [-1.55, 0, 0.05], lowerArmR: [-0.1, 0, 0], chest: [0.05, 0.45, 0], spine: [0.1, 0.2, 0] }
    : { upperArmL: [-1.55, 0, -0.05], lowerArmL: [-0.1, 0, 0], chest: [0.05, -0.45, 0], spine: [0.1, -0.2, 0] }) });
  const wind = (S) => P({ ...GUARD, chest: [0, S === 'R' ? -0.25 : 0.25, 0] });
  c.AttackFist1 = makeClip('AttackFist1', 0.5, [[0, GUARD], [0.15, wind('R')], [0.3, jab('R')], [0.55, jab('R')], [1, GUARD]]);
  c.AttackFist2 = makeClip('AttackFist2', 0.5, [[0, GUARD], [0.15, wind('L')], [0.3, { ...jab('L'), upperArmL: [-1.4, 0.0, -0.9], lowerArmL: [-1.0, 0, 0] }], [0.55, jab('L')], [1, GUARD]]);
  c.AttackFist3 = makeClip('AttackFist3', 0.55, [[0, GUARD], [0.15, { ...GUARD, spine: [0.3, -0.2, 0], y: -0.12, upperArmR: [0.4, 0, -0.2], lowerArmR: [-1.8, 0, 0] }],
    [0.3, { ...GUARD, spine: [-0.15, 0.3, 0], upperArmR: [-2.4, 0, -0.1], lowerArmR: [-1.2, 0, 0], y: 0.03 }], [0.6, GUARD], [1, GUARD]]);
  c.HeavyFist = makeClip('HeavyFist', 0.9, [[0, GUARD],
    [0.35, { ...GUARD, chest: [-0.1, -0.7, 0], spine: [0, -0.3, 0], upperArmR: [0.6, 0, -0.5], lowerArmR: [-2.0, 0, 0], y: -0.1 }],
    [0.5, { ...GUARD, chest: [0.15, 0.7, 0], spine: [0.25, 0.3, 0], upperArmR: [-1.6, 0, 0.1], lowerArmR: [0, 0, 0], upperLegL: [-0.6, 0, 0], lowerLegL: [0.6, 0, 0], y: -0.1, z: 0.15 }],
    [0.7, { ...GUARD, chest: [0.15, 0.6, 0], upperArmR: [-1.5, 0, 0.1], lowerArmR: [-0.1, 0, 0], y: -0.08, z: 0.15 }], [1, GUARD]]);
  // σπαθί (δεξί χέρι)
  const swordReady = P({ ...STANCE, upperArmR: [-0.6, 0, -0.35], lowerArmR: [-0.8, 0, 0], handR: [0.6, 0, 0], upperArmL: [-0.3, 0, 0.3], lowerArmL: [-1.2, 0, 0] });
  c.AttackSword1 = makeClip('AttackSword1', 0.6, [[0, swordReady],
    [0.15, { ...swordReady, chest: [0, -0.6, 0], spine: [0, -0.25, 0], upperArmR: [-1.3, 0, -1.2], lowerArmR: [-0.5, 0, 0], handR: [1.2, 0, 0] }],
    [0.3, { ...swordReady, chest: [0.1, 0.6, 0], spine: [0.1, 0.3, 0], upperArmR: [-1.4, 0, 0.6], lowerArmR: [-0.2, 0, 0], handR: [1.4, 0, 0] }],
    [0.5, { ...swordReady, chest: [0.1, 0.7, 0], upperArmR: [-1.0, 0, 0.9], lowerArmR: [-0.4, 0, 0], handR: [1.2, 0, 0] }], [1, swordReady]]);
  c.AttackSword2 = makeClip('AttackSword2', 0.6, [[0, swordReady],
    [0.15, { ...swordReady, chest: [0, 0.6, 0], spine: [0, 0.25, 0], upperArmR: [-1.2, 0, 0.7], lowerArmR: [-1.3, 0, 0], handR: [1.3, 0, 0] }],
    [0.3, { ...swordReady, chest: [0.1, -0.55, 0], spine: [0.1, -0.3, 0], upperArmR: [-1.5, 0, -1.1], lowerArmR: [-0.1, 0, 0], handR: [1.4, 0, 0] }],
    [0.5, { ...swordReady, chest: [0.1, -0.6, 0], upperArmR: [-1.0, 0, -1.3], lowerArmR: [-0.3, 0, 0], handR: [1.1, 0, 0] }], [1, swordReady]]);
  c.HeavySword = makeClip('HeavySword', 1.0, [[0, swordReady],
    [0.35, { ...swordReady, spine: [-0.15, 0, 0], chest: [-0.2, 0, 0], upperArmR: [-2.9, 0, 0.15], lowerArmR: [-0.6, 0, 0], handR: [1.0, 0, 0], upperArmL: [-2.9, 0, -0.25], lowerArmL: [-0.6, 0, 0], hair: [-0.2, 0, 0] }],
    [0.5, { ...swordReady, spine: [0.35, 0, 0], chest: [0.3, 0, 0], upperArmR: [-1.1, 0, 0.2], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-1.1, 0, -0.3], lowerArmL: [-0.2, 0, 0], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.16, z: 0.15, hair: [0.5, 0, 0] }],
    [0.7, { ...swordReady, spine: [0.35, 0, 0], chest: [0.3, 0, 0], upperArmR: [-0.9, 0, 0.2], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-0.9, 0, -0.3], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.16, z: 0.15 }],
    [1, swordReady]]);
  // πυρσός
  const torchReady = P({ ...STANCE, upperArmR: [-0.7, 0, -0.25], lowerArmR: [-1.1, 0, 0], handR: [-0.1, 0, 0], upperArmL: [-0.2, 0, 0.3], lowerArmL: [-0.9, 0, 0] });
  c.AttackTorch = makeClip('AttackTorch', 0.6, [[0, torchReady],
    [0.15, { ...torchReady, chest: [-0.1, -0.4, 0], upperArmR: [-2.6, 0, -0.3], lowerArmR: [-0.9, 0, 0], handR: [0.6, 0, 0] }],
    [0.3, { ...torchReady, chest: [0.2, 0.35, 0], spine: [0.15, 0.2, 0], upperArmR: [-1.0, 0, 0.3], lowerArmR: [-0.2, 0, 0], handR: [1.3, 0, 0] }],
    [0.5, { ...torchReady, chest: [0.2, 0.4, 0], upperArmR: [-0.8, 0, 0.4], lowerArmR: [-0.3, 0, 0], handR: [1.1, 0, 0] }], [1, torchReady]]);
  c.HeavyTorch = makeClip('HeavyTorch', 1.0, [[0, torchReady],
    [0.35, { ...torchReady, chest: [-0.2, -0.9, 0], spine: [0, -0.4, 0], upperArmR: [-1.4, 0, -1.4], lowerArmR: [-0.3, 0, 0], handR: [1.0, 0, 0], y: -0.08, hair: [0.2, 0, 0.3] }],
    [0.5, { ...torchReady, chest: [0.2, 0.9, 0], spine: [0.2, 0.45, 0], upperArmR: [-1.5, 0, 0.9], lowerArmR: [0, 0, 0], handR: [1.4, 0, 0], upperLegL: [-0.6, 0, 0], lowerLegL: [0.7, 0, 0], y: -0.14, z: 0.15, hair: [0.3, 0, -0.4] }],
    [0.7, { ...torchReady, chest: [0.2, 1.0, 0], spine: [0.2, 0.45, 0], upperArmR: [-1.2, 0, 1.1], lowerArmR: [-0.2, 0, 0], handR: [1.2, 0, 0], y: -0.12, z: 0.15 }], [1, torchReady]]);
  const burn = P({ ...STANCE, upperArmR: [-1.35, 0, -0.05], lowerArmR: [-0.45, 0, 0], handR: [0.2, 0, 0], upperArmL: [-1.7, 0, 0.5], lowerArmL: [-1.9, 0, 0], head: [0.1, -0.15, 0], spine: [0.15, 0, 0] });
  c.BurnHold = makeClip('BurnHold', 1.2, [[0, burn], [0.5, { ...burn, upperArmR: [-1.25, 0.08, -0.12], handR: [0.35, 0, 0], head: [0.05, -0.25, 0], hair: [0.1, 0, 0.1] }], [1, burn]]);
  c.Pickup = makeClip('Pickup', 0.6, [[0, P({})],
    [0.45, P({ spine: [0.6, 0, 0], chest: [0.35, 0, 0], upperLegL: [-1.1, 0, 0], lowerLegL: [1.7, 0, 0], footL: [-0.6, 0, 0], upperLegR: [-0.4, 0, 0], lowerLegR: [1.6, 0, 0], footR: [-0.5, 0, 0], upperArmR: [-1.2, 0, -0.1], lowerArmR: [-0.2, 0, 0], y: -0.38, hair: [0.4, 0, 0] })],
    [0.6, P({ spine: [0.55, 0, 0], chest: [0.3, 0, 0], upperLegL: [-1.0, 0, 0], lowerLegL: [1.6, 0, 0], upperLegR: [-0.4, 0, 0], lowerLegR: [1.5, 0, 0], upperArmR: [-1.0, 0, -0.1], lowerArmR: [-1.0, 0, 0], y: -0.35 })],
    [1, P({})]]);
  c.Hit = makeClip('Hit', 0.25, [[0, P({})], [0.3, P({ spine: [-0.3, 0.15, 0], chest: [-0.2, 0, 0], head: [-0.4, 0.2, 0], upperArmL: [-0.6, 0, 0.7], upperArmR: [-0.4, 0, -0.8], hair: [-0.4, 0, 0], y: -0.05, z: -0.08 })], [1, P({})]]);
  const deadPose = P({ hips: [-Math.PI / 2, 0, 0.1], spine: [0.1, 0, 0], head: [-0.2, 0.6, 0], upperArmL: [-0.3, 0, 1.4], upperArmR: [-0.2, 0, -1.2], lowerArmL: [-0.4, 0, 0], upperLegL: [-0.1, 0, 0.15], upperLegR: [0.0, 0, -0.1], lowerLegR: [0.3, 0, 0], hair: [0.6, 0, 0.3], y: -0.82, z: -0.3 });
  c.Death = makeClip('Death', 1.2, [[0, P({})],
    [0.25, P({ spine: [0.3, 0, 0], head: [0.4, 0, 0], upperLegL: [-0.8, 0, 0], lowerLegL: [1.6, 0, 0], upperLegR: [-0.5, 0, 0], lowerLegR: [1.8, 0, 0], upperArmL: [0.2, 0, 0.3], upperArmR: [0.2, 0, -0.3], y: -0.35 })],
    [0.55, P({ hips: [-0.9, 0, 0], spine: [0.2, 0, 0], head: [0.3, 0, 0], upperLegL: [-0.9, 0, 0], lowerLegL: [1.4, 0, 0], upperLegR: [-0.6, 0, 0], lowerLegR: [1.4, 0, 0], upperArmL: [-0.5, 0, 0.9], upperArmR: [-0.5, 0, -0.9], y: -0.5, z: -0.15 })],
    [0.8, { ...deadPose, head: [-0.5, 0.6, 0], y: -0.78 }], [1, deadPose]]);
  const seat = P({ upperLegL: [-1.5, 0, 0.05], lowerLegL: [1.45, 0, 0], upperLegR: [-1.5, 0, -0.05], lowerLegR: [1.45, 0, 0], upperArmL: [-1.0, 0, 0.15], lowerArmL: [-0.9, 0, 0], upperArmR: [-1.0, 0, -0.15], lowerArmR: [-0.9, 0, 0], spine: [-0.08, 0, 0], y: -HIPS_Y + 0.12 });
  c.Drive = makeClip('Drive', 2.0, [[0, seat], [0.5, { ...seat, head: [0.05, 0.1, 0], hair: [0.1, 0, 0] }], [1, seat]]);
  return c;
}

function guardClips() {
  const c = {};
  const ready = P({ upperArmR: [-0.5, 0, -0.2], lowerArmR: [-0.7, 0, 0], handR: [-0.3, 0, 0], upperArmL: [0.05, 0, 0.18] });
  c.Idle = makeClip('Idle', 3.0, [[0, ready], [0.5, { ...ready, chest: [-0.03, 0, 0], head: [0, 0.25, 0], y: -0.01 }], [1, ready]]);
  c.Walk = makeClip('Walk', 1.2, gait({ leg: 0.38, knee: 0.7, arm: 0.25, elbow: 0.2, lean: 0.04, bounce: 0.025 }).map(([t, p]) => [t, { ...p, upperArmR: [-0.5, 0, -0.2], lowerArmR: [-0.7, 0, 0], handR: [-0.3, 0, 0] }]));
  c.Run = makeClip('Run', 0.75, gait({ leg: 0.8, knee: 1.5, arm: 0.7, elbow: 1.2, lean: 0.25, bounce: 0.06, kick: 0.5 }).map(([t, p]) => [t, { ...p, upperArmR: [-0.9, 0, -0.25], lowerArmR: [-1.0, 0, 0], handR: [-0.3, 0, 0] }]));
  const alert = P({ ...STANCE, upperArmR: [-1.2, 0, -0.3], lowerArmR: [-0.9, 0, 0], handR: [-0.2, 0, 0], upperArmL: [-0.9, 0, 0.6], lowerArmL: [-0.6, 0, 0], head: [-0.15, 0, 0], spine: [0.1, 0, 0] });
  c.Alert = makeClip('Alert', 0.8, [[0, ready], [0.3, { ...alert, head: [-0.2, 0.3, 0] }], [0.6, { ...alert, head: [-0.2, -0.2, 0] }], [1, alert]]);
  c.Attack = makeClip('Attack', 1.0, [[0, alert],
    [0.3, { ...alert, chest: [-0.2, -0.4, 0], upperArmR: [-2.8, 0, -0.2], lowerArmR: [-0.8, 0, 0], handR: [0.4, 0, 0] }],
    [0.45, { ...alert, chest: [0.3, 0.4, 0], spine: [0.25, 0.2, 0], upperArmR: [-0.9, 0, 0.3], lowerArmR: [-0.1, 0, 0], handR: [1.2, 0, 0], y: -0.08, z: 0.12 }],
    [0.65, { ...alert, chest: [0.3, 0.4, 0], spine: [0.25, 0.2, 0], upperArmR: [-0.7, 0, 0.3], lowerArmR: [-0.2, 0, 0], handR: [1.1, 0, 0], y: -0.08, z: 0.12 }], [1, alert]]);
  c.Hit = makeClip('Hit', 0.3, [[0, alert], [0.3, { ...alert, spine: [-0.35, -0.2, 0], chest: [-0.2, 0, 0], head: [-0.4, -0.2, 0], upperArmL: [-0.6, 0, 0.9], y: -0.05, z: -0.1 }], [1, alert]]);
  const face = P({ hips: [Math.PI / 2, 0, 0], spine: [0.05, 0, 0], head: [-0.6, 0.7, 0], upperArmL: [-2.6, 0, 0.5], upperArmR: [-1.0, 0, -1.1], upperLegL: [0.1, 0, 0.1], upperLegR: [0.05, 0, -0.1], lowerLegL: [0.4, 0, 0], y: -0.83, z: 0.4 });
  c.Death = makeClip('Death', 1.3, [[0, alert],
    [0.2, P({ spine: [-0.3, 0, 0], head: [-0.5, 0, 0], upperArmL: [-0.4, 0, 0.8], upperArmR: [-0.4, 0, -0.8], y: -0.04 })],
    [0.5, P({ spine: [0.4, 0, 0], head: [0.3, 0, 0], upperLegL: [-1.2, 0, 0], lowerLegL: [1.9, 0, 0], upperLegR: [-0.2, 0, 0], lowerLegR: [2.0, 0, 0], footR: [0.4, 0, 0], y: -0.42 })],
    [0.8, { ...face, hips: [1.0, 0, 0], y: -0.6, z: 0.2, upperLegL: [-0.8, 0, 0], lowerLegL: [1.2, 0, 0] }], [1, face]]);
  return c;
}

function rivalClips() {
  const c = {};
  const ready = P({ ...STANCE, upperArmR: [-0.75, 0, -0.2], lowerArmR: [-0.6, 0, 0], handR: [0.9, 0, 0], upperArmL: [-0.75, 0, -0.35], lowerArmL: [-0.7, 0, 0], spine: [0.12, 0, 0], head: [-0.05, 0, 0] });
  c.Idle = makeClip('Idle', 2.4, [[0, ready], [0.5, { ...ready, chest: [-0.05, 0, 0], head: [-0.1, 0.1, 0], hair: [0.15, 0, 0.05], y: -0.06 }], [1, ready]]);
  const hold = { upperArmR: [-0.75, 0, -0.2], lowerArmR: [-0.6, 0, 0], handR: [0.9, 0, 0], upperArmL: [-0.75, 0, -0.35], lowerArmL: [-0.7, 0, 0] };
  c.Walk = makeClip('Walk', 1.1, gait({ leg: 0.42, knee: 0.75, arm: 0, elbow: 0, lean: 0.08, bounce: 0.03 }).map(([t, p]) => [t, { ...p, ...hold }]));
  c.Run = makeClip('Run', 0.7, gait({ leg: 0.85, knee: 1.6, arm: 0, elbow: 0, lean: 0.3, bounce: 0.06, kick: 0.6 }).map(([t, p]) => [t, { ...p, ...hold, hair: [0.4, 0, 0] }]));
  const high = { ...ready, chest: [-0.2, -0.5, 0], spine: [-0.05, -0.3, 0], upperArmR: [-2.7, 0, -0.6], lowerArmR: [-0.5, 0, 0], handR: [0.8, 0, 0], upperArmL: [-2.7, 0, -0.1], lowerArmL: [-0.6, 0, 0], hair: [-0.2, 0, 0] };
  const low = { ...ready, chest: [0.3, 0.6, 0], spine: [0.3, 0.3, 0], upperArmR: [-0.6, 0, 0.6], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-0.6, 0, 0.2], lowerArmL: [-0.2, 0, 0], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.18, z: 0.2, hair: [0.5, 0, 0] };
  c.Slash1 = makeClip('Slash1', 1.0, [[0, ready], [0.4, high], [0.5, low], [0.7, { ...low, upperArmR: [-0.4, 0, 0.7] }], [1, ready]]);
  const lowL = { ...ready, chest: [0.25, 0.7, 0], spine: [0.2, 0.3, 0], upperArmR: [-0.5, 0, 0.9], lowerArmR: [-0.2, 0, 0], handR: [1.4, 0, 0], upperArmL: [-0.5, 0, 0.5], y: -0.15 };
  const highR = { ...ready, chest: [-0.15, -0.7, 0], spine: [-0.05, -0.35, 0], upperArmR: [-2.4, 0, -1.2], lowerArmR: [-0.3, 0, 0], handR: [1.2, 0, 0], upperArmL: [-2.2, 0, -0.7], lowerArmL: [-0.4, 0, 0], y: 0.02, z: 0.15 };
  c.Slash2 = makeClip('Slash2', 1.0, [[0, low], [0.4, lowL], [0.5, highR], [0.7, highR], [1, ready]]);
  const crouch = { ...ready, upperLegL: [-1.1, 0, 0], lowerLegL: [1.8, 0, 0], footL: [-0.7, 0, 0], upperLegR: [-0.8, 0, 0], lowerLegR: [1.9, 0, 0], footR: [-0.9, 0, 0], spine: [0.5, 0, 0], y: -0.4 };
  c.LeapStart = makeClip('LeapStart', 0.8, [[0, ready], [0.6, crouch], [1, { ...high, upperLegL: [-0.9, 0, 0], lowerLegL: [1.5, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.9, 0, 0], y: 0.1, hair: [-0.6, 0, 0] }]]);
  c.LeapLand = makeClip('LeapLand', 0.8, [[0, { ...high, y: 0.05 }], [0.25, { ...low, ...crouch, upperArmR: [-0.4, 0, 0.1], lowerArmR: [0, 0, 0], handR: [1.6, 0, 0], upperArmL: [-0.4, 0, -0.1], spine: [0.7, 0, 0], y: -0.45 }],
    [0.6, { ...crouch, upperArmR: [-0.4, 0, 0.1], handR: [1.6, 0, 0], spine: [0.6, 0, 0], y: -0.42 }], [1, ready]]);
  const scream = P({ ...STANCE, head: [-0.7, 0, 0], neck: [-0.35, 0, 0], chest: [-0.35, 0, 0], spine: [-0.1, 0, 0], upperArmL: [-0.4, 0, 1.3], lowerArmL: [-0.8, 0, 0], upperArmR: [-0.4, 0, -1.3], lowerArmR: [-0.8, 0, 0], handR: [0.9, 0, 0], hair: [-0.6, 0, 0] });
  c.Scream = makeClip('Scream', 1.2, [[0, ready], [0.3, { ...scream, head: [-0.5, 0, 0] }], [0.55, scream], [0.75, { ...scream, head: [-0.75, 0.1, 0], hair: [-0.4, 0, 0.1] }], [0.9, scream], [1, ready]]);
  c.Hit = makeClip('Hit', 0.3, [[0, ready], [0.3, { ...ready, spine: [-0.3, 0.2, 0], head: [-0.4, 0.2, 0], hair: [-0.4, 0, 0], z: -0.1 }], [1, ready]]);
  const hunch = { ...ready, spine: [0.6, 0.1, 0], chest: [0.3, 0, 0], head: [0.4, 0, 0], upperArmR: [0.1, 0, -0.3], lowerArmR: [-0.3, 0, 0], handR: [0.5, 0, 0], upperArmL: [0.2, 0, 0.4], upperLegL: [-0.5, 0, 0], lowerLegL: [0.9, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.8, 0, 0], y: -0.2, hair: [0.6, 0, 0] };
  c.Stagger = makeClip('Stagger', 1.2, [[0, ready], [0.15, { ...hunch, spine: [-0.3, 0, 0], head: [-0.5, 0, 0], z: -0.2, y: -0.05 }], [0.4, { ...hunch, z: -0.3 }], [0.7, { ...hunch, spine: [0.5, -0.2, 0], z: -0.3 }], [1, ready]]);
  const kneel = { ...ready, upperLegL: [-1.4, 0, 0], lowerLegL: [1.5, 0, 0], footL: [0, 0, 0], upperLegR: [0.1, 0, 0], lowerLegR: [1.6, 0, 0], footR: [0.2, 0, 0], spine: [0.3, 0, 0], head: [0.4, 0, 0], upperArmR: [0.2, 0, -0.2], handR: [1.4, 0, 0], upperArmL: [0.3, 0, 0.3], y: -0.5 };
  const down = P({ hips: [Math.PI / 2, 0.3, 0], head: [-0.4, 0.8, 0], upperArmL: [-2.8, 0, 0.3], upperArmR: [-0.6, 0, -1.3], upperLegL: [0.05, 0, 0.1], lowerLegL: [0.3, 0, 0], upperLegR: [0.1, 0, -0.1], hair: [1.0, 0, 0.3], y: -0.83, z: 0.5 });
  c.Death = makeClip('Death', 2.0, [[0, ready], [0.15, { ...scream, head: [-0.8, 0, 0] }], [0.45, kneel], [0.6, kneel], [0.85, { ...down, hips: [1.0, 0.2, 0], y: -0.55, z: 0.3 }], [1, down]]);
  return c;
}

// ---------------------------------------------------------------- πρότυπα
const KINDS = {
  hero: { height: 1.85, body: heroBody, clips: heroClips },
  acolyte: { height: 1.8, body: acolyteBody, clips: guardClips },
  warden: { height: 1.9, body: wardenBody, clips: guardClips },
  rival: { height: 2.05, body: rivalBody, clips: rivalClips },
};
export const CLIP_NAMES = {
  hero: ['Idle', 'Walk', 'Run', 'Sprint', 'Jump', 'Fall', 'Land', 'Roll', 'AttackFist1', 'AttackFist2', 'AttackFist3', 'HeavyFist', 'AttackSword1', 'AttackSword2', 'HeavySword', 'AttackTorch', 'HeavyTorch', 'BurnHold', 'Pickup', 'Hit', 'Death', 'Drive'],
  acolyte: ['Idle', 'Walk', 'Run', 'Alert', 'Attack', 'Hit', 'Death'],
  warden: ['Idle', 'Walk', 'Run', 'Alert', 'Attack', 'Hit', 'Death'],
  rival: ['Idle', 'Walk', 'Run', 'Slash1', 'Slash2', 'LeapStart', 'LeapLand', 'Scream', 'Hit', 'Stagger', 'Death'],
};

/** Φτιάχνει το πρότυπο (root, clips) ενός τύπου. Το root είναι έτοιμο για SkeletonUtils.clone. */
export function buildCharacterTemplate(kind) {
  const def = KINDS[kind] || KINDS.hero;
  const sk = makeSkeleton();
  const armature = skinBody(def.body(), sk);
  armature.name = 'Armature';
  const s = def.height / 1.85;
  armature.scale.setScalar(s);
  // sockets
  const handR = new THREE.Object3D();
  handR.name = 'socket_handR';
  handR.position.set(0, -0.06, 0.01);
  handR.rotation.x = Math.PI / 2;
  sk.bones.handR.add(handR);
  const back = new THREE.Object3D();
  back.name = 'socket_back';
  back.position.set(0.12, 0.34, -0.17);
  back.rotation.set(Math.PI, 0, 0.5);
  sk.bones.chest.add(back);
  const root = new THREE.Group();
  root.name = `char_${kind}`;
  root.add(armature);
  return { root, clips: def.clips(), height: def.height };
}
