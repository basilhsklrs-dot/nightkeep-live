import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as db from '../worker/src/db.mjs';

async function setup() {
  const D = makeD1();
  await db.importProducts(D, [
    { code: '151521', name: 'ROOKIE 16”', retailCents: 18400 },
    { code: '151410', name: 'SNAKE 26" 21sp.', retailCents: 22400 },
  ], 't');
  const { id } = await db.upsertShop(D, { name: 'Shop A', site_url: 'https://a.gr', listing_url: 'https://a.gr/o', status: 'approved' }, 't');
  await db.upsertShop(D, { name: 'Shop B', site_url: 'https://b.gr', status: 'pending' }, 't');
  return { D, shopId: id };
}
const item = (url, code, cents) => ({ url, title: url, priceCents: cents, productCode: code, matchStatus: 'auto' });

test('αίτημα ελέγχου: ουρά, χωρίς διπλά, ανάληψη από τον scanner', async () => {
  const { D, shopId } = await setup();
  const a = await db.requestScan(D, { kind: 'shop', target: shopId }, '2026-12-09T10:00:00Z');
  assert.equal((await db.requestScan(D, { kind: 'shop', target: String(shopId) }, '2026-12-09T10:00:01Z')).existed, true);
  await db.requestScan(D, { kind: 'model', target: '151521' }, '2026-12-09T10:00:02Z');
  assert.equal(await db.pendingRequests(D), 2);
  const c = await db.claimRequest(D, '2026-12-09', '2026-12-09T10:05:00Z');
  assert.deepEqual([c.runId, c.kind, c.target, c.label], [a.id, 'shop', String(shopId), 'Shop A']);
  assert.equal(await db.pendingRequests(D), 1);
  await assert.rejects(db.requestScan(D, { kind: 'shop', target: 999 }, 'n'));
  await assert.rejects(db.requestScan(D, { kind: 'model', target: '000000' }, 'n'));
  await assert.rejects(db.requestScan(D, { kind: 'x' }, 'n'));
});

test('πρόοδος ανά κατάστημα και ολοκλήρωση', async () => {
  const { D, shopId } = await setup();
  await db.requestScan(D, { kind: 'all' }, '2026-12-09T10:00:00Z');
  const c = await db.claimRequest(D, 'd1', '2026-12-09T10:01:00Z');
  await db.ingestResults(D, { day: 'd1', runId: c.runId, label: 'Shop A', shopId, items: [item('u1', '151521', 18000), item('u2', '151410', 23000)] });
  let [run] = await db.listRuns(D);
  assert.equal(run.status, 'running');
  assert.deepEqual([run.progress[0].name, run.progress[0].items, run.progress[0].below], ['Shop A', 2, 1]);
  await db.finishRun(D, { runId: c.runId, day: 'd1', now: 'n', scanned: [{ shopId }] });
  [run] = await db.listRuns(D);
  assert.equal(run.status, 'done');
  assert.equal(run.summary.new, 1);
  const s = await db.summary(D, 'd1');
  assert.deepEqual([s.deviations, s.newToday, s.shops, s.products], [1, 1, 1, 2]);
});

test('έλεγχος μοντέλου: δεν «εξαφανίζει» άλλα μοντέλα του καταστήματος', async () => {
  const { D, shopId } = await setup();
  await db.ingestResults(D, { day: 'd1', shopId, items: [item('u1', '151521', 18000), item('u2', '151410', 20000)] });
  await db.finishRun(D, { runId: await db.startRun(D, 'd1', 'n'), day: 'd1', now: 'n', scanned: [{ shopId }] });
  await db.ingestResults(D, { day: 'd2', shopId, items: [item('u1', '151521', 18100)] });
  const s = await db.finishRun(D, { runId: await db.startRun(D, 'd2', 'n'), day: 'd2', now: 'n', scanned: [{ shopId }], productCode: '151521' });
  assert.equal(s.fixed.length, 0);
  assert.equal((await db.listDeviations(D)).length, 2);
});

test('κολλημένος έλεγχος → αποτυχία, λεπτομέρειες καταστήματος/μοντέλου', async () => {
  const { D, shopId } = await setup();
  const id = await db.startRun(D, 'd1', '2026-12-09T00:00:00Z');
  await db.claimRequest(D, 'd1', '2026-12-09T07:00:00Z');
  assert.equal((await db.listRuns(D)).find(r => r.id === id).status, 'failed');
  await db.ingestResults(D, { day: 'd1', shopId, items: [item('u1', '151521', 18000)] });
  assert.equal((await db.shopDetail(D, shopId)).listings.length, 1);
  const pd = await db.productDetail(D, '151521');
  assert.equal(pd.listings[0].shop_name, 'Shop A');
  assert.deepEqual(pd.history.map(h => ({ ...h })), [{ day: 'd1', min_price: 18000 }]);
});
