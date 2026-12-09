import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as db from '../worker/src/db.mjs';

async function setup() {
  const D = makeD1();
  await db.importProducts(D, [
    { code: '151521', name: 'ROOKIE 16”', category: 'KIDS', retailCents: 18400 },
    { code: '151410', name: 'SNAKE 26" 21sp.', category: 'MTB', retailCents: 22400 },
  ], 't');
  const { id } = await db.upsertShop(D, { name: 'Shop A', site_url: 'https://a.gr', listing_url: 'https://a.gr/orient', status: 'approved', email: 'info@a.gr' }, 't');
  return { D, shopId: id };
}
const item = (url, code, cents, status = 'auto') => ({ url, title: url, priceCents: cents, productCode: code, matchStatus: status, inStock: true });

test('απόκλιση ακόμα και 1 λεπτό, νέα → συνεχίζεται → διορθώθηκε', async () => {
  const { D, shopId } = await setup();
  let run = await db.startRun(D, '2026-12-01', 'n');
  await db.ingestResults(D, { day: '2026-12-01', shopId, items: [item('u1', '151521', 18399), item('u2', '151410', 22400)] });
  let s = await db.finishRun(D, { runId: run, day: '2026-12-01', now: 'n', scanned: [{ source: 'eshop', shopId }] });
  assert.equal(s.newDeviations.length, 1);
  assert.equal(s.newDeviations[0].diff_cents, 1);
  assert.equal(s.newDeviations[0].shop_email, 'info@a.gr');

  run = await db.startRun(D, '2026-12-02', 'n');
  await db.ingestResults(D, { day: '2026-12-02', shopId, items: [item('u1', '151521', 18000), item('u2', '151410', 22400)] });
  s = await db.finishRun(D, { runId: run, day: '2026-12-02', now: 'n', scanned: [{ source: 'eshop', shopId }] });
  assert.equal(s.newDeviations.length, 0);
  assert.equal(s.ongoing.length, 1);
  assert.equal(s.ongoing[0].below_since, '2026-12-01');

  run = await db.startRun(D, '2026-12-03', 'n');
  await db.ingestResults(D, { day: '2026-12-03', shopId, items: [item('u1', '151521', 18400)] });
  s = await db.finishRun(D, { runId: run, day: '2026-12-03', now: 'n', scanned: [{ source: 'eshop', shopId }] });
  assert.equal(s.ongoing.length + s.newDeviations.length, 0);
  assert.equal(s.fixed.length, 1);
  assert.deepEqual((await db.history(D, s.fixed[0].id)).map(h => h.price_cents), [18399, 18000, 18400]);
});

test('προϊόν που εξαφανίστηκε από ελεγμένο κατάστημα → διορθώθηκε, όχι αν το κατάστημα δεν ελέγχθηκε', async () => {
  const { D, shopId } = await setup();
  await db.ingestResults(D, { day: 'd1', shopId, items: [item('u1', '151521', 10000)] });
  await db.finishRun(D, { runId: await db.startRun(D, 'd1', 'n'), day: 'd1', now: 'n', scanned: [{ shopId }] });
  let s = await db.finishRun(D, { runId: await db.startRun(D, 'd2', 'n'), day: 'd2', now: 'n', scanned: [] });
  assert.equal(s.ongoing.length, 1, 'μπλοκαρισμένο κατάστημα: η απόκλιση παραμένει');
  assert.equal(s.notScanned[0].name, 'Shop A');
  s = await db.finishRun(D, { runId: await db.startRun(D, 'd3', 'n'), day: 'd3', now: 'n', scanned: [{ shopId }] });
  assert.equal(s.ongoing.length, 0);
  assert.equal(s.fixed.length, 1);
});

test('pending δεν μετράει ως απόκλιση· επιβεβαίωση από τον χρήστη διατηρείται', async () => {
  const { D, shopId } = await setup();
  await db.ingestResults(D, { day: 'd1', shopId, items: [item('u1', '151521', 10000, 'pending')] });
  let s = await db.finishRun(D, { runId: await db.startRun(D, 'd1', 'n'), day: 'd1', now: 'n', scanned: [{ shopId }] });
  assert.equal(s.newDeviations.length, 0);
  assert.equal(s.pendingCount, 1);
  const [p] = await db.listPending(D);
  await db.setMatch(D, p.id, '151521', 'd1');
  assert.equal((await db.listDeviations(D)).length, 1);
  // επόμενη σάρωση ξαναλέει pending: η απόφαση του χρήστη μένει
  await db.ingestResults(D, { day: 'd2', shopId, items: [item('u1', '151410', 10000, 'pending')] });
  const [d] = await db.listDeviations(D);
  assert.equal(d.product_code, '151521');
  assert.equal(d.match_status, 'confirmed');
  const cfg = await db.getScannerConfig(D);
  assert.deepEqual(cfg.knownMatches.u1, { code: '151521', status: 'confirmed' });
  assert.equal(cfg.shops.length, 1);
  assert.equal(cfg.shops[0].lastCount, 1);
  assert.equal(cfg.products.length, 2);
});

test('εισαγωγή τιμοκαταλόγου απενεργοποιεί όσα λείπουν και ελέγχει τις γραμμές', async () => {
  const { D } = await setup();
  await db.importProducts(D, [{ code: '151521', name: 'ROOKIE 16”', retailCents: 19000 }], 't2');
  const ps = await db.listProducts(D);
  assert.equal(ps.length, 1);
  assert.equal(ps[0].retail_cents, 19000);
  await assert.rejects(db.importProducts(D, [{ code: 'x', name: 'a', retailCents: 1 }], 't'));
  await assert.rejects(db.importProducts(D, [], 't'));
});

test('ρυθμίσεις: προεπιλεγμένο πρότυπο χωρίς απαιτήσεις τιμής', async () => {
  const { D } = await setup();
  const s = await db.getSettings(D);
  assert.match(s.templateBody, /\{link\}/);
  assert.doesNotMatch(s.templateBody, /χονδρ/i);
  await db.putSettings(D, { templateSubject: 'Θ', hacker: 'x' });
  assert.equal((await db.getSettings(D)).templateSubject, 'Θ');
});

test('Skroutz: το κατάστημα βγαίνει από eshop με ίδιο μοντέλο και ίδια ακριβώς τιμή', async () => {
  const { D, shopId } = await setup();
  await db.ingestResults(D, { day: 'd1', shopId, items: [item('a1', '151521', 17500)] });
  await db.ingestResults(D, { day: 'd1', source: 'skroutz', shopId: null, items: [{ ...item('s1', '151521', 17500), merchant: 'Skroutz' }, { ...item('s2', '151410', 20000), merchant: 'Skroutz' }] });
  const devs = await db.listDeviations(D, { source: 'skroutz' });
  const by = Object.fromEntries(devs.map(d => [d.url, d]));
  assert.equal(by.s1.shop_name, 'Shop A (μέσω Skroutz)');
  assert.equal(by.s1.shop_email, 'info@a.gr');
  assert.equal(by.s2.shop_name, 'Skroutz (άγνωστο κατάστημα)');
});
