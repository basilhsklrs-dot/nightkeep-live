// Έλεγχος ενός eshop: διαβάζει τη σελίδα Orient του καταστήματος και τις επόμενες σελίδες.
import { politeFetch, renderPage } from './fetch.mjs';
import { discoverShop } from './discover.mjs';
import { extractListings, nextPageUrl } from './extract.mjs';
import { matchListing } from '../shared/match.mjs';
import { stripAccents } from '../shared/normalize.mjs';

const MAX_PAGES = 40;

// Μεταχειρισμένα / εκθεσιακά δεν συγκρίνονται με την προτεινόμενη λιανική καινούριου.
export const USED = /μεταχειρισμ|used\b|second.?hand|ανακατασκευασμ|refurb/i;

// Ανταλλακτικά/αξεσουάρ που αναφέρουν μοντέλο Orient στον τίτλο (π.χ. «πιρούνι για ποδήλατα Orient Intro»)
export const PARTS = /πιρουν|\bfork\b|ανταλλακτ|για ποδηλατ|σαμπρελ|ελαστικ|\bσελα\b|καλαθ|\bβαση\b|σχαρα|φτερ(α|ο)\b/i;
// Τιμή κάτω από το μισό της λιανικής: σχεδόν πάντα λάθος αντιστοίχιση ή μεταχειρισμένο → έλεγχος από τον χρήστη
const SUSPECT_RATIO = 0.5;

export function classify(items, products, knownMatches = {}) {
  const cache = new Map();
  const out = [];
  for (const it of items) {
    if (USED.test(it.title || '')) continue;
    if (PARTS.test(stripAccents((it.title || '').toLowerCase()))) continue;
    const known = knownMatches[it.url];
    if (known) { // ο χρήστης έχει ήδη αποφασίσει για αυτό το link
      out.push({ ...it, productCode: known.code, matchStatus: known.status, matchScore: 1 });
      continue;
    }
    const m = matchListing(it.title, products, cache);
    if (m.status === 'none') continue;
    const retail = products.find(p => p.code === m.code)?.retailCents;
    if (m.status === 'auto' && retail && it.priceCents && it.priceCents < retail * SUSPECT_RATIO) m.status = 'pending';
    out.push({ ...it, productCode: m.code, matchStatus: m.status, matchScore: m.score, candidates: m.candidates });
  }
  return out;
}

export const ESHOP_DELAYS = { minDelayMs: 5000, maxDelayMs: 8000 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function scanShop(shop, products, { knownMatches = {}, log = console.log, delays = ESHOP_DELAYS, retryWaitMs = 60000 } = {}) {
  const cfg = shop.config || {};
  const urls = [].concat(shop.listingUrl || shop.listing_url || []).concat(cfg.extraUrls || []);
  const all = new Map();
  let status = 'ok', pages = 0, note = '';
  for (const start of urls) {
    let url = start;
    const seen = new Set();
    while (url && !seen.has(url) && pages < MAX_PAGES) {
      seen.add(url);
      let r, items = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        r = cfg.render ? await renderPage(url, delays) : await politeFetch(url, delays);
        items = r.html ? extractListings(r.html, r.url || url, cfg) : [];
        if (!cfg.render && !r.blocked && !items.length && r.status === 200) {
          // Μερικά eshop επιστρέφουν προσωρινά άδεια σελίδα όταν έχουν φόρτο: περιμένουμε και ξαναδοκιμάζουμε
          await sleep(retryWaitMs);
          r = await politeFetch(url, delays);
          items = r.html ? extractListings(r.html, r.url || url, cfg) : [];
        }
        if (!cfg.render && (r.blocked || (!items.length && pages === 0))) {
          // Δοκιμή με πραγματικό browser (σελίδες με JavaScript)
          r = await renderPage(url, delays);
          items = r.html ? extractListings(r.html, r.url || url, cfg) : [];
        }
        if (!r.error && r.status < 500) break; // ξαναδοκιμάζουμε μία φορά μόνο σε σφάλμα δικτύου/server
      }
      pages++;
      if (r.blocked) { status = 'blocked'; note = `μπλοκαρίστηκε στη σελίδα ${pages}`; break; }
      if (r.error || r.status >= 400) {
        // Αποτυχία σε οποιαδήποτε σελίδα: ο έλεγχος δεν είναι πλήρης, άρα δεν θεωρούμε ότι κάτι «εξαφανίστηκε»
        status = pages === 1 ? 'error' : 'partial';
        note = `σελίδα ${pages}: ${r.error || `HTTP ${r.status}`}`;
        log(`  ${shop.name}: ${note}`);
        break;
      }
      const before = all.size;
      for (const it of items) all.set(it.url, it);
      log(`  ${shop.name}: σελίδα ${pages}, ${items.length} προϊόντα${r.rendered ? ' (browser)' : ''}`);
      if (all.size === before) break; // ίδια προϊόντα ξανά → τέλος σελιδοποίησης
      url = nextPageUrl(r.html, r.url || url);
    }
    if (pages >= MAX_PAGES && url) { status = 'partial'; note = `έφτασε το όριο των ${MAX_PAGES} σελίδων`; }
    if (status !== 'ok') break;
  }
  // Δεν υπάρχει / δεν δουλεύει η σελίδα λίστας → αυτόματη εύρεση (μενού, αναζήτηση, sitemap)
  let discovered = null;
  if (status !== 'blocked' && status !== 'partial' && ![...all.values()].some(i => /orient/i.test(i.title || ''))) {
    log(`  ${shop.name}: αυτόματη εύρεση Orient…`);
    discovered = await discoverShop(shop, { delays, log });
    if (discovered.blocked) { status = 'blocked'; note = discovered.note; }
    else if (discovered.items.length) {
      all.clear();
      for (const it of discovered.items) all.set(it.url, it);
      status = discovered.partial ? 'partial' : 'ok';
      note = discovered.via === 'listing' ? `νέα σελίδα λίστας: ${discovered.listingUrl}` : discovered.note;
    } else if (discovered.error) { status = 'error'; note = discovered.note; }
    else { status = 'empty'; note = discovered.note; }
  }
  if (status === 'ok' && all.size === 0) { status = 'empty'; note = 'δεν βρέθηκαν προϊόντα'; }
  const items = classify([...all.values()], products, knownMatches);
  // Απότομη πτώση σε σχέση με τον προηγούμενο έλεγχο → πιθανό πρόβλημα του site, όχι πραγματική αφαίρεση προϊόντων
  if (status === 'ok' && shop.lastCount >= 10 && items.length < shop.lastCount * 0.6) {
    status = 'partial';
    note = `βρέθηκαν ${items.length} προϊόντα έναντι ${shop.lastCount} την προηγούμενη φορά`;
  }
  return { status, note, pages, items, discovered: discovered && !discovered.blocked && discovered.items.length ? { via: discovered.via, listingUrl: discovered.listingUrl || null, render: !!discovered.render } : null };
}
