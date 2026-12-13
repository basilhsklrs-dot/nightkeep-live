import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, createFighter, startAttack, startRoll, applyHit, applyDamage, tickFighter } from '../src/logic/combat.js';

const run = (f, secs, dt = 1 / 60) => { let dmg = 0; for (let t = 0; t < secs - 1e-9; t += dt) dmg += tickFighter(f, dt); return dmg; };

test('ο πυρσός βάζει φωτιά που σβήνει σε 4 δ με 24 ζημιά', () => {
  const a = createFighter({ maxHp: 100 });
  const t = createFighter({ maxHp: 100 });
  const atk = startAttack(a, 'torch', 'light');
  const r = applyHit(t, atk);
  assert.equal(r.ignited, true);
  assert.equal(t.hp, 90);
  assert.ok(t.burn > 0);
  const burnDmg = run(t, 5);
  assert.ok(Math.abs(burnDmg - 24) < 1e-6, `burn ${burnDmg}`);
  assert.equal(t.burn, 0);
  assert.ok(Math.abs(t.hp - 66) < 1e-6);
});

test('νέα φωτιά ανανεώνει, δεν στοιβάζεται', () => {
  const t = createFighter({ maxHp: 200 });
  const atk = { ...WEAPONS.torch.light[0], burns: true };
  applyHit(t, atk); run(t, 2); applyHit(t, atk);
  assert.equal(t.burn, 4);
});

test('το σπαθί χτυπά δυνατότερα από τη γροθιά', () => {
  assert.ok(WEAPONS.sword.light[0].damage > WEAPONS.fists.light[0].damage);
  assert.ok(WEAPONS.sword.heavy.damage > WEAPONS.fists.heavy.damage);
  const a = createFighter({ maxHp: 100 });
  const s = startAttack(a, 'sword', 'heavy');
  assert.equal(s.damage, 40);
  assert.equal(s.burns, false);
});

test('το roll δίνει i-frames στα 0.2 δ αλλά όχι στα 0.45 δ', () => {
  const f = createFighter({ maxHp: 100 });
  assert.equal(startRoll(f), true);
  run(f, 0.2);
  const hit = { damage: 10, stun: 0.3 };
  assert.equal(applyHit(f, hit).ignored, true);
  assert.equal(f.hp, 100);
  run(f, 0.25);
  const r = applyHit(f, hit);
  assert.equal(r.ignored, false);
  assert.equal(f.hp, 90);
});

test('roll cooldown 0.8 δ', () => {
  const f = createFighter({ maxHp: 100 });
  assert.equal(startRoll(f), true);
  run(f, 0.5);
  assert.equal(startRoll(f), false);
  run(f, 0.35);
  assert.equal(startRoll(f), true);
});

test('το cooldown μπλοκάρει δεύτερη επίθεση', () => {
  const f = createFighter({ maxHp: 100 });
  assert.ok(startAttack(f, 'fists', 'light'));
  assert.equal(startAttack(f, 'fists', 'light'), null);
  run(f, 0.43);
  assert.ok(startAttack(f, 'fists', 'light'));
});

test('combo γροθιών 8/8/12 μέσα στο παράθυρο, αλλιώς από την αρχή', () => {
  const f = createFighter({ maxHp: 100 });
  const dmg = [];
  for (let i = 0; i < 3; i++) { dmg.push(startAttack(f, 'fists', 'light').damage); run(f, 0.43); }
  assert.deepEqual(dmg, [8, 8, 12]);
  run(f, 1);
  assert.equal(startAttack(f, 'fists', 'light').damage, 8);
});

test('hp ποτέ κάτω από 0 και killed μία φορά', () => {
  const f = createFighter({ maxHp: 20 });
  const r1 = applyDamage(f, 50);
  assert.equal(f.hp, 0);
  assert.equal(r1.killed, true);
  assert.equal(f.dead, true);
  const r2 = applyHit(f, { damage: 10 });
  assert.equal(r2.killed, false);
  assert.equal(f.hp, 0);
  f.burn = 4; run(f, 1);
  assert.equal(f.hp, 0);
});

test('stun από χτύπημα και καμία επίθεση όσο διαρκεί', () => {
  const f = createFighter({ maxHp: 100 });
  applyHit(f, { damage: 5, stun: 0.3 });
  assert.equal(startAttack(f, 'fists', 'light'), null);
  run(f, 0.31);
  assert.ok(startAttack(f, 'fists', 'light'));
});
