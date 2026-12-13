import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProgress, SAVE_KEY } from '../src/logic/progress.js';

function fakeStorage(init = {}, { throwOnSet = false, throwOnGet = false } = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem(k) { if (throwOnGet) throw new Error('nope'); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (throwOnSet) throw new Error('QuotaExceeded'); m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    _m: m,
  };
}
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };

test('νέα κατάσταση χωρίς αποθήκευση', () => {
  const p = createProgress(fakeStorage());
  assert.equal(p.status, 'fresh');
  assert.equal(p.hasSave(), false);
  assert.deepEqual(p.data.weapons, ['fists']);
  assert.equal(p.burnedCount(), 0);
});

test('ο ναός καίγεται μία φορά, άγνωστο id → false', () => {
  const p = createProgress(fakeStorage());
  assert.equal(p.burnTemple('forest'), true);
  assert.equal(p.burnTemple('forest'), false);
  assert.equal(p.burnTemple('nope'), false);
  assert.equal(p.burnedCount(), 1);
});

test('3 ναοί → ξεκλείδωμα Αντιπάλου', () => {
  const p = createProgress(fakeStorage());
  p.burnTemple('forest'); p.burnTemple('lake');
  assert.equal(p.rivalUnlocked(), false);
  p.burnTemple('fjord');
  assert.equal(p.rivalUnlocked(), true);
});

test('save/load round-trip', () => {
  const s = fakeStorage();
  const p = createProgress(s);
  p.burnTemple('lake'); p.addWeapon('torch'); p.addWeapon('sword'); p.setMuted(true); p.defeatRival();
  assert.equal(p.save(), true);
  const q = createProgress(s);
  assert.equal(q.status, 'loaded');
  assert.equal(q.hasSave(), true);
  assert.equal(q.data.temples.lake, true);
  assert.deepEqual(q.data.weapons, ['fists', 'sword', 'torch']);
  assert.equal(q.data.muted, true);
  assert.equal(q.data.rivalDefeated, true);
});

for (const [label, raw] of [['χαλασμένο JSON', '{garbage'], ['null', 'null'], ['λάθος v', '{"v":99}'],
  ['λάθος τύποι', '{"v":1,"temples":{"forest":"yes"},"weapons":"sword"}'], ['πίνακας', '[]']]) {
  test(`${label} → corrupted, προεπιλογές, χωρίς exception`, () => {
    const p = quiet(() => createProgress(fakeStorage({ [SAVE_KEY]: raw })));
    assert.equal(p.status, 'corrupted');
    assert.equal(p.burnedCount(), 0);
    assert.deepEqual(p.data.weapons, ['fists']);
    assert.equal(p.hasSave(), false);
  });
}

test('άγνωστα όπλα φιλτράρονται, τα fists υπάρχουν πάντα', () => {
  const raw = JSON.stringify({ v: 1, temples: { forest: true, lake: false, fjord: false }, weapons: ['torch', 'laser'], rivalDefeated: false, muted: false });
  const p = createProgress(fakeStorage({ [SAVE_KEY]: raw }));
  assert.equal(p.status, 'loaded');
  assert.deepEqual(p.data.weapons, ['fists', 'torch']);
});

test('storage που πετάει → δουλεύει στη μνήμη', () => {
  const p = quiet(() => createProgress(fakeStorage({}, { throwOnSet: true, throwOnGet: true })));
  assert.equal(p.burnTemple('fjord'), true);
  assert.equal(quiet(() => p.save()), false);
  assert.equal(p.burnedCount(), 1);
  const q = createProgress(undefined);
  assert.equal(q.save(), false);
  q.wipe();
  assert.equal(q.status, 'fresh');
});

test('wipe → νέο παιχνίδι', () => {
  const s = fakeStorage();
  const p = createProgress(s);
  p.burnTemple('forest'); p.save();
  p.wipe();
  assert.equal(p.hasSave(), false);
  assert.equal(p.burnedCount(), 0);
  assert.equal(createProgress(s).status, 'fresh');
});

test('η σίγαση επιβιώνει του wipe', () => {
  const s = fakeStorage();
  const p = createProgress(s);
  p.setMuted(true); p.wipe();
  assert.equal(p.data.muted, true);
});
