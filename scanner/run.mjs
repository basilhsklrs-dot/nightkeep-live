// Νυχτερινός έλεγχος. Τρέχει στο GitHub Actions.
//   API_URL → Cloudflare Worker. Ταυτοποίηση: GitHub OIDC (στο Actions) ή SCANNER_TOKEN (τοπικά)
//   --nightly : πλήρης νυχτερινός έλεγχος (αποτελέσματα μόνο στην εφαρμογή, χωρίς email)
//   --request : εκτελεί το παλαιότερο αίτημα «Έλεγχος τώρα» από την εφαρμογή (όλα / ένα eshop / ένα μοντέλο)
//   --dry     : τοπική δοκιμή χωρίς API (διαβάζει data/products.json, data/shops.json)
//   --only=eshops|marketplaces   --shop=<όνομα>   (για δοκιμές)
import { readFileSync } from 'node:fs';
import { scanShop } from './eshops.mjs';
import { scanMarketplace, searchQueries } from './marketplaces.mjs';
import { closeBrowser } from './fetch.mjs';
import { buildDigest } from './digest.mjs';
import { scannerToken } from './token.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const API = process.env.API_URL?.replace(/\/$/, '');
const PARALLEL_SHOPS = 6; // διαφορετικά sites· σε κάθε site μία σελίδα τη φορά με 5–8″ παύση

async function api(path, body) {
  const res = await fetch(`${API}/api/scanner/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${await scannerToken()}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

async function main() {
  const dry = !!args.dry;
  if (!dry && (!API || !(await scannerToken()))) throw new Error('Λείπει API_URL ή ταυτοποίηση (GitHub OIDC / SCANNER_TOKEN)');

  // Τι θα ελεγχθεί
  let job = { kind: 'all', target: null, label: 'Έλεγχος' };
  let runId = 0, day = 'dry';
  if (args.request) {
    const c = await api('claim', {});
    if (c.none) { console.log('Δεν υπάρχει αίτημα ελέγχου.'); return; }
    job = { ...c };
    ({ runId, day } = c);
  }
  const config = dry
    ? { products: JSON.parse(readFileSync('data/products.json', 'utf8')), shops: JSON.parse(readFileSync('data/shops.json', 'utf8')), knownMatches: {} }
    : await api('config');
  if (!dry && !args.request) { ({ runId, day } = await api('start', {})); }
  console.log(`▶ ${job.label || job.kind}${job.target ? ` (${job.target})` : ''}`);

  try {
    let shops = config.shops;
    if (args.shop) shops = shops.filter(s => s.name.toLowerCase().includes(String(args.shop).toLowerCase()));
    if (job.kind === 'shop') shops = shops.filter(s => String(s.id) === String(job.target));
    const model = job.kind === 'model' ? job.target : null;
    // Σε έλεγχο ενός μοντέλου: αντιστοίχιση με όλο τον κατάλογο, κρατάμε μόνο το μοντέλο
    const keep = items => (model ? items.filter(i => i.productCode === model) : items);
    console.log(`Προϊόντα: ${config.products.length}, καταστήματα: ${shops.length}`);
    const scanned = [];
    const sourceStatus = {};
    const retail = Object.fromEntries(config.products.map(p => [p.code, p.retailCents]));
    const report = (label, r) => {
      const below = r.items.filter(i => ['auto', 'confirmed'].includes(i.matchStatus) && i.priceCents < retail[i.productCode]).length;
      console.log(`✔ ${label}: ${r.status}${r.note ? ` (${r.note})` : ''}, ${r.items.length} προϊόντα Orient, ${below} κάτω από λιανική`);
    };

    if (args.only !== 'marketplaces') {
      const queue = [...shops];
      await Promise.all(Array.from({ length: PARALLEL_SHOPS }, async () => {
        while (queue.length) {
          const shop = queue.shift();
          let r;
          // Σε έλεγχο μοντέλου, ένα μερικό αποτέλεσμα δεν πρέπει να συγκρίνεται με το συνολικό πλήθος του καταστήματος
          const s = model ? { ...shop, lastCount: 0 } : shop;
          try { r = await scanShop(s, config.products, { knownMatches: config.knownMatches }); }
          catch (e) { r = { status: 'error', note: String(e.message || e), items: [] }; }
          r.items = keep(r.items);
          report(shop.name, r);
          if (!dry) await api('results', { day, runId, label: shop.name, source: 'eshop', shopId: shop.id, status: r.status, note: r.note, items: r.items, discovered: r.discovered || null });
          if (r.status === 'ok') scanned.push({ source: 'eshop', shopId: shop.id });
        }
      }));
    }

    if (args.only !== 'eshops' && job.kind !== 'shop') {
      const products = model ? config.products.filter(p => p.code === model) : config.products;
      for (const key of ['skroutz', 'bestprice']) {
        let r;
        try { r = await scanMarketplace(key, config.products, { knownMatches: config.knownMatches, queries: searchQueries(products) }); }
        catch (e) { r = { status: 'error', note: String(e.message || e), items: [] }; }
        r.items = keep(r.items);
        report(key, r);
        sourceStatus[key] = { status: r.status, note: r.note };
        if (!dry) await api('results', { day, runId, label: key === 'skroutz' ? 'Skroutz' : 'BestPrice', source: key, status: r.status, note: r.note, items: r.items });
        if (r.status === 'ok') scanned.push({ source: key, shopId: null });
      }
    }
    await closeBrowser();
    if (dry) return;

    const summary = await api('finish', { runId, day, scanned, sourceStatus, productCode: model });
    const digest = buildDigest(summary);
    console.log(`\n${digest.subject}`);
  } catch (e) {
    if (!dry && runId) await api('fail', { runId, note: String(e.message || e) }).catch(() => {});
    throw e;
  }
}

main().catch(async e => { console.error(e); await closeBrowser().catch(() => {}); process.exit(1); });
