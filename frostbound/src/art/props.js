// Όπλα και αντικείμενα χεριού. Σύμβαση: λαβή στο origin, το όπλο προς +y.

import * as THREE from 'three';
import { Kit, PAL, mat4, spike } from './util.js';

/** Κλίση του πυρσού (rad) προς το τοπικό -z· οι κινήσεις του ήρωα την υπολογίζουν. */
export const TORCH_TILT = 0.45;

function grip(k, len, r = 0.022, color = 0x2a2018) {
  k.add(new THREE.CylinderGeometry(r, r, len, 6), color, { pos: [0, len / 2 - 0.04, 0] });
  for (let i = 0; i < 4; i++) k.add(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.012, 6), 0x15110c, { pos: [0, -0.02 + i * (len / 4), 0] });
}

function blade(k, { width, length, thick = 0.012, start, color = PAL.steel, tip = 0.14, notches = 0 }) {
  if (notches) {
    // περίγραμμα λάμας με εγκοπές (Shape → Extrude)
    const s = new THREE.Shape();
    const w = width / 2;
    s.moveTo(-w, 0);
    const n = notches;
    for (let i = 0; i <= n; i++) {
      const y = (i / n) * length;
      s.lineTo(-w + (i % 3 === 1 ? 0.03 : 0), y);
    }
    s.lineTo(0, length + tip);
    for (let i = n; i >= 0; i--) {
      const y = (i / n) * length;
      s.lineTo(w - (i % 4 === 2 ? 0.035 : 0), y);
    }
    s.lineTo(-w, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.6, bevelSize: 0.008, bevelSegments: 1 });
    g.translate(0, start, -thick / 2);
    k.add(g, color, { bucket: 'metal' });
    return;
  }
  const g = new THREE.BoxGeometry(width, length, thick);
  k.add(g, color, { pos: [0, start + length / 2, 0], bucket: 'metal' });
  const t = new THREE.CylinderGeometry(0, width / Math.SQRT2, tip, 4);
  k.add(t, color, { pos: [0, start + length + tip / 2, 0], rot: [0, Math.PI / 4, 0], scale: [1, 1, thick / width * 1.4], bucket: 'metal' });
  // αύλακα (fuller)
  k.add(new THREE.BoxGeometry(width * 0.18, length * 0.8, thick * 1.2), 0x5a6470, { pos: [0, start + length * 0.45, 0], bucket: 'metal' });
}

export function makeProp(name) {
  const k = new Kit();
  let extra = null;
  switch (name) {
    case 'sword': {
      grip(k, 0.2);
      k.add(new THREE.OctahedronGeometry(0.04, 0), PAL.iron, { pos: [0, -0.06, 0], bucket: 'metal' });
      k.box(0.24, 0.035, 0.05, PAL.iron, [0, 0.18, 0], { taper: [1, 0.8], bucket: 'metal' });
      spike(k, 0.015, 0.06, [0.12, 0.18, 0], [1, 0.4, 0], PAL.iron, 'metal');
      spike(k, 0.015, 0.06, [-0.12, 0.18, 0], [-1, 0.4, 0], PAL.iron, 'metal');
      blade(k, { width: 0.075, length: 0.78, start: 0.2, tip: 0.13 });
      break;
    }
    case 'torch': {
      // Ο πυρσός γέρνει TORCH_TILT προς το τοπικό -z: με το socket handR αυτό είναι «πάνω»
      // όταν το χέρι κρατά μπροστά, άρα στέκεται όρθιος και η φλόγα φτάνει στον ώμο.
      const T = [-TORCH_TILT, 0, 0];
      const at = (y, x = 0, z = 0) => new THREE.Vector3(x, y, z).applyEuler(new THREE.Euler(...T)).toArray();
      k.add(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 7), (x, y) => (y < 0.0 ? 0x2a1d14 : PAL.wood2), { matrix: mat4(at(0.21), T) });
      // δερμάτινη λαβή με ασημένιο δακτύλιο
      k.add(new THREE.CylinderGeometry(0.031, 0.031, 0.12, 7), 0x15130f, { matrix: mat4(at(0.0), T) });
      k.add(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 7), PAL.silver, { matrix: mat4(at(0.07), T), bucket: 'metal' });
      // τυλιγμένο πανί, καμένο στην κορυφή
      k.add(new THREE.CylinderGeometry(0.052, 0.04, 0.17, 7), (x, y, z) => (new THREE.Vector3(x, y, z).applyEuler(new THREE.Euler(TORCH_TILT, 0, 0)).y > 0.6 ? 0x120c08 : 0x4a3524), { matrix: mat4(at(0.55), T) });
      k.add(new THREE.CylinderGeometry(0.057, 0.057, 0.03, 7), 0x5a4330, { matrix: mat4(at(0.5), [T[0] + 0.2, 0, 0]) });
      k.add(new THREE.CylinderGeometry(0.057, 0.057, 0.03, 7), 0x5a4330, { matrix: mat4(at(0.58), [T[0] - 0.2, 0, 0]) });
      k.add(new THREE.DodecahedronGeometry(0.048, 0), 0xff6a10, { pos: at(0.64), bucket: 'glow' });
      k.add(new THREE.BoxGeometry(0.03, 0.02, 0.03), 0xffb040, { pos: at(0.57, 0.045, 0.02), bucket: 'glow' });
      k.add(new THREE.BoxGeometry(0.025, 0.02, 0.025), 0xffa040, { pos: at(0.6, -0.04, -0.03), bucket: 'glow' });
      extra = (g) => { const tip = new THREE.Object3D(); tip.name = 'tip'; tip.position.set(...at(0.68)); g.add(tip); };
      break;
    }
    case 'club': {
      const g = new THREE.CylinderGeometry(0.05, 0.028, 1.0, 6, 3);
      k.add(g, 0x3a2c22, { pos: [0, 0.45, 0] });
      for (const [y, x, z, r] of [[0.75, 0.04, 0.0, 0.045], [0.88, -0.03, 0.03, 0.05], [0.95, 0.02, -0.03, 0.055], [0.55, -0.04, 0, 0.035]]) {
        k.add(new THREE.DodecahedronGeometry(r, 0), 0x2e231b, { pos: [x, y, z] });
      }
      k.add(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 6), 0x8a8f96, { pos: [0, 0.05, 0] });
      break;
    }
    case 'guardSword': {
      grip(k, 0.18, 0.02, 0x30333a);
      k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 6), PAL.blueGrey2, { pos: [0, -0.06, 0], rot: [Math.PI / 2, 0, 0], bucket: 'metal' });
      k.box(0.2, 0.025, 0.035, PAL.blueGrey2, [0, 0.16, 0], { bucket: 'metal' });
      blade(k, { width: 0.05, length: 0.75, start: 0.17, tip: 0.1, color: 0xc4ccd4 });
      break;
    }
    case 'rivalBlade': {
      grip(k, 0.38, 0.026, 0x1a1a1e);
      k.add(new THREE.OctahedronGeometry(0.05, 0), PAL.iron, { pos: [0, -0.08, 0], bucket: 'metal' });
      k.box(0.46, 0.05, 0.07, PAL.iron, [0, 0.36, 0], { taper: [1, 0.85], bucket: 'metal' });
      for (const s of [-1, 1]) spike(k, 0.025, 0.14, [0.23 * s, 0.36, 0], [s, 0.6, 0], PAL.iron, 'metal');
      blade(k, { width: 0.15, length: 1.35, start: 0.38, tip: 0.22, thick: 0.018, color: 0x6c7682, notches: 11 });
      // ιώδες χάραγμα κατά μήκος
      for (let i = 0; i < 6; i++) k.box(0.012, 0.1, 0.03, PAL.orderGlow, [0, 0.55 + i * 0.18, 0], { rot: [0, 0, i % 2 ? 0.4 : -0.4], bucket: 'glow' });
      break;
    }
    default:
      k.box(0.05, 0.8, 0.05, PAL.iron, [0, 0.4, 0]);
  }
  const g = k.build({ shadow: true, name: `prop_${name}` });
  if (extra) extra(g);
  return g;
}

export { mat4 };
