// Δέντρα και βράχοι ως InstancedMesh: ένα draw call ανά παραλλαγή.

import * as THREE from 'three';
import { Kit, PAL, rng, jitter, material } from './util.js';

const NEEDLE = [0x17241f, 0x1b2a26, 0x142019];

function pine(variant) {
  const k = new Kit();
  const r = rng(300 + variant);
  // [ύψος, ακτίνα βάσης, πλήθος ορόφων]
  const [H, R, tiers] = [[11, 2.4, 5], [9, 2.8, 4], [7, 3.0, 4]][variant];
  k.add(new THREE.CylinderGeometry(0.16, 0.3, H * 0.35, 5), 0x1c1510, { pos: [0, H * 0.17, 0] });
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const rad = R * (1 - f * 0.78);
    const h = (H * 0.75) / tiers * 1.55;
    const y = H * 0.22 + f * H * 0.66 + h / 2;
    const col = NEEDLE[i % 3];
    const g = new THREE.ConeGeometry(rad, h, 7, 1);
    jitter(g, rad * 0.12, r, 0.4);
    // χιόνι στις άκρες: το κάτω χείλος και η πάνω πλευρά λευκά
    k.add(g, (x, yy, z, nx, ny) => (yy < y - h * 0.38 ? PAL.snow : ny > 0.6 ? 0xc8d4e0 : col), { pos: [0, y, 0], rot: [0, r() * 3, 0] });
  }
  k.add(new THREE.ConeGeometry(0.35, 0.9, 5), PAL.snow, { pos: [0, H - 0.1, 0] });
  return k.geometry('solid');
}

function deadTree(variant) {
  const k = new Kit();
  const r = rng(500 + variant);
  const H = variant ? 6 : 8;
  k.add(new THREE.CylinderGeometry(0.08, 0.32, H, 5, 3), 0x0d0b0a, { pos: [0, H / 2, 0], rot: [0.04, 0, 0.05] });
  const n = variant ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const y = H * (0.35 + (i / n) * 0.55);
    const a = r() * Math.PI * 2;
    const len = (1.2 + r() * 1.6) * (1 - i / n * 0.5);
    const tilt = 0.6 + r() * 0.6;
    const g = new THREE.CylinderGeometry(0.02, 0.09, len, 4);
    g.translate(0, len / 2, 0);
    const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(-tilt));
    m.setPosition(0, y, 0);
    k.add(g, 0x100d0b, { matrix: m });
    // μικρό κλαδάκι
    const g2 = new THREE.CylinderGeometry(0.01, 0.04, len * 0.5, 3);
    g2.translate(0, len * 0.25, 0);
    const m2 = new THREE.Matrix4().makeRotationY(a + 0.6).multiply(new THREE.Matrix4().makeRotationZ(-tilt + 0.7));
    const tipPos = new THREE.Vector3(0, len * 0.6, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(-tilt)));
    m2.setPosition(tipPos.x, y + tipPos.y, tipPos.z);
    k.add(g2, 0x100d0b, { matrix: m2 });
  }
  return k.geometry('solid');
}

function rock(variant) {
  const k = new Kit();
  const r = rng(700 + variant);
  const g = variant === 2 ? new THREE.DodecahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, variant === 0 ? 0 : 1);
  jitter(g, 0.45, r);
  const base = [PAL.stone, PAL.stone2, 0x2a3038][variant];
  k.add(g, (x, y, z, nx, ny) => (ny > 0.55 ? PAL.snow : ny > 0.3 ? 0x5a6676 : base), { pos: [0, 0.45, 0], scale: [1.2, 0.85, 1] });
  return k.geometry('solid');
}

const MAKERS = { pine: [pine, 3], deadTree: [deadTree, 2], rock: [rock, 3] };
const GEO = {};
function geo(name, v) {
  const key = `${name}${v}`;
  if (!GEO[key]) GEO[key] = MAKERS[name][0](v);
  return GEO[key];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);

/**
 * transforms: [{x,y,z,rotY,scale,variant?}] → Group με ένα InstancedMesh ανά παραλλαγή.
 * Αν δεν δοθεί variant, επιλέγεται ντετερμινιστικά από τη θέση.
 */
export function makeInstanced(name, transforms = []) {
  const group = new THREE.Group();
  group.name = `inst_${name}`;
  const spec = MAKERS[name];
  if (!spec) return group;
  const nv = spec[1];
  const buckets = Array.from({ length: nv }, () => []);
  transforms.forEach((t, i) => {
    let v = t.variant;
    if (v == null) v = Math.abs(Math.floor((t.x || 0) * 7.13 + (t.z || 0) * 3.71 + i)) % nv;
    buckets[v % nv].push(t);
  });
  buckets.forEach((list, v) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo(name, v), material('solid'), list.length);
    im.name = `${name}_${v}`;
    list.forEach((t, i) => {
      _q.setFromAxisAngle(_y, t.rotY || 0);
      _p.set(t.x || 0, t.y || 0, t.z || 0);
      const s = t.scale ?? 1;
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      im.setMatrixAt(i, _m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = false;
    im.receiveShadow = false;
    group.add(im);
  });
  return group;
}
