// Εξαγωγή προϊόντων (τίτλος, link, τιμή) από HTML σελίδας λίστας ή προϊόντος.
import * as cheerio from 'cheerio';
import { parsePriceToCents } from '../shared/price.mjs';

const OLD_PRICE = 'del, s, strike, .screen-reader-text, .sr-only, .visually-hidden, .price-old, .old-price, .regular-price, .ty-list-price, .ty-strike, .price-before, .list-price, .was, .initial-price, .regular_price';
const OUT_OF_STOCK = /εξαντλ|μη διαθεσιμ|μη διαθέσιμ|out of stock|outofstock|sold out|κατόπιν παραγγελίας/i;

// Σειρά: πιο συγκεκριμένα πρώτα.
export const ADAPTERS = [
  { name: 'eshopgr', card: '.web-product-container', title: '.web-title-link h2, .web-title-link', link: 'a.web-title-link', price: '.web-product-price', firstText: true },
  { name: 'woocommerce', card: 'li.product, div.product.type-product, .products .product', title: '.woocommerce-loop-product__title, .product-title, h2, h3', link: 'a.woocommerce-LoopProduct-link, a', price: '.price' },
  { name: 'prestashop', card: 'article.product-miniature, .js-product-miniature', title: '.product-title a, .product-title', link: '.product-title a, a.product-thumbnail', price: '.price, .product-price, [itemprop=price]' },
  { name: 'cscart', card: '.ty-grid-list__item, .ty-product-list, .ut2-gl__item', title: '.product-title, .ty-grid-list__item-name a', link: 'a.product-title, .ty-grid-list__item-name a, a', price: '.ty-price-num, .ty-price' },
  { name: 'opencart', card: '.product-thumb, .product-layout .product-thumb, .product-grid-item', title: '.name a, .caption h4 a, h4 a, .caption a', link: '.name a, .caption h4 a, h4 a, .image a, a', price: '.price-new, .price-special, .price' },
  { name: 'magento', card: 'li.product-item, .product-item-info', title: '.product-item-link, .product-item-name a', link: 'a.product-item-link, a', price: '[data-price-type=finalPrice] .price, .special-price .price, .price' },
  { name: 'shopify', card: '.product-card, .grid-product, .card-wrapper', title: '.product-card__title, .grid-product__title, .card__heading', link: 'a', price: '.price-item--sale, .price__sale .price-item, .price-item, .product-price, .money' },
  { name: 'nopcommerce', card: '.product-item[data-productid], .item-box .product-item', title: '.product-title a, h2.product-title', link: '.product-title a, .picture a', price: '.actual-price, .prices .price' },
  { name: 'prestashop16', card: '.ajax_block_product, .product_list .product-container', title: 'a.product-name', link: 'a.product-name, a.product_img_link', price: '.content_price .product-price, .content_price .price, .price.product-price' },
  { name: 'virtuemart', card: '.browse-view .product, .product.vertical-separator', title: '.catProductTitle a, h2 a, h3 a', link: '.catProductTitle a, h2 a, h3 a, a', price: '.PricesalesPrice .PricesalesPrice, .PricesalesPrice, .product-price' },
  { name: 'bootstrap-card', card: '.card.product', title: '.titlecard a, a.font-weight-bold', link: '.titlecard a, a.font-weight-bold', price: '.pricecard' },
  { name: 'flosun', card: '.single-product', title: '.product-title a', link: '.product-title a', price: '.price-box .regular-price', firstText: true },
  { name: 'microdata', card: '[itemtype*="schema.org/Product"]', title: '[itemprop=name]', link: 'a[itemprop=url], a', price: '[itemprop=price]' },
];

function absUrl(href, base) {
  try { return new URL(href, base).toString(); } catch { return null; }
}

// Σταθερό link προϊόντος: χωρίς αριθμό σελίδας λίστας, tracking και #.
const VOLATILE_PARAMS = /^(page|p|pg|limit|sort|order|utm_.*|gclid|fbclid|srsltid|sid)$/i;
export function canonicalUrl(href, base) {
  const abs = absUrl(href, base);
  if (!abs) return null;
  const u = new URL(abs);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (VOLATILE_PARAMS.test(k)) u.searchParams.delete(k);
  return u.toString();
}

function priceOf($, $el, firstText) {
  if (!$el || !$el.length) return null;
  if (firstText) {
    const t = $el.first().contents().filter((_, n) => n.type === 'text').map((_, n) => $(n).text()).get().join(' ');
    return parsePriceToCents(t);
  }
  for (const el of $el.toArray()) {
    const $c = $(el).clone();
    $c.find(OLD_PRICE).remove();
    if ($c.is(OLD_PRICE)) continue;
    const content = $c.attr('content') || $c.attr('data-price-amount') || $c.attr('data-price');
    const cents = parsePriceToCents(content ?? $c.text());
    if (cents) return cents;
  }
  return null;
}

function fromJsonLd($, baseUrl) {
  const out = [];
  const visit = (node, fallbackUrl) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(n => visit(n, fallbackUrl)); return; }
    if (node['@graph']) visit(node['@graph'], fallbackUrl);
    const type = [].concat(node['@type'] || []).join(',');
    if (/ItemList/.test(type) && node.itemListElement) {
      for (const li of [].concat(node.itemListElement)) visit(li.item || li, li.url || fallbackUrl);
    }
    if (/Product/.test(type) && node.name) {
      const offers = [].concat(node.offers || []);
      let cents = null, inStock = null, url = node.url || fallbackUrl;
      for (const o of offers) {
        for (const p of [o.price, o.lowPrice, o.priceSpecification?.price]) {
          const c = parsePriceToCents(p);
          if (c && (cents == null || c < cents)) cents = c;
        }
        if (o.availability) inStock = !/OutOfStock|SoldOut|Discontinued/i.test(o.availability);
        if (o.url && !node.url) url = o.url;
        if (o.offers) visit(o.offers, url);
      }
      if (cents) out.push({ title: String(node.name).trim(), url: canonicalUrl(url || baseUrl, baseUrl), priceCents: cents, inStock });
    }
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).contents().text()), baseUrl); } catch { /* χαλασμένο JSON-LD */ }
  });
  return out;
}

// Δοκιμάζει τους selectors με σειρά προτεραιότητας (όχι με σειρά εμφάνισης στη σελίδα).
function pick($card, selectors) {
  for (const sel of selectors.split(',')) {
    const $f = $card.find(sel.trim());
    if ($f.length) return $f;
  }
  return $card.find('__none__');
}

const SIDE_BLOCKS = '.swiper-slide, .side-product, [class*="side_products"], .related, .upsells, .cross-sells, .crosssell, .recently-viewed, .mini-cart, #cart';

function fromCards($, baseUrl, a) {
  const out = [];
  $(a.card).each((_, el) => {
    const $card = $(el);
    if ($card.parents(a.card).length || $card.closest(SIDE_BLOCKS).length) return;
    const $t = pick($card, a.title).first();
    const title = ($t.attr('title') || $t.text() || '').replace(/\s+/g, ' ').trim();
    const href = pick($card, a.link).first().attr('href') || $t.closest('a').attr('href') || $t.find('a').attr('href');
    const priceCents = priceOf($, pick($card, a.price), a.firstText);
    if (!title || !href || !priceCents) return;
    const text = $card.text();
    out.push({ title, url: canonicalUrl(href, baseUrl), priceCents, inStock: OUT_OF_STOCK.test(text) || /outofstock/.test($card.attr('class') || '') ? false : true });
  });
  return out;
}

export function extractListings(html, baseUrl, shopConfig = null) {
  const $ = cheerio.load(html);
  let found = [];
  if (shopConfig?.selectors) found = fromCards($, baseUrl, { name: 'custom', ...shopConfig.selectors });
  if (!found.length) {
    // Κρατάμε τον προσαρμογέα που βρίσκει τα περισσότερα προϊόντα
    for (const a of ADAPTERS) {
      const r = fromCards($, baseUrl, a);
      if (r.length > found.length) found = r;
    }
  }
  if (!found.length) found = fromJsonLd($, baseUrl);
  const seen = new Map();
  for (const f of found) if (f.url && !seen.has(f.url)) seen.set(f.url, f);
  return [...seen.values()];
}

export function nextPageUrl(html, currentUrl) {
  const $ = cheerio.load(html);
  const cand = $('link[rel=next], a[rel=next], .pagination .next a, a.next, li.next a, a.page-numbers.next, .ty-pagination__next, a[aria-label*="Next"], a[aria-label*="Επόμενη"], a[title*="Επόμενη"]').first();
  let href = cand.attr('href');
  if (!href) {
    $('.pagination a, .pages a, nav a').each((_, el) => {
      const t = $(el).text().trim();
      if (!href && /^(>|›|»|επόμενη|next)$/i.test(t)) href = $(el).attr('href');
    });
  }
  const url = href ? absUrl(href, currentUrl) : null;
  return url && url !== currentUrl ? url : null;
}

// Σελίδα ενός προϊόντος: JSON-LD → meta τιμής (og/product) → microdata → εμφανής τιμή.
export function extractProductPage(html, url) {
  const $ = cheerio.load(html);
  const canon = canonicalUrl($('link[rel=canonical]').attr('href') || url, url) || canonicalUrl(url, url);
  const ld = fromJsonLd($, url);
  if (ld.length) return { ...ld[0], url: canon };
  const title = ($('meta[property="og:title"]').attr('content') || $('h1').first().text() || $('title').text() || '').replace(/\s+/g, ' ').trim();
  const metaPrice = $('meta[property="product:price:amount"], meta[property="og:price:amount"], meta[itemprop=price]').attr('content');
  let priceCents = parsePriceToCents(metaPrice);
  if (!priceCents) {
    const $p = $('[itemprop=price]').first();
    priceCents = parsePriceToCents($p.attr('content') || $p.text());
  }
  if (!priceCents) {
    const $main = $('.product-info-main, .summary, #product, .product-info, .product-details, .product_info, main').first();
    priceCents = priceOf($, ($main.length ? $main : $('body')).find('.price-new, .price-special, .special-price .price, ins .amount, .price, .product-price, .current-price, .actual-price'), false);
  }
  if (!title || !priceCents) return null;
  const text = $('body').text();
  const avail = $('meta[property="product:availability"], link[itemprop=availability], meta[itemprop=availability]').attr('content') || $('link[itemprop=availability]').attr('href') || '';
  const inStock = /OutOfStock|out of stock|SoldOut/i.test(avail) ? false : (/InStock|in stock/i.test(avail) ? true : !OUT_OF_STOCK.test($('.stock, .availability, .product-stock').text()));
  return { title, url: canon, priceCents, inStock };
}
