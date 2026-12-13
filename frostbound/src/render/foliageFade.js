// Σβήσιμο πεύκων που κρύβουν τον ήρωα ή βρίσκονται πάνω στην κάμερα.
// Το instance κρύβεται στο αρχικό InstancedMesh (μηδενικό scale) και ζωγραφίζεται
// σε μικρό διαφανές InstancedMesh με κλώνο του υλικού. Δεν αγγίζει τον κώδικα του art.
import * as THREE from 'three';
import { createFoliageFader, FOLIAGE } from '../logic/foliage.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const GHOST_OPACITY = 0.22;
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const posKey = (x, z) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

/** pines: [{x,y,z,scale,variant}], meshes: τα InstancedMesh των πεύκων. */
export function createFoliageFade(root, pines, meshes) {
  const byPos = new Map();
  pines.forEach((p, i) => byPos.set(posKey(p.x, p.z), i));
  const slot = new Array(pines.length).fill(null); // pine → {mesh, i, matrix}
  const ghosts = new Map(); // geometry → InstancedMesh
  const ghostMats = new Map();
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _m);
      _p.setFromMatrixPosition(_m);
      const k = byPos.get(posKey(_p.x, _p.z));
      if (k === undefined) continue;
      slot[k] = { mesh, i, matrix: _m.clone() };
    }
    if (!ghosts.has(mesh.geometry)) {
      let mats = ghostMats.get(mesh.material);
      if (!mats) {
        // 1) μόνο βάθος (για να φαίνεται μόνο η μπροστινή επιφάνεια, όχι 5 όροφοι μαζί)
        const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, opacity: 0 });
        depth.depthWrite = true;
        // 2) χρώμα, ημιδιάφανο, μόνο εκεί που το βάθος ταιριάζει
        const color = mesh.material.clone();
        color.transparent = true; color.opacity = GHOST_OPACITY; color.depthWrite = false; color.depthFunc = THREE.LessEqualDepth;
        mats = { depth, color };
        ghostMats.set(mesh.material, mats);
      }
      const g = new THREE.InstancedMesh(mesh.geometry, mats.color, FOLIAGE.max);
      const d = new THREE.InstancedMesh(mesh.geometry, mats.depth, FOLIAGE.max);
      d.instanceMatrix = g.instanceMatrix; // κοινοί μετασχηματισμοί
      for (const [m, order, tag] of [[d, 2, 'depth'], [g, 3, 'ghost']]) {
        m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
        m.renderOrder = order; m.name = `${mesh.name}_${tag}`;
        root.add(m);
      }
      g.userData.depth = d;
      ghosts.set(mesh.geometry, g);
    }
  }
  const fader = createFoliageFader(pines);
  let shown = new Set();
  let shownHidden = new Set();

  function apply(next, hidden) {
    const dirty = new Set();
    for (const i of shown) if (!next.has(i) && slot[i]) { const s = slot[i]; s.mesh.setMatrixAt(s.i, s.matrix); dirty.add(s.mesh); }
    for (const i of next) if (!shown.has(i) && slot[i]) { const s = slot[i]; s.mesh.setMatrixAt(s.i, ZERO); dirty.add(s.mesh); }
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    for (const g of ghosts.values()) g.count = 0;
    for (const i of next) {
      const s = slot[i];
      if (!s || hidden.has(i)) continue; // η κάμερα είναι μέσα/πάνω στην κόμη: καθόλου φάντασμα
      const g = ghosts.get(s.mesh.geometry);
      if (g.count >= FOLIAGE.max) continue;
      g.setMatrixAt(g.count++, s.matrix);
    }
    for (const g of ghosts.values()) {
      g.instanceMatrix.needsUpdate = true;
      g.userData.depth.count = g.count;
      g.visible = g.userData.depth.visible = g.count > 0;
    }
    shown = new Set(next);
    shownHidden = new Set(hidden);
  }
  const same = (a, b) => a.size === b.size && [...a].every((i) => b.has(i));

  return {
    /** cam: Vector3 θέσης κάμερας, target: {x,y,z} (κεφάλι ήρωα). */
    update(cam, target) {
      const next = fader.update(cam, target);
      if (same(next, shown) && same(fader.hidden, shownHidden)) return;
      apply(next, fader.hidden);
    },
    clear() { if (shown.size) apply(new Set(), new Set()); },
    get count() { return shown.size; },
  };
}
