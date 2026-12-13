import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heightAt, ICE_Y, ISLAND_Y } from '../src/world/terrain.js';
import { generateFlora, distToPaths, TEMPLES, lakeValue } from '../src/logic/layout.js';

test('heightAt ντετερμινιστική και σε όρια ±2 εκτός ειδικών ζωνών', () => {
  for (let i = 0; i < 200; i++) {
    const x = 40 + i * 0.7, z = -100 + i * 1.1;
    assert.equal(heightAt(x, z), heightAt(x, z));
    assert.ok(Math.abs(heightAt(x, z)) <= 2.01);
  }
});

test('0 στο χωριό και στην αυλή', () => {
  for (const [x, z] of [[0, 140], [0, 150], [14, 150], [-20, 130], [25, 120], [0, -170], [10, -160], [-15, -180], [0, -146]]) {
    assert.equal(heightAt(x, z), 0, `(${x},${z})`);
  }
});

test('μονοπάτια επίπεδα, πάγος, νησίδα, προεξοχή, φιόρδ', () => {
  assert.equal(heightAt(0, 60), 0);
  assert.equal(heightAt(52, -50), 0);
  assert.equal(heightAt(20, -40), ICE_Y);
  assert.equal(heightAt(0, -40), ISLAND_Y);
  assert.ok(Math.abs(heightAt(-130, -30) - 4) < 1e-9);
  assert.ok(heightAt(-152, 0) < -2);
});

test('δέντρα ντετερμινιστικά και μακριά από μονοπάτια, ναούς, λίμνη', () => {
  const a = generateFlora(), b = generateFlora();
  assert.deepEqual(a.pines.slice(0, 5), b.pines.slice(0, 5));
  assert.ok(a.pines.length >= 700, `pines ${a.pines.length}`);
  assert.equal(a.dead.length, 40);
  assert.equal(a.rocks.length, 80);
  for (const t of [...a.pines, ...a.dead]) {
    assert.ok(distToPaths(t.x, t.z) >= 8);
    assert.ok(lakeValue(t.x, t.z) >= 1);
    for (const tm of Object.values(TEMPLES)) assert.ok(Math.hypot(t.x - tm.x, t.z - tm.z) >= 14);
    assert.ok(!(t.x >= -10 && t.x <= 25 && t.z >= 60 && t.z <= 170));
  }
});
