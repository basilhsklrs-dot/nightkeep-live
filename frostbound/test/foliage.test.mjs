import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFoliageFader, FOLIAGE } from '../src/logic/foliage.js';
import { createCollisionWorld } from '../src/logic/collision.js';

const pine = (x, z, extra = {}) => ({ x, y: 0, z, scale: 1, variant: 2, ...extra });

test('πεύκο γύρω από την κάμερα σβήνει, μακρινό όχι', () => {
  const pines = [pine(0, 0), pine(30, 0)];
  const f = createFoliageFader(pines);
  const s = f.update({ x: 1, y: 3, z: 0 }, { x: 1, y: 1.5, z: 5 });
  assert.deepEqual([...s], [0]);
});

test('πεύκο ανάμεσα σε κάμερα και ήρωα σβήνει, πίσω από τον ήρωα όχι', () => {
  const pines = [pine(0, 5), pine(0, 16)];
  const f = createFoliageFader(pines);
  const s = f.update({ x: 0, y: 4, z: 0 - 4 }, { x: 0, y: 1.5, z: 10 });
  assert.ok(s.has(0));
  assert.ok(!s.has(1));
});

test('υστέρηση: μένει σβηστό λίγο πιο έξω, ξαναεμφανίζεται μακριά', () => {
  const pines = [pine(0, 0)];
  const f = createFoliageFader(pines);
  const far = FOLIAGE.radius[2] + FOLIAGE.nearPad;
  assert.ok(f.update({ x: far - 0.2, y: 3, z: 0 }, { x: far + 5, y: 1.5, z: 0 }).has(0));
  assert.ok(f.update({ x: far + 0.2, y: 3, z: 0 }, { x: far + 5, y: 1.5, z: 0 }).has(0));
  assert.ok(!f.update({ x: far + 2, y: 3, z: 0 }, { x: far + 7, y: 1.5, z: 0 }).has(0));
});

test('κάμερα ψηλά πάνω από την κορυφή: δεν σβήνει', () => {
  const f = createFoliageFader([pine(0, 0)]);
  assert.equal(f.update({ x: 0.5, y: 40, z: 0 }, { x: 20, y: 1.5, z: 0 }).size, 0);
});

test('όριο πλήθους: κρατά τα κοντινότερα', () => {
  const pines = [];
  for (let i = 0; i < 40; i++) pines.push(pine(0, i * 0.5));
  const f = createFoliageFader(pines);
  const s = f.update({ x: 0, y: 3, z: 0 }, { x: 0, y: 1.5, z: 20 });
  assert.equal(s.size, FOLIAGE.max);
  assert.ok(s.has(0));
});

test('κάμερα: αρχή μέσα στον κύκλο φυλλώματος → κόβει ακόμα στον κορμό', () => {
  const w = createCollisionWorld();
  w.addCircle({ x: 0, z: 0, r: 0.4, cam: true, camR: 2.3 });
  // ο ήρωας δίπλα στο δέντρο (μέσα στο camR), η κάμερα πίσω από τον κορμό
  const t = w.segment(0, 1, 0, -4, 'cam');
  assert.ok(t > 0 && t < 1, String(t));
  // περνά δίπλα από τον κορμό: ελεύθερο
  assert.equal(w.segment(1.5, 1, 1.5, -4, 'cam'), 1);
});

test('ο ήρωας κάτω από το φύλλωμα πεύκου που είναι πίσω του: σβήνει', () => {
  const pines = [pine(0.4, 10.6)];
  const f = createFoliageFader(pines);
  assert.ok(f.update({ x: 0, y: 3, z: 5.5 }, { x: 0, y: 1.5, z: 10 }).has(0));
});
