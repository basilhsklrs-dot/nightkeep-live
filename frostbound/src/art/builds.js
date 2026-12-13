// Στατικά κτίσματα και τοπίο, όλα με κώδικα (low-poly, vertex colors).

import * as THREE from 'three';
import { Kit, PAL, mat4, rng, jitter, prism, spike, orderSigil, canvas, canvasTexture, material } from './util.js';
import { makeProp } from './props.js';

const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
};

// χιόνι πάνω από κλίση: χρώμα ανάλογα με τη normal
const snowy = (rock, threshold = 0.55, snow = PAL.snow) => (x, y, z, nx, ny) => (ny > threshold ? snow : ny > threshold - 0.2 ? shade(rock, 1.35) : rock);

// ---------------------------------------------------------------- σπίτια
function windowGlow(k, pos, rotY, w = 0.55, h = 0.5) {
  k.add(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.06), PAL.wood, { pos, rot: [0, rotY, 0] });
  const p = [...pos];
  p[0] += Math.sin(rotY) * 0.035; p[2] += Math.cos(rotY) * 0.035;
  k.add(new THREE.BoxGeometry(w, h, 0.02), PAL.window, { pos: p, rot: [0, rotY, 0], bucket: 'glow' });
}

function house(variant = 0) {
  const k = new Kit();
  const r = rng(100 + variant);
  const W = 6, D = 8, wallH = 2.6, ridge = 5;
  const wood = [PAL.wood, 0x30241b, 0x261c15][variant % 3];
  // λιθεμέλιο
  k.box(W + 0.2, 0.4, D + 0.2, PAL.stone2, [0, 0.2, 0]);
  // τοίχοι από κορμούς (οριζόντιες λωρίδες εναλλασσόμενης απόχρωσης)
  for (let i = 0; i < 5; i++) {
    const y = 0.4 + (i + 0.5) * ((wallH - 0.4) / 5);
    k.box(W, (wallH - 0.4) / 5, D, i % 2 ? wood : shade(wood, 1.2), [0, y, 0]);
  }
  // γωνιακά δοκάρια
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.28, wallH, 0.28, shade(wood, 0.7), [sx * W / 2, wallH / 2, sz * D / 2]);
  // αέτωμα (τρίγωνο στους δύο τοίχους z)
  k.add(prism(W, ridge - wallH, D - 0.05), shade(wood, 0.9), { pos: [0, wallH, 0] });
  // στέγη: σκούρα, μετά χιόνι από πάνω
  const roofW = W + 1.2;
  k.add(prism(roofW, ridge - wallH + 0.9, D + 0.9), 0x1a1512, { pos: [0, wallH - 0.75, 0] });
  k.add(prism(roofW - 0.1, ridge - wallH + 0.88, D + 0.7), (x, y, z, nx, ny) => (ny > 0.2 ? PAL.snow : 0x1a1512), { pos: [0, wallH - 0.6, 0] });
  // πόρτα στο +z
  k.box(1.1, 1.9, 0.1, 0x120d0a, [variant === 1 ? -1.4 : 0, 1.35, D / 2 + 0.03]);
  k.box(1.3, 0.15, 0.14, shade(wood, 0.7), [variant === 1 ? -1.4 : 0, 2.35, D / 2 + 0.05]);
  // παράθυρα
  windowGlow(k, [variant === 1 ? 1.4 : 1.9, 1.6, D / 2 + 0.03], 0);
  if (variant !== 2) windowGlow(k, [-W / 2 - 0.03, 1.6, 1.5], -Math.PI / 2);
  windowGlow(k, [W / 2 + 0.03, 1.6, -1.5], Math.PI / 2);
  windowGlow(k, [0, ridge - 1.5, -D / 2 - 0.03], Math.PI, 0.4, 0.4);
  // καμινάδα από πέτρα
  k.box(0.7, 2.4, 0.7, PAL.stone, [1.6, ridge - 0.3, -1.8]);
  k.box(0.8, 0.12, 0.8, PAL.snow, [1.6, ridge + 0.9, -1.8]);
  if (variant === 1) {
    // υπόστεγο στο πλάι με καυσόξυλα
    k.box(1.8, 1.8, 4, shade(wood, 0.8), [W / 2 + 0.9, 0.9, -1], {});
    k.add(new THREE.BoxGeometry(2.4, 0.15, 4.6), PAL.snow, { pos: [W / 2 + 1.0, 1.9, -1], rot: [0, 0, -0.35] });
    for (let i = 0; i < 8; i++) k.add(new THREE.CylinderGeometry(0.14, 0.14, 1.3, 5), 0x4a3524, { pos: [W / 2 + 0.6 + (i % 4) * 0.3, 0.15 + Math.floor(i / 4) * 0.27, 1.6], rot: [Math.PI / 2, 0, 0] });
  }
  if (variant === 2) {
    // κρανία ζώων και κέρατα πάνω από την πόρτα (επινοημένη διακόσμηση)
    k.add(new THREE.ConeGeometry(0.08, 0.5, 4), 0xd8d0c0, { pos: [0.35, 2.7, D / 2 + 0.1], rot: [0, 0, -0.8] });
    k.add(new THREE.ConeGeometry(0.08, 0.5, 4), 0xd8d0c0, { pos: [-0.35, 2.7, D / 2 + 0.1], rot: [0, 0, 0.8] });
    k.box(0.3, 0.25, 0.2, 0xd8d0c0, [0, 2.6, D / 2 + 0.1]);
  }
  void r;
  return k.build({ name: `house${variant}`, receive: true });
}

function longhouse() {
  const k = new Kit();
  const W = 8, D = 14, wallH = 2.2, ridge = 5.6;
  k.box(W + 0.3, 0.4, D + 0.3, PAL.stone2, [0, 0.2, 0]);
  for (let i = 0; i < 4; i++) k.box(W, (wallH - 0.4) / 4, D, i % 2 ? PAL.wood : 0x34271d, [0, 0.4 + (i + 0.5) * ((wallH - 0.4) / 4), 0]);
  k.add(prism(W, ridge - wallH, D - 0.05), 0x2c2119, { pos: [0, wallH, 0] });
  k.add(prism(W + 2.0, ridge - wallH + 1.6, D + 1.0), 0x15110e, { pos: [0, wallH - 1.3, 0] });
  k.add(prism(W + 1.9, ridge - wallH + 1.58, D + 0.8), (x, y, z, nx, ny) => (ny > 0.2 ? PAL.snow : 0x15110e), { pos: [0, wallH - 1.15, 0] });
  // χιαστί σανίδες στα αετώματα (σαν κέρατα)
  for (const sz of [-1, 1]) {
    for (const s of [-1, 1]) k.box(0.18, 2.2, 0.14, 0x2a1f17, [0.45 * s, ridge + 0.55, sz * (D / 2 + 0.45)], { rot: [0, 0, 0.6 * s] });
  }
  // πόρτα στο +z αέτωμα, μεγάλη
  k.box(1.6, 2.2, 0.12, 0x120d0a, [0, 1.5, D / 2 + 0.04]);
  k.box(2.0, 0.2, 0.2, 0x2a1f17, [0, 2.7, D / 2 + 0.06]);
  for (const z of [-4, 0, 4]) {
    windowGlow(k, [W / 2 + 0.03, 1.5, z], Math.PI / 2, 0.5, 0.4);
    windowGlow(k, [-W / 2 - 0.03, 1.5, z], -Math.PI / 2, 0.5, 0.4);
  }
  // κολόνες στην είσοδο
  for (const s of [-1, 1]) k.box(0.3, 3, 0.3, 0x2a1f17, [1.3 * s, 1.5, D / 2 + 0.6]);
  return k.build({ name: 'longhouse', receive: true });
}

function fence() {
  // τμήμα 4 μ. κατά μήκος του x, κέντρο στο origin
  const k = new Kit();
  const r = rng(7);
  for (const x of [-2, 0, 2]) {
    const h = 1.2 + r() * 0.25;
    k.box(0.16, h, 0.16, 0x2a1f17, [x, h / 2, 0], { rot: [0, 0, (r() - 0.5) * 0.08] });
    k.box(0.2, 0.08, 0.2, PAL.snow, [x, h + 0.04, 0]);
    spike(k, 0.08, 0.2, [x, h + 0.08, 0], [0, 1, 0], 0x2a1f17);
  }
  k.box(4.1, 0.12, 0.08, 0x33261c, [0, 0.45, 0.06], { rot: [0, 0, 0.02] });
  k.box(4.1, 0.12, 0.08, 0x33261c, [0, 0.9, 0.06], { rot: [0, 0, -0.02] });
  k.box(4.1, 0.05, 0.1, PAL.snow, [0, 0.98, 0.06]);
  return k.build({ name: 'fence' });
}

function signpost() {
  const k = new Kit();
  k.box(0.16, 2.4, 0.16, 0x2a1f17, [0, 1.2, 0]);
  k.box(0.22, 0.08, 0.22, PAL.snow, [0, 2.44, 0]);
  // σανίδες-βέλη (ανατολή +x, δύση -x)
  for (const [y, dir, ry] of [[2.0, 1, 0.1], [1.6, -1, -0.15]]) {
    k.box(0.9, 0.24, 0.05, 0x3b2c20, [dir * 0.5, y, 0.1], { rot: [0, ry, 0] });
    k.add(new THREE.CylinderGeometry(0, 0.17, 0.2, 3), 0x3b2c20, { pos: [dir * 1.03, y, 0.1], rot: [0, 0, -dir * Math.PI / 2], scale: [1, 1, 0.3] });
    k.box(0.6, 0.03, 0.06, 0x15110e, [dir * 0.5, y, 0.12], { rot: [0, ry, 0] });
  }
  // κρανίο ζώου στην κορυφή
  k.box(0.2, 0.18, 0.25, 0xd8d0c0, [0, 2.55, 0.05]);
  for (const s of [-1, 1]) k.add(new THREE.ConeGeometry(0.04, 0.35, 4), 0xd8d0c0, { pos: [0.15 * s, 2.7, 0], rot: [0, 0, -0.9 * s] });
  return k.build({ name: 'signpost' });
}

function brazier() {
  const k = new Kit();
  // τρίποδο
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    k.box(0.07, 1.0, 0.07, PAL.iron, [Math.cos(a) * 0.38, 0.45, Math.sin(a) * 0.38], { rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], bucket: 'metal' });
  }
  // καζάνι
  const bowl = new THREE.CylinderGeometry(0.62, 0.38, 0.4, 8, 1, true);
  k.add(bowl, PAL.iron, { pos: [0, 0.98, 0], bucket: 'metal' });
  k.add(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 8), PAL.iron, { pos: [0, 0.79, 0], bucket: 'metal' });
  k.add(new THREE.TorusGeometry(0.62, 0.035, 4, 8), 0x3a3f48, { pos: [0, 1.18, 0], rot: [Math.PI / 2, 0, 0], bucket: 'metal' });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    spike(k, 0.03, 0.18, [Math.cos(a) * 0.62, 1.18, Math.sin(a) * 0.62], [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], PAL.iron, 'metal');
  }
  // κάρβουνα
  const r = rng(3);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = r() * 0.4;
    k.add(new THREE.DodecahedronGeometry(0.1 + r() * 0.06, 0), i % 3 ? 0xff5a10 : 0xffa030, { pos: [Math.cos(a) * d, 1.02 + r() * 0.06, Math.sin(a) * d], bucket: 'glow' });
  }
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2;
    k.add(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 5), 0x1a120c, { pos: [Math.cos(a) * 0.2, 1.08, Math.sin(a) * 0.2], rot: [Math.PI / 2 - 0.2, a, 0] });
  }
  const g = k.build({ name: 'brazier', shadow: true });
  const a = new THREE.Object3D(); a.name = 'fireAnchor'; a.position.set(0, 1.08, 0); g.add(a);
  return g;
}

function cairn() {
  const k = new Kit();
  const r = rng(21);
  const layers = [[7, 0.75, 0.32], [6, 0.55, 0.28], [4, 0.35, 0.25], [2, 0.15, 0.22]];
  let y = 0.18;
  for (const [n, rad, size] of layers) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r();
      const g = new THREE.DodecahedronGeometry(size * (0.8 + r() * 0.4), 0);
      jitter(g, size * 0.3, r);
      k.add(g, snowy(i % 2 ? PAL.stone2 : PAL.stone, 0.6), { pos: [Math.cos(a) * rad, y, Math.sin(a) * rad], rot: [r() * 3, r() * 3, r() * 3], scale: [1, 0.7, 1] });
    }
    y += 0.3;
  }
  // ρούνοι-χαράγματα (επινοημένα) σε μια όρθια πλάκα
  k.box(0.5, 1.4, 0.16, PAL.stone, [0, 0.7, -0.95], { rot: [0.1, 0, 0.04] });
  for (let i = 0; i < 3; i++) k.box(0.05, 0.22, 0.02, 0x9fe8ff, [-0.12 + i * 0.12, 0.6 + (i % 2) * 0.3, -0.86], { rot: [0.1, 0, (i - 1) * 0.5], bucket: 'glow' });
  const g = k.build({ name: 'cairn', shadow: true, receive: true });
  const sw = makeProp('sword');
  sw.name = 'sword';
  sw.position.set(0, 2.05, 0);
  sw.rotation.set(Math.PI + 0.12, 0.6, 0.05);
  g.add(sw);
  return g;
}

// ---------------------------------------------------------------- ναοί-φυλακές
function templeBase(k, r) {
  k.box(7, 0.6, 7, PAL.darkStone, [0, 0.3, 0]);
  k.box(6.2, 0.5, 6.2, 0x181b20, [0, 0.85, 0]);
  k.box(7.05, 0.06, 7.05, PAL.snow, [0, 0.62, 0]);
  // σκαλοπάτια στο +z
  k.box(2.4, 0.3, 0.8, PAL.darkStone, [0, 0.15, 3.9]);
  void r;
}

function cage(k, broken, r) {
  const bars = 12, rad = 1.5, h = 4;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2;
    if (broken && (i === 1 || i === 2 || i === 7)) continue;
    const tilt = broken && i % 3 === 0 ? 0.35 : 0;
    const hh = broken && i % 2 ? h * (0.4 + r() * 0.4) : h;
    k.box(0.07, hh, 0.07, PAL.iron, [Math.cos(a) * rad, 1.1 + hh / 2, Math.sin(a) * rad], { rot: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt], bucket: 'metal' });
    if (!broken) spike(k, 0.05, 0.25, [Math.cos(a) * rad, 1.1 + h, Math.sin(a) * rad], [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], PAL.iron, 'metal');
  }
  for (const y of broken ? [1.2] : [1.2, 2.9, 4.9]) {
    k.add(new THREE.TorusGeometry(rad, 0.05, 4, bars), PAL.iron, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], bucket: 'metal' });
  }
}

function templePrison() {
  const k = new Kit();
  const r = rng(51);
  templeBase(k, r);
  const pillarH = 5.6;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = [sx * 2.65, 1.1 + pillarH / 2, sz * 2.65];
    k.box(0.95, pillarH, 0.95, PAL.darkStone, p, { taper: [0.85, 1] });
    k.box(1.1, 0.3, 1.1, 0x1c2026, [p[0], 1.25, p[2]]);
    k.box(0.86, 0.08, 0.86, PAL.snow, [p[0], 1.1 + pillarH + 0.02, p[2]]);
    spike(k, 0.4, 1.5, [p[0], 1.1 + pillarH, p[2]], [0, 1, 0], PAL.darkStone, 'solid', 4);
  }
  // δοκάρια και πυραμιδοειδής στέγη
  const top = 1.1 + pillarH;
  for (const s of [-1, 1]) {
    k.box(6.2, 0.6, 0.7, 0x16191e, [0, top - 0.3, s * 2.65]);
    k.box(0.7, 0.6, 6.2, 0x16191e, [s * 2.65, top - 0.3, 0]);
  }
  const roof = new THREE.ConeGeometry(4.0, 2.6, 4, 1);
  k.add(roof, (x, y, z, nx, ny) => (ny > 0.75 ? PAL.snow : 0x101216), { pos: [0, top + 1.3, 0], rot: [0, Math.PI / 4, 0] });
  // οβελίσκος στην κορυφή
  k.box(0.35, 1.2, 0.35, PAL.darkStone, [0, top + 2.9, 0], { taper: [0.3, 1] });
  // σύμβολο του Τάγματος σκαλισμένο στα 4 δοκάρια
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    orderSigil(k, 0.32, [Math.sin(a) * 3.02, top - 0.3, Math.cos(a) * 3.02], a, PAL.order, 'glow');
  }
  cage(k, false, r);
  // χλωμό γαλάζιο φως μέσα στο κλουβί
  k.add(new THREE.OctahedronGeometry(0.42, 0), PAL.spirit, { pos: [0, 2.2, 0], bucket: 'glow' });
  k.add(new THREE.OctahedronGeometry(0.2, 0), 0xffffff, { pos: [0, 2.2, 0], bucket: 'glow' });
  const g = k.build({ name: 'templePrison', shadow: false, receive: true });
  // ημιδιάφανη λάμψη του πνεύματος
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshBasicMaterial({ color: PAL.spirit, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.name = 'spiritLight';
  halo.position.set(0, 2.2, 0);
  g.add(halo);
  const sa = new THREE.Object3D(); sa.name = 'spiritAnchor'; sa.position.set(0, 2.0, 0); g.add(sa);
  const fa = new THREE.Group(); fa.name = 'fireAnchors';
  for (const [x, y, z] of [[2.65, 1.6, 2.65], [-2.65, 1.6, 2.65], [2.65, 1.6, -2.65], [-2.65, 1.6, -2.65], [0, top + 0.6, 0]]) {
    const o = new THREE.Object3D(); o.position.set(x, y, z); fa.add(o);
  }
  g.add(fa);
  return g;
}

function templeBurned() {
  const k = new Kit();
  const r = rng(77);
  const charred = 0x0a0a0b;
  k.box(7, 0.6, 7, charred, [0, 0.3, 0]);
  k.box(6.2, 0.5, 6.2, 0x0e0f11, [0, 0.85, 0]);
  k.box(2.4, 0.3, 0.8, charred, [0, 0.15, 3.9]);
  const heights = [2.6, 1.4, 3.4, 0.9];
  let i = 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const h = heights[i++];
    k.box(0.95, h, 0.95, charred, [sx * 2.65, 1.1 + h / 2, sz * 2.65], { rot: [(r() - 0.5) * 0.15, 0, (r() - 0.5) * 0.15] });
    k.add(new THREE.ConeGeometry(0.55, 0.5, 4), charred, { pos: [sx * 2.65, 1.1 + h + 0.2, sz * 2.65], rot: [r(), 0, r()] });
  }
  // πεσμένες κολόνες και στέγη
  k.box(0.9, 4.2, 0.9, charred, [-4.4, 0.45, 1.2], { rot: [0, 0.4, Math.PI / 2] });
  k.box(0.9, 3.0, 0.9, charred, [3.6, 0.45, -4.0], { rot: [Math.PI / 2, 0.7, 0] });
  k.add(new THREE.ConeGeometry(3.4, 2.2, 4, 1), charred, { pos: [1.2, 1.9, -1.0], rot: [0.45, Math.PI / 4 + 0.3, 0.25] });
  cage(k, true, r);
  // συντρίμμια και θράκες
  for (let j = 0; j < 22; j++) {
    const a = r() * Math.PI * 2, d = 1 + r() * 4.5;
    const g = new THREE.DodecahedronGeometry(0.2 + r() * 0.35, 0);
    k.add(g, j % 5 === 0 ? 0xff5010 : charred, { pos: [Math.cos(a) * d, 0.2 + r() * 0.8, Math.sin(a) * d], rot: [r() * 3, r() * 3, 0], scale: j % 5 === 0 ? 0.4 : 1, bucket: j % 5 === 0 ? 'glow' : 'solid' });
  }
  for (let j = 0; j < 4; j++) orderSigil(k, 0.32, [(r() - 0.5) * 5, 0.95, (r() - 0.5) * 5], r() * 6, 0x2a0a18, 'solid');
  return k.build({ name: 'templeBurned', receive: true });
}

// ---------------------------------------------------------------- κάστρο Βάλκρυμ
const stoneCol = (r) => (x, y, z, nx, ny) => (ny > 0.7 ? PAL.snow : [PAL.stone, PAL.stone2, 0x262a31, 0x30353d][Math.floor(Math.abs(x * 1.3 + y * 2.1 + z * 0.7)) % 4]);

function castleWall() {
  // τμήμα 10 μ. στο x, 6 ύψος, 2 πάχος, κέντρο στο origin
  const k = new Kit();
  const r = rng(31);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const w = 10 / 4;
      k.box(w + 0.02, 2, 2, stoneCol(r), [-5 + w * (i + 0.5), 1 + j * 2, (r() - 0.5) * 0.08]);
    }
  }
  k.box(10.1, 0.3, 2.3, 0x262a31, [0, 0.15, 0]);
  for (let i = 0; i < 6; i++) {
    if (r() < 0.25) continue; // σπασμένες επάλξεις
    const h = 0.8 + r() * 0.5;
    const x = -5 + 0.8 + i * 1.7;
    k.box(0.9, h, 0.7, stoneCol(r), [x, 6 + h / 2, 0.65]);
    k.box(0.95, 0.1, 0.75, PAL.snow, [x, 6 + h + 0.05, 0.65]);
  }
  k.box(10, 0.1, 2.02, PAL.snow, [0, 6.05, -0.1]);
  return k.build({ name: 'castleWall', receive: true });
}

function castleTower() {
  const k = new Kit();
  const r = rng(41);
  const tower = new THREE.CylinderGeometry(3.0, 3.4, 10, 8, 3);
  jitter(tower, 0.15, r);
  k.add(tower, stoneCol(r), { pos: [0, 5, 0] });
  k.add(new THREE.CylinderGeometry(3.3, 3.3, 0.5, 8), 0x262a31, { pos: [0, 10, 0] });
  for (let i = 0; i < 8; i++) {
    if (i === 2 || i === 3) continue; // σπασμένη πλευρά
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const h = 1 + r() * 0.4;
    k.box(1.4, h, 0.7, stoneCol(r), [Math.cos(a) * 3.0, 10.25 + h / 2, Math.sin(a) * 3.0], { rot: [0, -a + Math.PI / 2, 0] });
    k.box(1.45, 0.1, 0.75, PAL.snow, [Math.cos(a) * 3.0, 10.3 + h, Math.sin(a) * 3.0], { rot: [0, -a + Math.PI / 2, 0] });
  }
  k.add(new THREE.CylinderGeometry(2.8, 2.8, 0.1, 8), PAL.snow, { pos: [0, 10.28, 0] });
  // πολεμίστρες (σκοτεινές σχισμές)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    k.box(0.25, 1.1, 0.2, 0x050608, [Math.sin(a) * 3.12, 6.5, Math.cos(a) * 3.12], { rot: [0, a, 0] });
  }
  return k.build({ name: 'castleTower', receive: true });
}

function castleGate() {
  // πύλη: άνοιγμα 6 μ. (x ∈ [-3,3]), βάθος 3 μ. (z ∈ [-1.5,1.5]), συνολικό πλάτος 12 μ.
  const k = new Kit();
  const r = rng(61);
  for (const s of [-1, 1]) {
    k.box(3, 8, 3, stoneCol(r), [s * 4.5, 4, 0]);
    for (let i = 0; i < 2; i++) {
      k.box(0.9, 1, 0.8, stoneCol(r), [s * (3.5 + i * 1.8), 8.5, 1.1]);
      k.box(0.95, 0.1, 0.85, PAL.snow, [s * (3.5 + i * 1.8), 9.05, 1.1]);
    }
    spike(k, 0.2, 1.2, [s * 3.05, 6.2, 1.55], [0, 0.3, 1], PAL.iron, 'metal');
  }
  k.box(6.2, 1.6, 3, stoneCol(r), [0, 7.2, 0]);
  k.box(12, 0.12, 3.05, PAL.snow, [0, 8.06, 0]);
  // δόντια σιδερένιας καταπακτής (ανοιχτής) στην κορυφή του ανοίγματος
  for (let i = 0; i < 7; i++) spike(k, 0.06, 0.6, [-2.7 + i * 0.9, 6.45, 0.4], [0, -1, 0], PAL.iron, 'metal');
  // το σύμβολο του Τάγματος πάνω από την πύλη
  orderSigil(k, 0.7, [0, 7.2, 1.53], 0, PAL.orderGlow, 'glow');
  orderSigil(k, 0.7, [0, 7.2, -1.53], Math.PI, PAL.orderGlow, 'glow');
  return k.build({ name: 'castleGate', receive: true });
}

// ---------------------------------------------------------------- τοπίο
function mountain(variant = 0) {
  const k = new Kit();
  const r = rng(900 + variant * 13);
  const H = [42, 55, 36][variant % 3];
  const R = [55, 62, 48][variant % 3];
  const g = new THREE.ConeGeometry(R, H, 9 + variant, 5);
  jitter(g, 9, r, 0.6);
  // το κάτω δαχτυλίδι μένει στο y = -H/2
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -H / 2 + 0.5) p.setY(i, -H / 2);
  k.add(g, (x, y, z, nx, ny) => (y > H * 0.05 || ny > 0.62 ? PAL.snow : ny > 0.45 ? 0x8a97a8 : 0x262d36), { pos: [0, H / 2, 0] });
  // δευτερεύουσα κορυφή
  const g2 = new THREE.ConeGeometry(R * 0.55, H * 0.6, 7, 3);
  jitter(g2, 6, r, 0.5);
  k.add(g2, (x, y, z, nx, ny) => (y > H * 0.25 || ny > 0.62 ? PAL.snow : 0x262d36), { pos: [R * 0.6, H * 0.3, R * 0.2] });
  return k.build({ name: `mountain${variant}` });
}

function islandRock() {
  const k = new Kit();
  const r = rng(71);
  const dome = new THREE.CylinderGeometry(7.5, 9.2, 1.2, 12, 1);
  jitter(dome, 0.6, r, 0.3);
  k.add(dome, snowy(PAL.stone, 0.7), { pos: [0, 0.1, 0] });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + r() * 0.3;
    if (i % 5 === 0) continue; // ανοίγματα για να περνάς
    const d = 7.6 + r() * 1.2;
    const g = new THREE.DodecahedronGeometry(0.9 + r() * 1.1, 0);
    jitter(g, 0.5, r);
    k.add(g, snowy(i % 2 ? PAL.stone : PAL.stone2, 0.5), { pos: [Math.cos(a) * d, 0.3 + r() * 0.5, Math.sin(a) * d], rot: [r(), r() * 3, r()], scale: [1, 0.6 + r() * 0.9, 1] });
  }
  return k.build({ name: 'islandRock', receive: true });
}

// ---------------------------------------------------------------- βαν της μπάντας
let LOGO = null;
function logoTexture() {
  if (LOGO !== null) return LOGO;
  const c = canvas(512, 128);
  if (!c) { LOGO = undefined; return LOGO; }
  const g = c.getContext('2d');
  const r = rng(666);
  g.clearRect(0, 0, 512, 128);
  g.fillStyle = '#e8ecf0';
  g.strokeStyle = '#e8ecf0';
  // συμμετρικά «αγκάθια» (επινοημένο λογότυπο, όχι υπαρκτής μπάντας)
  g.font = 'bold 66px "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('FROSTBOUND', 256, 66);
  const data = g.getImageData(0, 0, 512, 128).data;
  const alpha = (x, y) => data[(y * 512 + x) * 4 + 3];
  g.lineCap = 'round';
  for (let x = 30; x < 482; x += 3) {
    // ψάξε την πάνω και την κάτω άκρη του γράμματος σε αυτή τη στήλη
    let top = -1, bot = -1;
    for (let y = 20; y < 110; y++) if (alpha(x, y) > 128) { top = y; break; }
    for (let y = 110; y > 20; y--) if (alpha(x, y) > 128) { bot = y; break; }
    if (top > 0 && r() < 0.28) {
      const len = 6 + r() * 22;
      g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(x, top + 2); g.lineTo(x + (r() - 0.5) * 8, top - len); g.stroke();
    }
    if (bot > 0 && r() < 0.22) {
      const len = 6 + r() * 26;
      g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(x, bot - 2); g.lineTo(x + (r() - 0.5) * 10, bot + len); g.stroke();
    }
  }
  // συμμετρικά κλαδιά δεξιά-αριστερά
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(256 + s * 220, 64);
      g.lineTo(256 + s * (236 + i * 2), 64 + (i - 2.5) * 16);
      g.stroke();
    }
  }
  LOGO = canvasTexture(c, { repeat: false });
  return LOGO;
}

function van() {
  const k = new Kit();
  const body = 0x0d0e10, trim = 0x2a2d33;
  // κάτω πλαίσιο, καρότσα, καμπίνα, καπό
  k.box(1.9, 0.25, 4.9, 0x08090a, [0, 0.5, 0]);
  k.box(2.0, 1.85, 4.1, body, [0, 1.48, -0.45]);
  k.box(2.0, 0.85, 0.9, body, [0, 0.98, 2.05], { taper: [0.96, 1, 0.9, 1] });
  // παρμπρίζ (κεκλιμένο)
  k.box(1.86, 0.95, 0.06, PAL.glass, [0, 1.88, 1.66], { rot: [-0.32, 0, 0], bucket: 'glass' });
  k.box(1.96, 0.9, 0.3, body, [0, 1.87, 1.52], { rot: [-0.32, 0, 0] });
  // πλαϊνά τζάμια καμπίνας
  for (const s of [-1, 1]) k.box(0.04, 0.6, 0.85, PAL.glass, [s * 1.005, 1.95, 1.0], { bucket: 'glass' });
  // σκουριά / φθορά
  const r = rng(13);
  for (let i = 0; i < 10; i++) {
    const s = r() < 0.5 ? -1 : 1;
    k.box(0.02, 0.1 + r() * 0.25, 0.1 + r() * 0.4, 0x2a1a12, [s * 1.006, 0.7 + r() * 0.5, -2.3 + r() * 4]);
  }
  // προφυλακτήρες, μάσκα, καθρέφτες
  k.box(2.05, 0.2, 0.15, trim, [0, 0.62, 2.52], { bucket: 'metal' });
  k.box(2.05, 0.2, 0.15, trim, [0, 0.62, -2.52], { bucket: 'metal' });
  k.box(1.2, 0.35, 0.04, 0x050506, [0, 1.05, 2.51]);
  for (let i = 0; i < 4; i++) k.box(1.1, 0.025, 0.05, trim, [0, 0.93 + i * 0.08, 2.52], { bucket: 'metal' });
  for (const s of [-1, 1]) k.box(0.08, 0.22, 0.14, trim, [s * 1.12, 1.95, 1.45]);
  // πίσω πόρτες και φανάρια
  k.box(0.03, 1.6, 0.03, 0x050506, [0, 1.45, -2.51]);
  for (const s of [-1, 1]) k.box(0.18, 0.3, 0.04, 0xb01010, [s * 0.85, 1.1, -2.51], { bucket: 'glow' });
  // καρφιά στον μπροστινό προφυλακτήρα (γιατί black metal)
  for (let i = 0; i < 6; i++) spike(k, 0.03, 0.14, [-0.75 + i * 0.3, 0.62, 2.6], [0, 0, 1], PAL.steel, 'metal');
  // σχάρα οροφής με χιόνι
  k.box(1.7, 0.06, 3.3, trim, [0, 2.45, -0.6], { bucket: 'metal' });
  const snowTop = new THREE.BoxGeometry(1.95, 0.16, 3.9, 4, 1, 6);
  jitter(snowTop, 0.08, r, 0.8);
  k.add(snowTop, PAL.snow, { pos: [0, 2.48, -0.45] });
  k.box(1.9, 0.08, 0.7, PAL.snow, [0, 1.44, 2.05]);
  const g = k.build({ name: 'van', shadow: true });

  // λογότυπο στις δύο πλευρές
  const tex = logoTexture();
  if (tex) {
    const lm = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.3, depthWrite: false });
    const geo = new THREE.PlaneGeometry(3.4, 0.85);
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(geo, lm);
      m.name = s > 0 ? 'logoL' : 'logoR';
      m.position.set(s * 1.012, 1.55, -0.9);
      m.rotation.y = s * Math.PI / 2;
      g.add(m);
    }
  }
  // τροχοί με αλυσίδες (κύλιση γύρω από X, στροφή γύρω από Y → order 'YXZ')
  const wk = new Kit();
  const tire = new THREE.CylinderGeometry(0.43, 0.43, 0.32, 12);
  wk.add(tire, 0x0a0a0a, { rot: [0, 0, Math.PI / 2] });
  wk.add(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 6), 0x3a3f48, { rot: [0, 0, Math.PI / 2], bucket: 'metal' });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    wk.box(0.34, 0.03, 0.05, 0x8a97a8, [0, Math.cos(a) * 0.435, Math.sin(a) * 0.435], { rot: [a, 0, 0], bucket: 'metal' });
  }
  const wheelGeo = { solid: wk.geometry('solid'), metal: wk.geometry('metal') };
  const WP = { wheelFL: [0.88, 0.43, 1.7], wheelFR: [-0.88, 0.43, 1.7], wheelRL: [0.88, 0.43, -1.6], wheelRR: [-0.88, 0.43, -1.6] };
  for (const [name, p] of Object.entries(WP)) {
    const w = new THREE.Group();
    w.name = name;
    w.rotation.order = 'YXZ';
    w.position.set(...p);
    for (const [b, geo] of Object.entries(wheelGeo)) {
      const m = new THREE.Mesh(geo, material(b));
      m.castShadow = true;
      w.add(m);
    }
    g.add(w);
  }
  // πόρτα οδηγού (+x), μεντεσές μπροστά
  const dk = new Kit();
  dk.box(0.06, 1.0, 0.95, body, [0, 1.05, -0.475]);
  dk.box(0.05, 0.6, 0.8, PAL.glass, [0.01, 1.92, -0.45], { bucket: 'glass' });
  dk.box(0.04, 0.04, 0.2, trim, [0.04, 1.35, -0.8], { bucket: 'metal' });
  const door = dk.build({ name: 'doorPanel', shadow: true });
  const doorL = new THREE.Group();
  doorL.name = 'doorL';
  doorL.position.set(1.02, 0, 1.45);
  doorL.add(door);
  g.add(doorL);
  // κάθισμα οδηγού
  const seat = new THREE.Object3D();
  seat.name = 'seat';
  seat.position.set(0.45, 1.0, 0.95);
  g.add(seat);
  // προβολείς (emissive, χωρίς φως)
  const hk = new Kit();
  for (const s of [-1, 1]) hk.box(0.3, 0.18, 0.04, 0xfff2c0, [s * 0.75, 1.05, 2.52], { bucket: 'glow' });
  const head = hk.build({ name: 'headlightsMesh' });
  head.name = 'headlights';
  g.add(head);
  return g;
}

// ---------------------------------------------------------------- πίνακας
const BUILDERS = {
  van, house, longhouse, brazier, cairn, fence, templePrison, templeBurned,
  castleWall, castleTower, castleGate, mountain, islandRock, signpost,
};

const cache = new Map();
/** Επιστρέφει νέο Object3D (κλώνος· γεωμετρίες/υλικά κοινά). */
export function makeBuild(name, variant = 0) {
  const fn = BUILDERS[name];
  if (!fn) return null;
  const key = `${name}:${variant | 0}`;
  if (!cache.has(key)) cache.set(key, fn(variant | 0));
  return cache.get(key).clone(true);
}
export const BUILD_NAMES = Object.keys(BUILDERS);
export { mat4 };
