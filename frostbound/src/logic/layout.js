// Χάρτης v0.1.0: τοποθεσίες, μονοπάτια, κτίρια, δέντρα, βράχοι (σχέδιο, ενότητα 2).
// Καθαρά δεδομένα και ντετερμινιστική τοποθέτηση. Χωρίς three.js.
import { mulberry32 } from './rng.js';

export const LOC = {
  village: { x: 0, z: 140, r: 30 },
  start: { x: 0, z: 150, rotY: Math.PI },
  van: { x: 14, z: 150, rotY: Math.PI },
  brazier: { x: -6, z: 136 },
  cairn: { x: -45, z: 60 },
  lake: { x: 0, z: -40, rx: 45, rz: 30 },
  island: { x: 0, z: -40, r: 9 },
  ledge: { x: -130, z: -30 },
  castle: { x: 0, z: -170 },
  gate: { x: 0, z: -146 },
  arena: { x: 0, z: -170, r: 18 },
  rivalSpawn: { x: 0, z: -178, rotY: 0 },
};

export const TEMPLES = {
  forest: { id: 'forest', name: 'Ούλμερ', x: 130, z: 40 },
  lake: { id: 'lake', name: 'Σέρβακ', x: 0, z: -40 },
  fjord: { id: 'fjord', name: 'Τόρνεχ', x: -130, z: -30 },
};
export const TEMPLE_IDS = ['forest', 'lake', 'fjord'];

export const PATHS = [
  [[0, 150], [0, 60], [0, 10], [55, -15], [50, -90], [0, -140]],
  [[0, 60], [-60, 40], [-125, -20]],
  [[0, 60], [60, 50], [125, 42]],
];
export const PATH_WIDTH = 4;

export const FOREST = { x0: 50, x1: 190, z0: -70, z1: 130 };
export const inForest = (x, z) => x >= FOREST.x0 && x <= FOREST.x1 && z >= FOREST.z0 && z <= FOREST.z1;
export const lakeValue = (x, z) => ((x - LOC.lake.x) / LOC.lake.rx) ** 2 + ((z - LOC.lake.z) / LOC.lake.rz) ** 2;
export const onIce = (x, z) => lakeValue(x, z) < 1 && Math.hypot(x - LOC.island.x, z - LOC.island.z) > LOC.island.r;

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
export function distToPaths(x, z) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 1; i < p.length; i++) d = Math.min(d, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]));
  return d;
}

// Κτίρια: w κατά x, d κατά z (πριν την περιστροφή). rotY σε rad.
export const HOUSES = [
  { kind: 'longhouse', variant: 0, x: -22, z: 126, w: 8, d: 14, rotY: 0 },
  { kind: 'house', variant: 0, x: -25, z: 148, w: 6, d: 8, rotY: Math.PI / 2 },
  { kind: 'house', variant: 1, x: -12, z: 164, w: 6, d: 8, rotY: 0 },
  { kind: 'house', variant: 2, x: 12, z: 167, w: 6, d: 8, rotY: Math.PI },
  { kind: 'house', variant: 0, x: 28, z: 130, w: 6, d: 8, rotY: -Math.PI / 2 },
  { kind: 'house', variant: 1, x: 30, z: 152, w: 6, d: 8, rotY: -Math.PI / 2 },
  { kind: 'house', variant: 2, x: -30, z: 110, w: 6, d: 8, rotY: Math.PI / 2 },
];
// Φράχτες στα νότια (κάθε κομμάτι 4 μ.), έξω από τον διάδρομο του βαν.
export const FENCES = [];
for (let x = -34; x <= -14; x += 4) FENCES.push({ x, z: 176, rotY: 0 });
for (let x = 30; x <= 42; x += 4) FENCES.push({ x, z: 176, rotY: 0 });

export const SIGNPOSTS = [{ x: 4, z: 64, rotY: Math.PI }, { x: -4, z: 14, rotY: Math.PI }];

// Κάστρο Βάλκρυμ: τείχη |x|≤26, z -195…-146, πύλη 6 μ. στο νότιο τείχος (z = -146).
export const CASTLE = {
  x0: -26, x1: 26, z0: -195, z1: -146, thick: 2, gateHalf: 3,
  towers: [[-26, -195], [26, -195], [-26, -146], [26, -146]],
};
export function castleWalls() {
  const { x0, x1, z0, z1, thick: t, gateHalf: g } = CASTLE;
  return [
    { x: 0, z: z0, w: x1 - x0 + t, d: t, part: 'north' },
    { x: x0, z: (z0 + z1) / 2, w: t, d: z1 - z0, part: 'west' },
    { x: x1, z: (z0 + z1) / 2, w: t, d: z1 - z0, part: 'east' },
    { x: (x0 + -g) / 2, z: z1, w: -g - x0, d: t, part: 'southW' },
    { x: (x1 + g) / 2, z: z1, w: x1 - g, d: t, part: 'southE' },
  ];
}

// Βουνά έξω από την παιχνίδιμη περιοχή (μόνο οπτικά). Βάση έως ~62 μ. ακτίνα, άρα τα
// κέντρα μπαίνουν τόσο έξω ώστε η βάση να μην μπαίνει στα όρια.
export const MOUNTAINS = [];
{
  const rnd = mulberry32(4242), OUT = 66;
  const add = (x, z) => MOUNTAINS.push({ x, z, variant: MOUNTAINS.length % 3, rotY: rnd() * 6.28, scale: 1 });
  for (let x = -170; x <= 250; x += 42) add(x + rnd() * 10, -195 - OUT - rnd() * 12);
  for (let x = -170; x <= 250; x += 42) add(x + rnd() * 10, 185 + OUT + rnd() * 12);
  for (let z = -150; z <= 150; z += 42) add(190 + OUT + rnd() * 12, z + rnd() * 10);
  for (let z = -230; z <= 230; z += 46) add(-150 - 50 - OUT + rnd() * 10, z + rnd() * 10); // πέρα από το φιόρδ
}

function blockedForFlora(x, z, minPath = 8) {
  if (x < -138 || x > 186 || z < -184 || z > 181) return true;
  if (distToPaths(x, z) < minPath) return true;
  for (const t of Object.values(TEMPLES)) if (Math.hypot(x - t.x, z - t.z) < 14) return true;
  if (lakeValue(x, z) < 1.25) return true;
  if (Math.hypot(x - LOC.village.x, z - LOC.village.z) < 38) return true;
  if (x >= -14 && x <= 29 && z >= 56 && z <= 178) return true; // διάδρομος βαν
  if (x >= CASTLE.x0 - 8 && x <= CASTLE.x1 + 8 && z >= CASTLE.z0 - 8 && z <= CASTLE.z1 + 10) return true;
  if (Math.hypot(x - LOC.cairn.x, z - LOC.cairn.z) < 8) return true;
  return false;
}

/** Ντετερμινιστική τοποθέτηση δέντρων και βράχων. */
export function generateFlora(seed = 1337) {
  const rnd = mulberry32(seed);
  const pines = [], dead = [], rocks = [];
  const tooClose = (list, x, z, d) => list.some((p) => Math.abs(p.x - x) < d && Math.abs(p.z - z) < d && Math.hypot(p.x - x, p.z - z) < d);
  let guard = 0;
  while (pines.length < 600 && guard++ < 20000) {
    const x = FOREST.x0 + rnd() * (FOREST.x1 - FOREST.x0), z = FOREST.z0 + rnd() * (FOREST.z1 - FOREST.z0);
    if (blockedForFlora(x, z) || tooClose(pines, x, z, 3)) continue;
    pines.push({ x, z, rotY: rnd() * 6.28, scale: 0.75 + rnd() * 0.6, variant: Math.floor(rnd() * 3) });
  }
  guard = 0;
  const field = [];
  while (field.length < 150 && guard++ < 20000) {
    const x = -140 + rnd() * 326, z = -182 + rnd() * 362;
    if (inForest(x, z) || blockedForFlora(x, z)) continue;
    if (tooClose(field, x, z, 6)) continue;
    field.push({ x, z, rotY: rnd() * 6.28, scale: 0.7 + rnd() * 0.5, variant: Math.floor(rnd() * 3) });
  }
  pines.push(...field);
  guard = 0;
  while (dead.length < 40 && guard++ < 20000) {
    const x = -140 + rnd() * 326, z = -182 + rnd() * 362;
    if (inForest(x, z) || blockedForFlora(x, z) || tooClose(pines, x, z, 4)) continue;
    dead.push({ x, z, rotY: rnd() * 6.28, scale: 0.8 + rnd() * 0.5, variant: Math.floor(rnd() * 2) });
  }
  guard = 0;
  while (rocks.length < 80 && guard++ < 20000) {
    const x = -140 + rnd() * 326, z = -182 + rnd() * 362;
    if (blockedForFlora(x, z, 6) || tooClose(pines, x, z, 2.5) || tooClose(rocks, x, z, 5)) continue;
    rocks.push({ x, z, rotY: rnd() * 6.28, scale: 0.5 + rnd() * 1.1, variant: Math.floor(rnd() * 3) });
  }
  return { pines, dead, rocks };
}
