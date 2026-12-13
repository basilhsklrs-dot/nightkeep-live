// Στατικά εμπόδια του κόσμου (2D) από το layout. Καθαρή λογική.
import { createCollisionWorld } from './collision.js';
import { HOUSES, FENCES, SIGNPOSTS, TEMPLES, LOC, CASTLE, castleWalls, generateFlora } from './layout.js';
import { TEMPLE } from './tuning.js';

export function buildColliders(flora = generateFlora()) {
  const w = createCollisionWorld();
  for (const h of HOUSES) w.addBox({ x: h.x, z: h.z, hw: h.w / 2, hd: h.d / 2, rot: h.rotY, tag: 'house' });
  for (const f of FENCES) w.addBox({ x: f.x, z: f.z, hw: 2, hd: 0.15, rot: f.rotY, sight: false, cam: false, tag: 'fence' });
  for (const s of SIGNPOSTS) w.addCircle({ x: s.x, z: s.z, r: 0.2, tag: 'sign' });
  w.addCircle({ x: LOC.brazier.x, z: LOC.brazier.z, r: 0.5, tag: 'brazier' });
  w.addCircle({ x: LOC.cairn.x, z: LOC.cairn.z, r: 0.5, tag: 'cairn' });
  // Ο ναός είναι τετράγωνος (βάση 7×7, χωρίς στροφή στο worldView): κουτί για κίνηση, όραση και κάμερα
  for (const t of Object.values(TEMPLES)) w.addBox({ x: t.x, z: t.z, hw: TEMPLE.half, hd: TEMPLE.half, rot: 0, tag: `temple:${t.id}` });
  for (const p of castleWalls()) w.addBox({ x: p.x, z: p.z, hw: p.w / 2, hd: p.d / 2, tag: 'wall' });
  for (const [x, z] of CASTLE.towers) w.addCircle({ x, z, r: 3.3, sight: true, cam: true, tag: 'tower' });
  // Η Σφραγίδα στην πύλη (ενεργή όσο είναι κλειστή) και στένεμα για οχήματα (άνοιγμα 2 μ.)
  const seal = w.addBox({ x: LOC.gate.x, z: LOC.gate.z, hw: CASTLE.gateHalf + 0.2, hd: 1, sight: false, cam: false, tag: 'seal' });
  w.addBox({ x: -2, z: LOC.gate.z, hw: 1, hd: 1, vehicleOnly: true, tag: 'gateV' });
  w.addBox({ x: 2, z: LOC.gate.z, hw: 1, hd: 1, vehicleOnly: true, tag: 'gateV' });
  // Η κάμερα κόβει μόνο στον κορμό· το φύλλωμα που την κρύβει σβήνει (render/foliageFade.js)
  for (const t of flora.pines) w.addCircle({ x: t.x, z: t.z, r: 0.4, cam: true, camR: 0.75, camSoft: true, tag: 'tree' });
  for (const t of flora.dead) w.addCircle({ x: t.x, z: t.z, r: 0.4, tag: 'tree' });
  for (const r of flora.rocks) w.addCircle({ x: r.x, z: r.z, r: 0.9 * r.scale, tag: 'rock' });
  return { world: w, seal, flora };
}
