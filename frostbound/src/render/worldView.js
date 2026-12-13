// Ο κόσμος: έδαφος, μονοπάτια, πάγος, νερό, δέντρα/βράχοι (instanced), κτίρια, ναοί, πύλη.
import * as THREE from 'three';
import { heightAt, ICE_Y } from '../world/terrain.js';
import { LOC, PATHS, PATH_WIDTH, HOUSES, FENCES, SIGNPOSTS, TEMPLES, TEMPLE_IDS, CASTLE, castleWalls, MOUNTAINS } from '../logic/layout.js';
import { TEMPLE } from '../logic/tuning.js';
import { bakeStatic } from './bake.js';
import { createFoliageFade } from './foliageFade.js';

function terrainMesh(mat) {
  const size = 400, seg = 110;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.name = 'terrain';
  return m;
}

function roadMesh(mat) {
  const pos = [], idx = [];
  let base = 0;
  for (const path of PATHS) {
    const pts = [];
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const [x, z] = pts[i], w = PATH_WIDTH / 2;
      for (const s of [-1, 1]) {
        const px = x - dz * w * s, pz = z + dx * w * s;
        pos.push(px, heightAt(px, pz) + 0.04, pz);
      }
      if (i > 0) { const q = base + (i - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    base += pts.length * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = []; for (let i = 0; i < pos.length / 3; i++) uv.push(i % 2, Math.floor(i / 2) * 0.75);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

function lakeMesh(mat) {
  const geo = new THREE.CircleGeometry(1, 48);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(LOC.lake.rx * 1.06, 1, LOC.lake.rz * 1.06);
  m.position.set(LOC.lake.x, ICE_Y + 0.03, LOC.lake.z);
  m.receiveShadow = true;
  return m;
}

function waterMesh(mat) {
  const geo = new THREE.PlaneGeometry(120, 460);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(-147 - 60, -2, 0);
  return m;
}

/** Χωρίζει μετασχηματισμούς σε κομμάτια για frustum culling. */
function chunked(list, cell) {
  const map = new Map();
  for (const t of list) {
    const k = `${Math.floor(t.x / cell)},${Math.floor(t.z / cell)}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  return [...map.values()];
}
function fixBounds(o) {
  o.traverse((m) => { if (m.isInstancedMesh) { m.computeBoundingSphere(); m.computeBoundingBox?.(); m.castShadow = false; } });
}

export function createWorldView(art, scene, flora) {
  const root = new THREE.Group(); root.name = 'world';
  scene.add(root);
  const M = art.materials;
  root.add(terrainMesh(M.snow), roadMesh(M.road), lakeMesh(M.ice), waterMesh(M.water));

  // Δέντρα, ξερά δέντρα, βράχοι (instanced, σε κομμάτια)
  const withY = (t) => ({ x: t.x, y: heightAt(t.x, t.z), z: t.z, rotY: t.rotY, scale: t.scale, variant: t.variant });
  const pineMeshes = [];
  for (const [name, list, cell] of [['pine', flora.pines, 170], ['deadTree', flora.dead, 400], ['rock', flora.rocks, 400]]) {
    for (const part of chunked(list.map(withY), cell)) {
      const o = art.instanced(name, part); fixBounds(o); root.add(o);
      if (name === 'pine') o.traverse((m) => { if (m.isInstancedMesh) pineMeshes.push(m); });
    }
  }
  const foliage = createFoliageFade(root, flora.pines.map(withY), pineMeshes);

  // Στατικά κτίρια → συγχώνευση ανά περιοχή
  const place = (o, x, z, rotY = 0, y = heightAt(x, z)) => { o.position.set(x, y, z); o.rotation.y = rotY; return o; };
  const village = [];
  for (const h of HOUSES) village.push(place(art.build(h.kind, h.variant), h.x, h.z, h.rotY));
  for (const f of FENCES) village.push(place(art.build('fence'), f.x, f.z, f.rotY));
  for (const s of SIGNPOSTS) village.push(place(art.build('signpost'), s.x, s.z, s.rotY));
  root.add(bakeStatic(village, 'village'));

  const castle = [];
  // Το μήκος ενός κομματιού τείχους δεν ορίζεται στη σύμβαση: μετριέται και τεντώνεται.
  const probe = art.build('castleWall');
  const size = new THREE.Box3().setFromObject(probe).getSize(new THREE.Vector3());
  const longZ = size.z > size.x;
  const unit = Math.max(1, longZ ? size.z : size.x);
  for (const w of castleWalls()) {
    const len = Math.max(w.w, w.d), along = w.w >= w.d;
    const n = Math.max(1, Math.round(len / unit));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const wall = i === 0 && castle.length === 0 ? probe : art.build('castleWall');
      const stretch = len / n / unit;
      if (longZ) wall.scale.z = stretch; else wall.scale.x = stretch;
      const rot = (along ? 0 : Math.PI / 2) + (longZ ? Math.PI / 2 : 0);
      castle.push(place(wall, w.x + (along ? t * len : 0), w.z + (along ? 0 : t * len), rot));
    }
  }
  for (const [x, z] of CASTLE.towers) castle.push(place(art.build('castleTower'), x, z));
  castle.push(place(art.build('castleGate'), LOC.gate.x, LOC.gate.z, 0));
  root.add(bakeStatic(castle, 'castle'));

  const far = [];
  for (const m of MOUNTAINS) far.push(place(art.build('mountain', m.variant), m.x, m.z, m.rotY, -1));
  far.push(place(art.build('islandRock'), LOC.island.x, LOC.island.z, 0, 0.4));
  root.add(bakeStatic(far, 'mountains'));

  // Φωτιά του χωριού, πυρσός και σπαθί
  const brazier = place(art.build('brazier'), LOC.brazier.x, LOC.brazier.z);
  root.add(brazier);
  const brazierFire = art.fx.fire(1.0);
  brazierFire.object.position.set(LOC.brazier.x, 1.0, LOC.brazier.z);
  root.add(brazierFire.object);
  const torchProp = art.prop('torch');
  torchProp.position.set(LOC.brazier.x + 0.55, 0.05, LOC.brazier.z + 0.1);
  torchProp.rotation.z = -0.35;
  root.add(torchProp);
  const cairn = place(art.build('cairn'), LOC.cairn.x, LOC.cairn.z);
  root.add(cairn);
  let cairnSword = cairn.getObjectByName('sword');
  if (!cairnSword) {
    cairnSword = art.prop('sword');
    cairnSword.position.set(LOC.cairn.x, heightAt(LOC.cairn.x, LOC.cairn.z) + 0.5, LOC.cairn.z);
    cairnSword.rotation.x = Math.PI; cairnSword.position.y += 0.9;
    root.add(cairnSword);
  }

  // Ναοί
  const temples = {};
  for (const id of TEMPLE_IDS) {
    const t = TEMPLES[id], y = heightAt(t.x, t.z);
    const intact = place(art.build('templePrison'), t.x, t.z, 0, y);
    const burned = place(art.build('templeBurned'), t.x, t.z, 0, y);
    burned.visible = false;
    root.add(intact, burned);
    intact.updateMatrixWorld(true);
    const anchors = [];
    (intact.getObjectByName('fireAnchors')?.children || []).forEach((a) => { const p = new THREE.Vector3(); a.getWorldPosition(p); anchors.push(p); });
    const spiritPos = new THREE.Vector3(); intact.getObjectByName('spiritAnchor').getWorldPosition(spiritPos);
    const fires = anchors.slice(0, 5).map((p) => { const f = art.fx.fire(1.2); f.object.position.copy(p); f.object.visible = false; root.add(f.object); return f; });
    temples[id] = { intact, burned, fires, spiritPos, pos: new THREE.Vector3(t.x, y, t.z), wasBurned: null };
  }

  // Σφραγίδα
  const seal = art.fx.sealBarrier();
  seal.object.position.set(LOC.gate.x, 0, LOC.gate.z);
  root.add(seal.object);

  // Φως φωτιάς: μία PointLight για την κοντινότερη φωτιά (σταθερός αριθμός φώτων)
  const fireLight = new THREE.PointLight(0xff7a1a, 0, 14, 1.6);
  fireLight.position.set(LOC.brazier.x, 1.8, LOC.brazier.z);
  root.add(fireLight);

  let flick = 0;
  return {
    root, temples, foliage,
    /** Συγχρονισμός με την κατάσταση της προσομοίωσης. */
    update(dt, g, focus) {
      flick += dt;
      brazierFire.update(dt);
      const hasTorch = g.progress.data.weapons.includes('torch');
      torchProp.visible = !hasTorch;
      cairnSword.visible = !g.progress.data.weapons.includes('sword');
      seal.setOpen(g.gateOpen());
      seal.update(dt);
      // ναοί
      let best = { d: Math.hypot(focus.x - LOC.brazier.x, focus.z - LOC.brazier.z), pos: [LOC.brazier.x, 1.8, LOC.brazier.z], k: 1 };
      for (const id of TEMPLE_IDS) {
        const v = temples[id], st = g.temples[id];
        if (v.wasBurned !== st.burned) { v.intact.visible = !st.burned; v.burned.visible = st.burned; v.wasBurned = st.burned; }
        const burning = st.burned ? (st.burnedT < TEMPLE.burnedFireTime ? 1 : 0.18) : st.progress;
        for (const f of v.fires) {
          f.object.visible = burning > 0.01;
          if (f.object.visible) { f.setIntensity(Math.min(1, burning)); f.update(dt); }
        }
        if (burning > 0.05) {
          const d = Math.hypot(focus.x - v.pos.x, focus.z - v.pos.z);
          if (d < best.d) best = { d, pos: [v.pos.x, v.pos.y + 2.5, v.pos.z], k: burning };
        }
      }
      fireLight.position.set(...best.pos);
      fireLight.intensity = best.d < 40 ? (8 + Math.sin(flick * 17) * 1.2 + Math.sin(flick * 7.3)) * best.k : 0;
      fireLight.distance = 14 + best.k * 10;
    },
    templeFireNear(focus) {
      for (const id of TEMPLE_IDS) {
        const v = temples[id];
        if (v.fires.some((f) => f.object.visible) && Math.hypot(focus.x - v.pos.x, focus.z - v.pos.z) < 30) return true;
      }
      return false;
    },
  };
}
