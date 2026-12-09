// Αυτόματη εύρεση των Orient προϊόντων ενός eshop, όταν δεν έχουμε (ή δεν δουλεύει) η σελίδα λίστας.
// Σειρά: 1) links «Orient» στην αρχική (brand/κατηγορία)  2) η αναζήτηση του eshop
//        3) το sitemap του site (η δημόσια λίστα σελίδων για τις μηχανές αναζήτησης) → κάθε σελίδα προϊόντος.
// Μόνο κανονικές, αργές επισκέψεις. Αν ένα site μπλοκάρει, το αναφέρουμε· δεν το παρακάμπτουμε.
import * as cheerio from 'cheerio';
import { politeFetch, renderPage } from './fetch.mjs';
import { extractListings, extractProductPage } from './extract.mjs';

const WAIT = /Περιμένε μια στιγμή|Please wait while|Checking your browser/i;
export const SEARCH_PATHS = [
  '/?s=orient&post_type=product', '/index.php?route=product/search&search=orient', '/search?controller=search&s=orient',
  '/catalogsearch/result/?q=orient', '/search?q=orient', '/index.php?dispatch=products.search&q=orient',
  '/search?type=product&q=orient', '/el/search?q=orient', '/el/?s=orient&post_type=product',
];
const MAX_SITEMAPS = 40;
const MAX_PRODUCT_PAGES = 300;
const OTHER_LANG = /\/(en|en-gb|en-us|de|fr|it|ru|bg|ro)(\/|$)/i;
const isOrient = t => /(^|[^a-zα-ω])orient([^a-zα-ω]|$)/i.test(t || '');
const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };

async function get(url, delays, render) {
  let r = render ? await renderPage(url, delays) : await politeFetch(url, delays);
  if (!render && r.status === 200 && WAIT.test((r.html || '').slice(0, 4000))) { r = await renderPage(url, delays); render = true; }
  return { ...r, rendered: render || r.rendered };
}

export function orientLinks(html, base) {
  const $ = cheerio.load(html);
  const host = new URL(base).host;
  const urls = new Set();
  $('a[href]').each((_, a) => {
    const href = $(a).attr('href'); const text = $(a).text().trim();
    if (!isOrient(`${href} ${text}`) || /orient-bikes\.gr|facebook|instagram|youtube/i.test(href)) return;
    try {
      const u = new URL(href, base);
      if (u.host !== host) return;
      if (text.length < 25 || /manufacturer|brand|marka|product-brand|etaireies|\/orient[^/]*\/?$/i.test(safeDecode(u.pathname + u.search))) urls.add(u.href);
    } catch { /* άκυρο link */ }
  });
  return [...urls].slice(0, 5);
}

export function sitemapLocs(xml) {
  const locs = [...String(xml).matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/loc>/gi)].map(m => m[1].trim().replace(/&amp;/g, '&'));
  const isIndex = /<sitemapindex/i.test(xml);
  return { isIndex, locs };
}

async function fromSitemaps(origin, delays, log) {
  const queue = [];
  const robots = await politeFetch(`${origin}/robots.txt`, delays);
  if (robots.status === 200) for (const m of robots.html.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1]);
  queue.push(`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/wp-sitemap.xml`, `${origin}/product-sitemap.xml`, `${origin}/index.php?route=extension/feed/google_sitemap`);
  const seen = new Set(); const products = new Set(); let read = 0, blocked = false;
  while (queue.length && read < MAX_SITEMAPS) {
    const u = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    const r = await politeFetch(u, delays);
    if (r.blocked) { blocked = true; break; }
    if (r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.html || '')) continue;
    read++;
    const { isIndex, locs } = sitemapLocs(r.html);
    if (isIndex) {
      // Πρώτα τα sitemaps προϊόντων
      locs.sort((a, b) => (/product|proion|προϊ/i.test(b) ? 1 : 0) - (/product|proion|προϊ/i.test(a) ? 1 : 0));
      for (const l of locs) if (!/post-sitemap|page-sitemap|category|tag|author|image/i.test(l) || /product/i.test(l)) queue.push(l);
    } else {
      for (const l of locs) if (isOrient(safeDecode(l))) products.add(l);
    }
  }
  // Ίδιο προϊόν σε άλλη γλώσσα: κρατάμε μόνο τις ελληνικές/προεπιλεγμένες σελίδες
  let list = [...products];
  const local = list.filter(u => !OTHER_LANG.test(new URL(u).pathname));
  if (local.length) list = local;
  log(`    sitemap: ${read} αρχεία, ${list.length} σελίδες Orient`);
  return { urls: list.slice(0, MAX_PRODUCT_PAGES), blocked, truncated: list.length > MAX_PRODUCT_PAGES };
}

// Επιστρέφει { items, via, listingUrl, render, blocked, note }
export async function discoverShop(shop, { delays, log = console.log } = {}) {
  const site = shop.siteUrl || shop.site_url || shop.listingUrl || shop.listing_url;
  if (!site) return { items: [], note: 'δεν υπάρχει διεύθυνση site' };
  const home = await get(new URL('/', site).href, delays, false);
  if (home.blocked) return { items: [], blocked: true, note: 'το site μπλοκάρει τον αυτόματο έλεγχο' };
  if (home.status !== 200 || !home.html) return { items: [], error: true, note: `αρχική σελίδα: ${home.error || `HTTP ${home.status}`}` };
  const origin = new URL(home.url || site).origin;
  const render = !!home.rendered;

  // 1–2: σελίδα brand/κατηγορίας ή αναζήτηση
  let best = null;
  for (const u of [...orientLinks(home.html, origin), ...SEARCH_PATHS.map(p => origin + p)]) {
    const r = await get(u, delays, render);
    if (r.blocked) return { items: [], blocked: true, note: 'το site μπλοκάρει τον αυτόματο έλεγχο' };
    if (r.status !== 200 || !r.html) continue;
    const items = extractListings(r.html, r.url || u).filter(i => isOrient(i.title));
    if (items.length > (best?.items.length || 0)) best = { items, listingUrl: r.url || u, render: r.rendered };
    if (best && best.items.length >= 8) break;
  }
  if (best) { log(`    βρέθηκε σελίδα: ${best.listingUrl} (${best.items.length})`); return { ...best, via: 'listing' }; }

  // 3: sitemap → σελίδες προϊόντων
  const sm = await fromSitemaps(origin, delays, log);
  if (sm.blocked) return { items: [], blocked: true, note: 'το site μπλοκάρει τον αυτόματο έλεγχο' };
  const items = [];
  let failed = 0;
  for (const u of sm.urls) {
    const r = await get(u, delays, render);
    if (r.blocked) return { items, blocked: true, note: 'μπλοκαρίστηκε στις σελίδες προϊόντων' };
    if (r.status !== 200) { failed++; continue; }
    const p = extractProductPage(r.html, r.url || u);
    if (p && isOrient(p.title)) items.push(p);
  }
  const note = sm.urls.length ? `από το sitemap: ${items.length}/${sm.urls.length} σελίδες προϊόντων${sm.truncated ? ' (όριο)' : ''}` : 'δεν βρέθηκαν Orient στο site';
  return { items, via: 'sitemap', partial: failed > 0 || sm.truncated, note };
}
