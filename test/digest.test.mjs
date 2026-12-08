import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDigest } from '../scanner/digest.mjs';
import { searchQueries } from '../scanner/marketplaces.mjs';

const dev = { shop_name: 'A <b>', product_name: 'ROOKIE 16”', title: 't', url: 'https://a.gr/p', price_cents: 18399, retail_cents: 18400, diff_cents: 1, diff_pct: 0 };
test('email με αποκλίσεις', () => {
  const d = buildDigest({ day: '2026-12-09', newDeviations: [dev], ongoing: [], fixed: [], notScanned: [{ name: 'Skroutz', status: 'blocked' }], pendingCount: 2, shopsScanned: 6, dashboardUrl: 'https://x' });
  assert.equal(d.subject, 'Orient τιμές 2026-12-09: 1 αποκλίσεις (1 νέες)');
  assert.match(d.html, /−0,01 €/);
  assert.match(d.html, /A &lt;b&gt;/);
  assert.match(d.html, /Skroutz: μπλοκαρίστηκε/);
  assert.match(d.text, /183,99 €/);
});
test('email χωρίς αποκλίσεις', () => {
  const d = buildDigest({ day: 'd', newDeviations: [], ongoing: [], fixed: [], notScanned: [], pendingCount: 0, shopsScanned: 3, dashboardUrl: 'x' });
  assert.match(d.subject, /καμία απόκλιση/);
});
test('αναζητήσεις ανά μοντέλο', () => {
  const q = searchQueries([{ name: 'ROOKIE 12”' }, { name: 'ROOKIE 16”' }, { name: 'SNAKE PRO 26" 21sp.' }, { name: 'EASY 20" folding alu 6sp.' }]);
  assert.deepEqual(q, ['orient easy', 'orient rookie', 'orient snake pro']);
});
