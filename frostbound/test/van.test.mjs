import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVan, updateVan } from '../src/logic/vehicle.js';

const drive = (v, secs, input, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) updateVan(v, dt, input); };

test('επιτάχυνση 7 μ/δ² έως 22 μ/δ', () => {
  const v = createVan({ x: 0, z: 0, rotY: Math.PI });
  drive(v, 1, { throttle: 1 });
  assert.ok(Math.abs(v.speed - 7) < 0.2, String(v.speed));
  drive(v, 10, { throttle: 1 });
  assert.equal(v.speed, 22);
  assert.ok(v.z < -100, 'κινείται βόρεια');
});

test('φρένο 14 μ/δ²', () => {
  const v = createVan({ x: 0, z: 0, rotY: 0 });
  v.speed = 14;
  drive(v, 0.5, { throttle: -1 });
  assert.ok(Math.abs(v.speed - 7) < 0.3, String(v.speed));
});

test('όπισθεν μόνο μετά από 0.3 δ σταματημένο', () => {
  const v = createVan({ x: 0, z: 0, rotY: 0 });
  drive(v, 0.25, { throttle: -1 });
  assert.equal(v.speed, 0);
  drive(v, 1.5, { throttle: -1 });
  assert.ok(v.speed < -3 && v.speed >= -6, String(v.speed));
});

test('τιμόνι δεξιά στρίβει δεξιά (από βορρά προς ανατολή)', () => {
  const v = createVan({ x: 0, z: 0, rotY: Math.PI });
  v.speed = 10;
  drive(v, 1, { throttle: 1, steer: 1 });
  assert.ok(v.rotY < Math.PI - 0.3);
  assert.ok(v.x > 0);
});

test('ελεύθερη επιβράδυνση και πάγος γλιστράει', () => {
  const v = createVan({ x: 0, z: 0, rotY: 0 });
  v.speed = 6; v.vz = 6;
  drive(v, 1, {});
  assert.ok(Math.abs(v.speed - 3) < 0.1);
  const a = createVan({ x: 0, z: 0, rotY: 0 }), b = createVan({ x: 0, z: 0, rotY: 0 });
  drive(a, 2, { throttle: 1 }); drive(b, 2, { throttle: 1, ice: true });
  assert.ok(b.speed < a.speed * 0.6);
});
