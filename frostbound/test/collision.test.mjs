import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollisionWorld } from '../src/logic/collision.js';

test('κύκλος σπρώχνεται έξω από περιστραμμένο κουτί και κύκλο', () => {
  const w = createCollisionWorld();
  w.addBox({ x: 0, z: 0, hw: 3, hd: 4, rot: Math.PI / 2 });
  const p = { x: 0, z: 2.5 };          // μέσα: περιστραμμένο, άρα το hw κατά z
  assert.equal(w.resolve(p, 0.4), true);
  assert.ok(Math.abs(p.z) >= 3.39, JSON.stringify(p));
  w.addCircle({ x: 10, z: 0, r: 1 });
  const q = { x: 10.5, z: 0 };
  w.resolve(q, 0.4);
  assert.ok(Math.abs(Math.hypot(q.x - 10, q.z) - 1.4) < 1e-6);
});

test('τμήμα: όραση κόβεται από κουτί, όχι από κύκλο χωρίς σημαία', () => {
  const w = createCollisionWorld();
  w.addBox({ x: 0, z: 0, hw: 1, hd: 1 });
  w.addCircle({ x: 0, z: 10, r: 0.4 });
  assert.equal(w.blocked(-5, 0, 5, 0), true);
  assert.equal(w.blocked(-5, 10, 5, 10), false);
  const t = w.segment(-5, 0, 5, 0, 'cam');
  assert.ok(Math.abs(t - 0.4) < 1e-9);
});

test('απενεργοποιημένο εμπόδιο και εμπόδια μόνο για οχήματα', () => {
  const w = createCollisionWorld();
  const seal = w.addBox({ x: 0, z: 0, hw: 3, hd: 1 });
  w.addBox({ x: 0, z: 0, hw: 0.5, hd: 1, vehicleOnly: true });
  seal.enabled = false;
  assert.equal(w.free(2, 0, 0.4), true);
  assert.equal(w.free(0, 0, 0.4), true);
  assert.equal(w.free(0, 0, 0.4, { vehicle: true }), false);
});

test('ναός: η κάμερα κόβει στο τετράγωνο σχήμα του (και στις γωνίες)', async () => {
  const { buildColliders } = await import('../src/logic/worldColliders.js');
  const { TEMPLES } = await import('../src/logic/layout.js');
  const { world } = buildColliders({ pines: [], dead: [], rocks: [] });
  for (const t of Object.values(TEMPLES)) {
    // διαγώνια προς τη γωνία: ο παλιός κύκλος r=3.8 δεν θα έκοβε πριν από 4.4 μ.
    const ax = t.x + 7, az = t.z + 7;
    const tt = world.segment(ax, az, t.x, t.z, 'cam');
    const d = (1 - tt) * Math.hypot(7, 7);
    assert.ok(Math.abs(d - Math.hypot(3.5, 3.5)) < 0.05, `${t.id}: ${d}`);
    // ο ήρωας δεν μπαίνει στη γωνία της βάσης
    const p = { x: t.x + 3.2, z: t.z + 3.2 };
    world.resolve(p, 0.4);
    assert.ok(Math.max(Math.abs(p.x - t.x), Math.abs(p.z - t.z)) >= 3.89, JSON.stringify(p));
  }
});
