import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractListings, nextPageUrl } from '../scanner/extract.mjs';

const B = 'https://shop.example/brand/orient/';

test('WooCommerce με προσφορά: παίρνει την τρέχουσα τιμή', () => {
  const html = `<ul class="products"><li class="product instock"><a href="/shop/orient-bro-24/" class="woocommerce-LoopProduct-link"><h2 class="woocommerce-loop-product__title">Orient BRO 24″ 7sp.</h2>
  <span class="price"><del><span class="woocommerce-Price-amount amount"><bdi>250.00&euro;</bdi></span></del><span class="screen-reader-text">Original price was: 250.00&euro;.</span><ins><span class="woocommerce-Price-amount amount"><bdi>210.00&euro;</bdi></span></ins></span></a></li>
  <li class="product outofstock"><a href="/shop/x/" class="woocommerce-LoopProduct-link"><h2 class="woocommerce-loop-product__title">Orient Snake 26</h2><span class="price"><span class="woocommerce-Price-amount amount"><bdi>224,00&nbsp;&euro;</bdi></span> – <span class="woocommerce-Price-amount amount"><bdi>230,00&nbsp;&euro;</bdi></span></span></a></li></ul>`;
  assert.deepEqual(extractListings(html, B), [
    { title: 'Orient BRO 24″ 7sp.', url: 'https://shop.example/shop/orient-bro-24/', priceCents: 21000, inStock: true },
    { title: 'Orient Snake 26', url: 'https://shop.example/shop/x/', priceCents: 22400, inStock: false },
  ]);
});

test('e-shop.gr: αγνοεί την τιμή σε δόσεις', () => {
  const html = `<table class="web-product-container"><tr><td class="web-product-title"><a href="https://www.e-shop.gr/podilato-orient-vita-28-man-p-PL2.1" class="web-title-link"><h2>ΠΟΔΗΛΑΤΟ ORIENT VITA 28" MAN ΓΚΡΙ</h2></a></td>
  <td class="web-product-price"> 214.00&nbsp;&euro;<br><span style="font-size:12px;">Συνολικά&nbsp;30&nbsp;δόσεις&nbsp;231.20&nbsp;&euro;</span></td></tr></table>`;
  const [r] = extractListings(html, 'https://www.e-shop.gr/');
  assert.equal(r.priceCents, 21400);
  assert.equal(r.title, 'ΠΟΔΗΛΑΤΟ ORIENT VITA 28" MAN ΓΚΡΙ');
});

test('PrestaShop', () => {
  const html = `<article class="product-miniature js-product-miniature"><h3 class="h3 product-title"><a href="https://etoy.gr/terry-151368/">Ποδήλατο 20&quot; Terry (151368)</a></h3>
  <div class="product-price-and-shipping"><span class="regular-price">160,00 €</span><span class="price" itemprop="price" content="139.9">139,90 €</span></div></article>`;
  assert.equal(extractListings(html, 'https://etoy.gr/').at(0).priceCents, 13990);
});

test('OpenCart με ειδική τιμή', () => {
  const html = `<div class="product-layout"><div class="product-thumb"><div class="caption"><h4><a href="index.php?route=product/product&amp;product_id=5">Orient Rookie 16</a></h4>
  <p class="price"><span class="price-new">170,00€</span> <span class="price-old">184,00€</span></p></div></div></div>`;
  const [r] = extractListings(html, 'https://kostasbikes.gr/index.php?route=x');
  assert.equal(r.priceCents, 17000);
  assert.equal(r.url, 'https://kostasbikes.gr/index.php?route=product/product&product_id=5');
});

test('JSON-LD Product σε σελίδα προϊόντος', () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"Orient Hunter 26","url":"https://s.gr/h26","offers":{"@type":"Offer","price":"259.00","availability":"https://schema.org/InStock"}}]}</script>`;
  assert.deepEqual(extractListings(html, 'https://s.gr/h26'), [{ title: 'Orient Hunter 26', url: 'https://s.gr/h26', priceCents: 25900, inStock: true }]);
});

test('ρυθμίσεις καταστήματος υπερισχύουν', () => {
  const html = `<div class="box"><a class="t" href="/p1">Orient Molly 12</a><b class="pr">120 €</b></div>`;
  const cfg = { selectors: { card: '.box', title: '.t', link: '.t', price: '.pr' } };
  assert.equal(extractListings(html, 'https://x.gr/', cfg)[0].priceCents, 12000);
});

test('Journal3/OpenCart: τίτλος από .name και όχι από κατασκευαστή, αγνοεί πλαϊνά', () => {
  const card = (n, p) => `<div class="product-layout"><div class="product-thumb"><div class="stats"><a href="/m?id=37">Orient</a></div><div class="name"><a href="/p?id=${n}">ΠΟΔΗΛΑΤΟ ORIENT COMFORT 20'' GIRL</a></div><div class="price"><span class="price-normal">${p}€</span></div></div></div>`;
  const html = `<div class="main-products">${card(1, '185,00')}</div><div class="swiper-slide">${card(2, '99,00')}</div>`;
  const r = extractListings(html, 'https://k.gr/');
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "ΠΟΔΗΛΑΤΟ ORIENT COMFORT 20'' GIRL");
  assert.equal(r[0].priceCents, 18500);
});

test('σταθερό link χωρίς αριθμό σελίδας', () => {
  const html = `<div class="product-layout"><div class="product-thumb"><div class="name"><a href="/orient-easy.html?page=2&utm_source=x#top">Orient Easy</a></div><div class="price">244,00€</div></div></div>`;
  assert.equal(extractListings(html, 'https://g.gr/c?page=2')[0].url, 'https://g.gr/orient-easy.html');
});

test('επόμενη σελίδα', () => {
  assert.equal(nextPageUrl('<a class="next page-numbers" href="/page/2/">→</a>', B), 'https://shop.example/page/2/');
  assert.equal(nextPageUrl('<ul class="pagination"><li><a href="?page=3">&gt;</a></li></ul>', 'https://x.gr/c?page=2'), 'https://x.gr/c?page=3');
  assert.equal(nextPageUrl('<p>τέλος</p>', B), null);
});

test('αποτυχία σε επόμενη σελίδα → partial, όχι ok', async () => {
  const { scanShop } = await import('../scanner/eshops.mjs');
  const page1 = `<ul class="products"><li class="product"><a class="woocommerce-LoopProduct-link" href="/a"><h2 class="woocommerce-loop-product__title">Orient Rookie 16</h2><span class="price">170€</span></a></li></ul><a class="next page-numbers" href="/page/2/">→</a>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => String(url).includes('/page/2/')
    ? new Response('err', { status: 404 })
    : new Response(page1, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  try {
    const r = await scanShop({ name: 'T', listingUrl: 'https://t.gr/orient/' }, [{ code: '151521', name: 'ROOKIE 16”', retailCents: 18400 }], { log: () => {}, delays: { minDelayMs: 0, maxDelayMs: 1 }, retryWaitMs: 0 });
    assert.equal(r.status, 'partial');
    assert.equal(r.items.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('απότομη πτώση πλήθους προϊόντων → partial', async () => {
  const { scanShop } = await import('../scanner/eshops.mjs');
  const page = `<ul class="products"><li class="product"><a class="woocommerce-LoopProduct-link" href="/a"><h2 class="woocommerce-loop-product__title">Orient Rookie 16</h2><span class="price">170€</span></a></li></ul>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html' } });
  try {
    const r = await scanShop({ name: 'T', listingUrl: 'https://t.gr/o/', lastCount: 40 }, [{ code: '151521', name: 'ROOKIE 16”', retailCents: 18400 }], { log: () => {}, delays: { minDelayMs: 0, maxDelayMs: 1 }, retryWaitMs: 0 });
    assert.equal(r.status, 'partial');
    assert.match(r.note, /1 προϊόντα έναντι 40/);
  } finally { globalThis.fetch = realFetch; }
});

test('classify: αγνοεί μεταχειρισμένα', async () => {
  const { classify } = await import('../scanner/eshops.mjs');
  const products = [{ code: '151600', name: 'BOOST 29"', category: 'MTB', wheel: '29', retailCents: 35100 }];
  const out = classify([{ title: 'Μεταχειρισμένο ποδήλατο ORIENT Boost 29”', url: 'https://x/1', priceCents: 35000 }], products);
  assert.equal(out.length, 0);
});
