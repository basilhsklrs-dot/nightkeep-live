import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, PROMPT } from '../src/logic/game.js';
import { createProgress } from '../src/logic/progress.js';
import { createGuard, updateActive } from '../src/logic/guards.js';
import { placeHero } from '../src/logic/hero.js';
import { heightAt } from '../src/world/terrain.js';

function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
function newGame() {
  const g = createGame({ progress: createProgress(mem()) });
  return g;
}
const run = (g, secs) => { for (let t = 0; t < secs - 1e-9; t += 1 / 60) g.update(1 / 60); };
const tp = (g, x, z, rot = Math.PI) => { placeHero(g.hero, x, z, rot); g.input.camYaw = rot; };
const tap = (g, n) => g.press(n);
const spawn = (g, x, z, type = 'acolyte', state = 'idle') => { const gd = createGuard({ type, x, z, state }); g.guards.push(gd); updateActive(g); return gd; };
const killAll = (g) => { for (const gd of g.guards) if (gd.active && !gd.f.dead) { gd.f.hp = 0; gd.f.dead = true; gd.state = 'dead'; } };

test('ξεκινά στο χωριό με γροθιές', () => {
  const g = newGame(); const s = g.state();
  assert.equal(s.player.hp, 100); assert.equal(s.weapon, 'fists'); assert.equal(s.alarm.level, 0);
  assert.ok(Math.hypot(s.player.pos[0], s.player.pos[2] - 150) < 1.5);
});

test('περπάτημα βόρεια και σπριντ', () => {
  const g = newGame();
  g.input.ax = 0; g.input.ay = 1; run(g, 2); g.input.ay = 0; run(g, 0.3);
  assert.ok(g.state().player.pos[2] < 145);
  g.setSprint(true); g.input.ay = 1; run(g, 1);
  assert.ok(g.state().player.speed > 6.5 && g.state().player.sprint);
  g.input.ay = 0; run(g, 0.1);
  assert.equal(g.hero.sprint, false);
});

test('άλμα: στον αέρα και πίσω στο έδαφος', () => {
  const g = newGame();
  tap(g, 'jump'); run(g, 0.15);
  assert.equal(g.state().player.onGround, false);
  run(g, 1.2);
  assert.equal(g.state().player.onGround, true);
});

test('μάζεμα πυρσού και σπαθιού, εναλλαγή όπλων', () => {
  const g = newGame();
  tp(g, -6, 137); run(g, 0.8);
  assert.equal(g.state().weapon, 'torch'); assert.ok(g.state().events.includes('pickup:torch'));
  tp(g, -45, 61); run(g, 0.8);
  assert.equal(g.state().weapon, 'sword'); assert.equal(g.state().weapons.length, 3);
  tap(g, 'weapon'); run(g, 0.2); assert.equal(g.state().weapon, 'torch');
  tap(g, 'weapon'); run(g, 0.2); assert.equal(g.state().weapon, 'fists');
});

test('γροθιά 50→42, συναγερμός 1, σπαθί 42→24, πυρσός → φωτιά, heavy 80→40', () => {
  const g = newGame();
  tp(g, 60, 60); killAll(g); g.flags.freeze = true;
  const g1 = spawn(g, 60, 58.8);
  run(g, 0.3); tap(g, 'attack'); run(g, 0.7);
  assert.equal(g1.f.hp, 42); assert.equal(g.alarm.level, 1);
  g.progress.addWeapon('sword'); g.hero.weapon = 'sword'; run(g, 0.2);
  tap(g, 'attack'); run(g, 0.9);
  assert.equal(g1.f.hp, 24);
  g.progress.addWeapon('torch'); g.hero.weapon = 'torch'; run(g, 0.2);
  tap(g, 'attack'); run(g, 0.6);
  assert.ok(g1.f.burn > 0 && g1.f.hp <= 14 && g1.f.hp > 10, `hp ${g1.f.hp}`);
  run(g, 2.5); assert.ok(g1.f.hp < 10);
  const g2 = spawn(g, g.hero.x, g.hero.z - 1.6, 'warden');
  g.hero.weapon = 'sword'; run(g, 0.3);
  tap(g, 'heavy'); run(g, 1.5);
  assert.equal(g2.f.hp, 40);
  tap(g, 'roll'); run(g, 0.15);
  assert.ok(g.state().player.rolling && g.state().player.iframes);
  run(g, 0.8); assert.equal(g.state().player.rolling, false);
  killAll(g); g.flags.freeze = false;
  spawn(g, 60, 58.5, 'acolyte', 'chase');
  run(g, 3.5);
  assert.ok(g.state().player.hp < 100 && g.state().player.inCombat);
});

test('κάψιμο ναού, διακοπή, χρειάζεσαι πυρσό', () => {
  const g = newGame();
  g.progress.addWeapon('torch'); g.hero.weapon = 'torch';
  tp(g, 130, 45); killAll(g); g.flags.freeze = true; run(g, 0.5);
  assert.equal(g.state().prompt, PROMPT.burn);
  g.setHeld('interact', true); tap(g, 'interact'); run(g, 1.5);
  const p = g.state().temples.forest.progress;
  assert.ok(p > 0.2 && p < 0.8, String(p));
  run(g, 2.5); g.setHeld('interact', false);
  assert.ok(g.state().temples.forest.burned); assert.equal(g.alarm.level, 1);
  g.progress.addWeapon('sword'); g.hero.weapon = 'sword';
  tp(g, 0, -34); run(g, 0.4);
  assert.equal(g.state().prompt, PROMPT.needTorch);
  g.hero.weapon = 'torch'; killAll(g);
  g.setHeld('interact', true); tap(g, 'interact'); run(g, 1.2); g.setHeld('interact', false); run(g, 0.2);
  assert.equal(g.state().temples.lake.progress, 0); assert.equal(g.state().temples.lake.burned, false);
});

test('βαν: είσοδος, οδήγηση, στροφή, φρένο, έξοδος', () => {
  const g = newGame();
  tp(g, 12, 150); run(g, 0.4);
  assert.equal(g.state().prompt, PROMPT.enter);
  tap(g, 'interact'); run(g, 0.6);
  assert.ok(g.state().inVehicle); assert.equal(g.state().player.action, 'drive');
  g.input.ay = 1; run(g, 3);
  assert.ok(g.state().van.speed > 8);
  const r0 = g.van.rotY; g.input.ax = 0.6; run(g, 0.6); g.input.ax = 0;
  assert.ok(Math.abs(g.van.rotY - r0) > 0.15);
  g.input.ay = -1; run(g, 1.6); g.input.ay = 0; run(g, 1.5);
  assert.ok(Math.abs(g.van.speed) < 3 && g.van.z < 140, JSON.stringify(g.state().van));
  tap(g, 'interact'); run(g, 0.6);
  assert.equal(g.state().inVehicle, false);
  assert.ok(Math.hypot(g.hero.x - g.van.x, g.hero.z - g.van.z) < 4);
});

test('θάνατος στο βαν και respawn: ναός μένει καμένος, βαν στη στάθμευση', () => {
  const g = newGame();
  g.progress.addWeapon('torch'); g.completeTemple('forest');
  tp(g, 12, 150); tap(g, 'interact'); run(g, 0.5); g.input.ay = 1; run(g, 2); g.input.ay = 0;
  g.hero.f.hp = 0; g.heroDied(); run(g, 1.8);
  assert.equal(g.inVehicle, false); assert.equal(g.deaths, 1);
  g.respawn(); run(g, 0.1);
  const s = g.state();
  assert.ok(s.temples.forest.burned && s.player.hp === 100 && s.alarm.level === 0);
  assert.ok(Math.hypot(s.van.pos[0] - 14, s.van.pos[2] - 150) < 1 && Math.abs(s.van.speed) < 0.1);
});

test('η Σφραγίδα κρατά, μετά τους 3 ναούς ανοίγει και ξεκινά η μονομαχία', () => {
  const g = newGame();
  tp(g, 0, -138); g.input.ay = 1; run(g, 2.5); g.input.ay = 0;
  assert.ok(g.hero.z > -147); assert.equal(g.state().gateOpen, false);
  for (const t of ['forest', 'lake', 'fjord']) g.completeTemple(t);
  killAll(g); g.alarm.set(0); g.flags.god = true; g.flags.freeze = true;
  tp(g, 0, -140); run(g, 0.5);
  assert.equal(g.state().gateOpen, true);
  g.input.ay = 1; run(g, 2.5); g.input.ay = 0; run(g, 0.8);
  assert.equal(g.state().rival.active, true); assert.equal(g.state().rival.hp, 400);
  g.progress.addWeapon('sword'); g.hero.weapon = 'sword';
  g.rival.f.hp = 1; tp(g, g.rival.x, g.rival.z + 1.8); run(g, 0.3);
  tap(g, 'attack'); run(g, 1);
  assert.equal(g.state().rival.defeated, true);
});

test('συναγερμός πέφτει όταν κρύβεσαι, κυνηγοί και όριο 8', () => {
  const g = newGame();
  tp(g, -80, 100); killAll(g); g.alarm.set(1);
  run(g, 10); assert.ok(g.state().alarm.hidden && g.state().alarm.calm > 3);
  run(g, 20); assert.equal(g.alarm.level, 0);
  g.flags.freeze = true; g.alarm.set(3); run(g, 1.5);
  assert.equal(g.state().guards.filter((x) => x.hunter).length, 4);
  for (let i = 0; i < 10; i++) spawn(g, -90 + i, 120);
  run(g, 0.5);
  assert.ok(g.state().guardsActive <= 8, String(g.state().guardsActive));
});

test('terrain: ο ήρωας πατά στο έδαφος', () => {
  const g = newGame(); tp(g, 100, 0); run(g, 0.5);
  assert.ok(Math.abs(g.hero.y - heightAt(g.hero.x, g.hero.z)) < 0.05);
});

test('μήνυμα οδηγιών: κρύβεται νωρίτερα όταν ο ήρωας κινείται', () => {
  const still = newGame(); still.message('δοκιμή'); run(still, 2.6);
  assert.ok(still.msg, 'ακίνητος: μένει');
  const g = newGame(); g.message('δοκιμή');
  g.input.ay = 1; run(g, 2.6);
  assert.equal(g.msg, null, 'σε κίνηση: έχει κρυφτεί');
});
