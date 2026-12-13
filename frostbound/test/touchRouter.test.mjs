import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTouchRouter } from '../src/logic/touchRouter.js';

const W = 863, H = 360;
const buttons = [{ id: 'attack', x: W - 40, y: H - 40, r: 38 }, { id: 'jump', x: W - 40, y: H - 135, r: 29 }];

function setup() {
  const log = [];
  const r = createTouchRouter({
    width: W, height: H, buttons: () => buttons,
    onAxis: (x, y) => log.push(['axis', +x.toFixed(3), +y.toFixed(3)]),
    onLook: (dx, dy) => log.push(['look', dx, dy]),
    onButton: (id, down) => log.push(['btn', id, down]),
  });
  return { r, log };
}

test('joystick αριστερά και κάμερα δεξιά ταυτόχρονα, ανεξάρτητα', () => {
  const { r, log } = setup();
  r.down(1, 100, 250);             // joystick
  r.down(2, 600, 150);             // κάμερα
  r.move(1, 100, 195);             // πάνω 55px = πλήρες
  r.move(2, 650, 150);             // σύρσιμο 50px δεξιά
  assert.deepEqual(log.filter((e) => e[0] === 'axis').at(-1), ['axis', 0, 1]);
  assert.deepEqual(log.filter((e) => e[0] === 'look').at(-1), ['look', 50, 0]);
  r.up(2, 650, 150);
  r.move(1, 155, 250);
  assert.deepEqual(log.filter((e) => e[0] === 'axis').at(-1), ['axis', 1, 0]);
  assert.equal(log.filter((e) => e[0] === 'look').length, 1);
  assert.equal(r.owner(1), 'stick');
  assert.equal(r.owner(2), null);
});

test('το joystick δεν αλλάζει από κίνηση του δαχτύλου της κάμερας στα αριστερά', () => {
  const { r, log } = setup();
  r.down(2, 600, 150);
  r.move(2, 100, 150);   // το δάχτυλο της κάμερας μπαίνει στο αριστερό μισό: μένει κάμερα
  assert.equal(log.filter((e) => e[0] === 'axis').length, 0);
  assert.equal(r.owner(2), 'look');
});

test('κουμπί: πάτημα και σήκωμα, ακόμα κι αν το δάχτυλο φύγει', () => {
  const { r, log } = setup();
  r.down(3, W - 40, H - 40);
  r.move(3, W - 200, H - 200);
  r.up(3);
  assert.deepEqual(log, [['btn', 'attack', true], ['btn', 'attack', false]]);
});

test('pointercancel απελευθερώνει joystick και κουμπί', () => {
  const { r, log } = setup();
  r.down(1, 100, 250); r.move(1, 140, 250);
  r.down(3, W - 40, H - 135);
  r.cancel(1); r.cancel(3);
  assert.deepEqual(log.at(-2), ['axis', 0, 0]);
  assert.deepEqual(log.at(-1), ['btn', 'jump', false]);
  assert.equal(r.owner(1), null);
  r.releaseAll();
});

test('κορεσμός στο 1 και θέση λαβής', () => {
  const { r, log } = setup();
  r.down(1, 100, 250); r.move(1, 300, 250);
  assert.deepEqual(log.at(-1), ['axis', 1, 0]);
  assert.deepEqual(r.stickBase(), { x: 100, y: 250, kx: 155, ky: 250 });
});

test('releaseAll (π.χ. παρασκήνιο) αφήνει όλα', () => {
  const { r, log } = setup();
  r.down(1, 100, 250); r.move(1, 100, 200); r.down(3, W - 40, H - 40);
  r.releaseAll();
  assert.ok(log.some((e) => e[0] === 'btn' && e[2] === false));
  assert.deepEqual(log.filter((e) => e[0] === 'axis').at(-1), ['axis', 0, 0]);
});
