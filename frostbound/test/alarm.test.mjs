import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAlarm } from '../src/logic/alarm.js';

const tick = (a, secs, hidden, dt = 0.1) => { for (let t = 0; t < secs - 1e-9; t += dt) a.tick(dt, hidden); };

test('ναός → +1, μέγιστο 3', () => {
  const a = createAlarm();
  a.onTempleBurned(); assert.equal(a.level, 1);
  a.onTempleBurned(); a.onTempleBurned(); a.onTempleBurned();
  assert.equal(a.level, 3);
});

test('πρώτο χτύπημα 0→1, 4 χτυπήματα 1→2', () => {
  const a = createAlarm();
  a.onGuardHit(); assert.equal(a.level, 1);
  a.onGuardHit(); a.onGuardHit(); a.onGuardHit(); assert.equal(a.level, 1);
  a.onGuardHit(); assert.equal(a.level, 2);
  for (let i = 0; i < 20; i++) a.onGuardHit();
  assert.equal(a.level, 3);
});

test('πέφτει κατά 1 μετά από 20 δ κρυμμένος', () => {
  const a = createAlarm(); a.set(2);
  tick(a, 19.5, true); assert.equal(a.level, 2);
  tick(a, 0.6, true); assert.equal(a.level, 1);
  assert.ok(a.calm < 1);
});

test('δεν πέφτει αν το hidden διακοπεί στα 19 δ', () => {
  const a = createAlarm(); a.set(1);
  tick(a, 19, true); a.tick(0.1, false);
  assert.equal(a.calm, 0);
  tick(a, 5, true); assert.equal(a.level, 1);
});

test('δεν πάει κάτω από 0 και επιστρέφει γεγονότα', () => {
  const a = createAlarm(); a.set(1);
  const evs = [];
  for (let t = 0; t < 60; t += 0.1) { const e = a.tick(0.1, true); if (e) evs.push(e); }
  assert.equal(a.level, 0);
  assert.deepEqual(evs, ['down']);
  a.reset(); assert.equal(a.level, 0); assert.equal(a.calm, 0);
});
