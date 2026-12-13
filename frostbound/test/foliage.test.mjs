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

test('κάμερα μέσα ή πολύ κοντά στην κόμη: το πεύκο κρύβεται εντελώς (όχι ημιδιάφανο)', () => {
  const R = FOLIAGE.radius[2];
  const pines = [pine(0, 0), pine(0, 30)];
  const f = createFoliageFader(pines);
  // κάμερα μέσα στην κόμη
  f.update({ x: 1, y: 3, z: 0 }, { x: 1, y: 1.5, z: 5 });
  assert.ok(f.hidden.has(0));
  // κοντά (< 1.2 μ. από την κόμη)
  f.update({ x: R + 1.0, y: 3, z: 0 }, { x: R + 1.0, y: 1.5, z: 5 });
  assert.ok(f.hidden.has(0));
  // μακριά: όχι κρυμμένο
  f.update({ x: R + 3, y: 3, z: 0 }, { x: R + 3, y: 1.5, z: 5 });
  assert.ok(!f.hidden.has(0));
  // ανάμεσα σε κάμερα και ήρωα αλλά μακριά από την κάμερα: μόνο ημιδιάφανο
  f.update({ x: 0, y: 3, z: 20 }, { x: 0, y: 1.5, z: 40 });
  assert.ok(f.faded.has(1) && !f.hidden.has(1));
});

test('κάμερα: τα «μαλακά» εμπόδια (πεύκα) ξεχωρίζουν από τα σκληρά', () => {
  const w = createCollisionWorld();
  w.addCircle({ x: 0, z: -2, r: 0.4, cam: true, camR: 0.75, camSoft: true });
  w.addBox({ x: 0, z: -6, hw: 1, hd: 0.5 });
  const hard = w.segment(0, 0, 0, -10, 'cam', { soft: false });
  const soft = w.segment(0, 0, 0, -10, 'cam', { soft: true });
  assert.ok(Math.abs(hard - 0.55) < 1e-9, String(hard));
  assert.ok(soft > 0.1 && soft < 0.2, String(soft));
  assert.ok(w.segment(0, 0, 0, -10, 'cam') < 0.2);
});
