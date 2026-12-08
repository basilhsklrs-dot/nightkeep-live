// Νυχτερινός έλεγχος. Τρέχει στο GitHub Actions.
//   API_URL, SCANNER_TOKEN       → Cloudflare Worker
//   GMAIL_USER, GMAIL_APP_PASSWORD → πρωινό email
//   --dry  : τοπική δοκιμή χωρίς API (διαβάζει data/products.json, data/shops.json)
//   --only=eshops|marketplaces   --shop=<όνομα>
import { readFileSync } from 'node:fs';
import { scanShop } from './eshops.mjs';
import { scanMarketplace } from './marketplaces.mjs';
import { closeBrowser } from './fetch.mjs';
import { buildDigest, sendDigest } from './digest.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const API = process.env.API_URL?.replace(/\/$/, '');
const TOKEN = process.env.SCANNER_TOKEN;
const PARALLEL_SHOPS = 4;

async function api(path, body) {
  const res = await fetch(`${API}/api/scanner/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

async function main() {
  const dry = !!args.dry;
  if (!dry && (!API || !TOKEN)) throw new Error('Λείπουν API_URL / SCANNER_TOKEN');
  const config = dry
    ? { products: JSON.parse(readFileSync('data/products.json', 'utf8')), shops: JSON.parse(readFileSync('data/shops.json', 'utf8')), knownMatches: {} }
    : await api('config');
  let shops = config.shops;
  if (args.shop) shops = shops.filter(s => s.name.toLowerCase().includes(String(args.shop).toLowerCase()));
  console.log(`Προϊόντα: ${config.products.length}, καταστήματα: ${shops.length}`);
  const { runId, day } = dry ? { runId: 0, day: 'dry' } : await api('start', {});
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
        try { r = await scanShop(shop, config.products, { knownMatches: config.knownMatches }); }
        catch (e) { r = { status: 'error', note: String(e.message || e), items: [] }; }
        report(shop.name, r);
        if (!dry) await api('results', { day, source: 'eshop', shopId: shop.id, status: r.status, note: r.note, items: r.items });
        if (r.status === 'ok') scanned.push({ source: 'eshop', shopId: shop.id });
      }
    }));
  }

  if (args.only !== 'eshops') {
    for (const key of ['skroutz', 'bestprice']) {
      let r;
      try { r = await scanMarketplace(key, config.products, { knownMatches: config.knownMatches }); }
      catch (e) { r = { status: 'error', note: String(e.message || e), items: [] }; }
      report(key, r);
      sourceStatus[key] = { status: r.status, note: r.note };
      if (!dry && r.items.length) await api('results', { day, source: key, items: r.items });
      if (r.status === 'ok') scanned.push({ source: key, shopId: null });
    }
  }
  await closeBrowser();
  if (dry) return;

  const summary = await api('finish', { runId, day, scanned, sourceStatus });
  const digest = buildDigest(summary);
  console.log(`\n${digest.subject}`);
  await sendDigest(digest);
}

main().catch(async e => { console.error(e); await closeBrowser().catch(() => {}); process.exit(1); });
