// Έλεγχος ενός eshop: διαβάζει τη σελίδα Orient του καταστήματος και τις επόμενες σελίδες.
import { politeFetch, renderPage } from './fetch.mjs';
import { extractListings, nextPageUrl } from './extract.mjs';
import { matchListing } from '../shared/match.mjs';

const MAX_PAGES = 40;

export function classify(items, products, knownMatches = {}) {
  const cache = new Map();
  const out = [];
  for (const it of items) {
    const known = knownMatches[it.url];
    if (known) { // ο χρήστης έχει ήδη αποφασίσει για αυτό το link
      out.push({ ...it, productCode: known.code, matchStatus: known.status, matchScore: 1 });
      continue;
    }
    const m = matchListing(it.title, products, cache);
    if (m.status === 'none') continue;
    out.push({ ...it, productCode: m.code, matchStatus: m.status, matchScore: m.score, candidates: m.candidates });
  }
  return out;
}

export async function scanShop(shop, products, { knownMatches = {}, log = console.log, delays = {} } = {}) {
  const cfg = shop.config || {};
  const urls = [].concat(shop.listingUrl || shop.listing_url || []).concat(cfg.extraUrls || []);
  const all = new Map();
  let status = 'ok', pages = 0, note = '';
  for (const start of urls) {
    let url = start;
    const seen = new Set();
    while (url && !seen.has(url) && pages < MAX_PAGES) {
      seen.add(url);
      let r = cfg.render ? await renderPage(url, delays) : await politeFetch(url, delays);
      let items = r.html ? extractListings(r.html, r.url || url, cfg) : [];
      if (!cfg.render && (r.blocked || (!items.length && pages === 0))) {
        // Δοκιμή με πραγματικό browser (σελίδες με JavaScript ή προστασία)
        r = await renderPage(url, delays);
        items = r.html ? extractListings(r.html, r.url || url, cfg) : [];
      }
      pages++;
      if (r.blocked) { status = 'blocked'; note = `μπλοκαρίστηκε στο ${url}`; break; }
      if (r.error || r.status >= 400) { status = pages === 1 ? 'error' : status; note = r.error || `HTTP ${r.status}`; break; }
      const before = all.size;
      for (const it of items) all.set(it.url, it);
      log(`  ${shop.name}: σελίδα ${pages}, ${items.length} προϊόντα`);
      if (all.size === before) break; // ίδια προϊόντα ξανά → τέλος σελιδοποίησης
      url = nextPageUrl(r.html, r.url || url);
    }
    if (status === 'blocked') break;
  }
  if (status === 'ok' && all.size === 0) { status = 'empty'; note = 'δεν βρέθηκαν προϊόντα'; }
  return { status, note, pages, items: classify([...all.values()], products, knownMatches) };
}
