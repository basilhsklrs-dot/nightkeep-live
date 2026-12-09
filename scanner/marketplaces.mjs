// Skroutz / BestPrice: αργός, ευγενικός έλεγχος με απλή αναζήτηση ανά μοντέλο.
// Αν εμφανιστεί σελίδα προστασίας, ο έλεγχος σταματά για εκείνη τη μέρα. Δεν γίνεται καμία προσπάθεια παράκαμψης.
import { renderPage, getBrowser, USER_AGENT } from './fetch.mjs';
import { extractListings } from './extract.mjs';
import { productFeatures } from '../shared/match.mjs';
import { classify } from './eshops.mjs';

export const MARKETPLACES = {
  skroutz: { name: 'Skroutz', search: q => `https://www.skroutz.gr/search?keyphrase=${encodeURIComponent(q)}` },
  bestprice: { name: 'BestPrice', search: q => `https://www.bestprice.gr/search?q=${encodeURIComponent(q)}` },
};

// Μία αναζήτηση ανά μοντέλο (π.χ. «orient rookie» καλύπτει όλα τα μεγέθη)
export function searchQueries(products) {
  const set = new Set();
  for (const p of products) {
    const f = productFeatures(p);
    set.add(['orient', ...f.model, ...f.variant.filter(v => !['alu', 'folding', 'disc', 'hub', 'fr', 'foldable'].includes(v))].join(' '));
  }
  return [...set].sort();
}

export async function scanMarketplace(key, products, { knownMatches = {}, log = console.log, delays = { minDelayMs: 20000, maxDelayMs: 40000 }, queries = null } = {}) {
  const mk = MARKETPLACES[key];
  const browser = await getBrowser();
  const context = await browser.newContext({ userAgent: USER_AGENT, locale: 'el-GR' });
  const all = new Map();
  let status = 'ok', note = '', done = 0;
  try {
    for (const q of queries || searchQueries(products)) {
      const r = await renderPage(mk.search(q), { ...delays, context });
      done++;
      if (r.blocked) { status = 'blocked'; note = `${mk.name}: σελίδα προστασίας από bots μετά από ${done} αναζητήσεις`; break; }
      if (r.error || r.status >= 400) { status = 'error'; note = r.error || `HTTP ${r.status}`; break; }
      const items = extractListings(r.html, r.url);
      for (const it of items) all.set(it.url, it);
      log(`  ${mk.name}: «${q}» → ${items.length}`);
    }
  } finally {
    await context.close();
  }
  const items = classify([...all.values()], products, knownMatches).map(i => ({ ...i, merchant: mk.name }));
  if (status === 'ok' && !items.length) { status = 'empty'; note = `${mk.name}: δεν διαβάστηκαν τιμές`; }
  return { status, note, items };
}
