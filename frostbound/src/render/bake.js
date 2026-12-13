// Συγχώνευση στατικών αντικειμένων σε λίγα meshes (ένα ανά υλικό) για λιγότερα draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const sig = (geo) => Object.keys(geo.attributes).sort().join(',');

/** objects: Object3D που έχουν ήδη θέση στον κόσμο. → Group με συγχωνευμένα meshes */
export function bakeStatic(objects, name = 'baked') {
  const buckets = new Map();
  const keep = [];
  for (const root of objects) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.morphTargetInfluences) { keep.push(o); return; }
      let geo = o.geometry.clone();
      if (geo.index) geo = geo.toNonIndexed();
      geo.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.morphAttributes || {})) delete geo.morphAttributes[k];
      const key = `${o.material.uuid}|${sig(geo)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: o.material, geos: [], cast: o.castShadow }));
      b.geos.push(geo);
    });
  }
  const group = new THREE.Group();
  group.name = name;
  for (const b of buckets.values()) {
    let merged = null;
    try { merged = mergeGeometries(b.geos, false); } catch { merged = null; }
    if (!merged) { for (const g of b.geos) group.add(new THREE.Mesh(g, b.mat)); continue; }
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, b.mat);
    m.matrixAutoUpdate = false;
    group.add(m);
    for (const g of b.geos) g.dispose();
  }
  // Ό,τι δεν συγχωνεύεται μένει ως έχει (με τον πίνακα του κόσμου)
  for (const o of keep) {
    const c = o.clone();
    o.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    group.add(c);
  }
  return group;
}
