import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sitemapLocs, orientLinks } from '../scanner/discover.mjs';
import { extractProductPage } from '../scanner/extract.mjs';

test('sitemap: index και urlset', () => {
  const idx = sitemapLocs('<sitemapindex><sitemap><loc>https://x.gr/product-sitemap.xml</loc></sitemap></sitemapindex>');
  assert.equal(idx.isIndex, true);
  assert.deepEqual(idx.locs, ['https://x.gr/product-sitemap.xml']);
  const set = sitemapLocs('<urlset><url><loc><![CDATA[https://x.gr/p/orient-rookie-16?a=1&amp;b=2]]></loc></url></urlset>');
  assert.deepEqual(set.locs, ['https://x.gr/p/orient-rookie-16?a=1&b=2']);
});

test('links Orient στην αρχική: μόνο ίδιου site, όχι orient-bikes.gr', () => {
  const html = '<a href="/brand/orient">Orient</a><a href="https://www.orient-bikes.gr/">Orient</a><a href="https://other.gr/orient">Orient</a>';
  assert.deepEqual(orientLinks(html, 'https://shop.gr'), ['https://shop.gr/brand/orient']);
});

test('σελίδα προϊόντος: meta τιμής και διαθεσιμότητα', () => {
  const html = `<html><head><link rel="canonical" href="https://shop.gr/orient-rookie-16">
    <meta property="og:title" content="ORIENT ROOKIE 16''"><meta property="product:price:amount" content="179.00">
    <meta property="product:availability" content="out of stock"></head><body><h1>x</h1></body></html>`;
  const p = extractProductPage(html, 'https://shop.gr/orient-rookie-16?utm_source=x');
  assert.deepEqual(p, { title: "ORIENT ROOKIE 16''", url: 'https://shop.gr/orient-rookie-16', priceCents: 17900, inStock: false });
});

test('σελίδα προϊόντος: εμφανής τιμή χωρίς την παλιά', () => {
  const html = '<h1>Orient Tiger 12</h1><div class="summary"><p class="price"><del>130,00 €</del> <ins><span class="amount">118,00 €</span></ins></p></div>';
  assert.equal(extractProductPage(html, 'https://s.gr/t').priceCents, 11800);
});

test('Orient ως λέξη, όχι μέσα σε άλλες (oriente, orientation)', async () => {
  const { orientLinks } = await import('../scanner/discover.mjs');
  assert.deepEqual(orientLinks('<a href="/tesori-d-oriente">Tesori d Oriente</a><a href="/brand/orient-bikes">Orient Bikes</a>', 'https://s.gr'), ['https://s.gr/brand/orient-bikes']);
});

test('classify: ανταλλακτικά, ηλεκτρικά και ύποπτα χαμηλές τιμές', async () => {
  const { classify } = await import('../scanner/eshops.mjs');
  const products = [
    { code: '151001', name: 'INTRO 1.0 16sp.', retailCents: 45100 },
    { code: '151002', name: 'TRICYCLE 24” e-bike 7sp (REAR BASKET)', retailCents: 293000 },
    { code: '151003', name: 'TIGER 18”', retailCents: 13200 },
  ];
  const out = classify([
    { title: 'AHEAD ΠΙΡΟΥΝΙ 28” ΑΛΟΥΜΙΝΙΟΥ ΓΙΑ ΠΟΔΗΛΑΤΑ ROAD ORIENT INTRO 1.0 GREY', url: 'a', priceCents: 5500 },
    { title: 'ORIENT Tricycle', url: 'b', priceCents: 62900 },
    { title: 'Παιδικό Ποδήλατο Orient Tiger 18″ Κόκκινο', url: 'c', priceCents: 4000 },
    { title: 'Orient Tiger 18″', url: 'd', priceCents: 12900 },
  ], products);
  const by = Object.fromEntries(out.map(o => [o.url, o.matchStatus]));
  assert.equal(by.a, undefined);
  assert.equal(by.b, 'pending');
  assert.equal(by.c, 'pending');
  assert.equal(by.d, 'auto');
});
