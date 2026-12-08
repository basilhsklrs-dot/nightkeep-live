// Λογική βάσης (D1). Όλα τα ποσά σε λεπτά.
const MATCHED = "('auto','confirmed')";

export const DEFAULT_TEMPLATE = {
  subject: 'Τιμή προϊόντος Orient: {προϊόν}',
  body: `Καλησπέρα σας,

σας ενημερώνουμε ότι στο κατάστημά σας {κατάστημα} το προϊόν «{προϊόν}» εμφανίζεται με τιμή {τιμή_καταστήματος}, ενώ η προτεινόμενη λιανική τιμή του είναι {προτεινόμενη_λιανική}.

Σύνδεσμος: {link}

Σας το αναφέρουμε ενημερωτικά, σε περίπτωση που πρόκειται για παράλειψη ή λάθος καταχώρηση. Η τιμολόγηση παραμένει αποκλειστικά δική σας απόφαση.

Με εκτίμηση,`,
};

export async function startRun(db, day, now) {
  const r = await db.prepare('INSERT INTO runs (day, started_at) VALUES (?, ?) RETURNING id').bind(day, now).first();
  return r.id;
}

export async function getScannerConfig(db) {
  const products = (await db.prepare('SELECT code, name, category, wheel, retail_cents FROM products WHERE active = 1').all()).results
    .map(p => ({ code: p.code, name: p.name, category: p.category, wheel: p.wheel, retailCents: p.retail_cents }));
  const shops = (await db.prepare(`SELECT id, name, site_url, listing_url, config_json,
      (SELECT COUNT(*) FROM listings l WHERE l.shop_id = shops.id AND l.gone = 0 AND l.match_status != 'rejected') AS last_count
    FROM shops WHERE status = 'approved'`).all()).results
    .map(s => ({ id: s.id, name: s.name, siteUrl: s.site_url, listingUrl: s.listing_url, lastCount: s.last_count, config: s.config_json ? JSON.parse(s.config_json) : {} }));
  const known = (await db.prepare("SELECT url, product_code, match_status FROM listings WHERE match_status IN ('confirmed','rejected')").all()).results;
  const knownMatches = Object.fromEntries(known.map(k => [k.url, { code: k.product_code, status: k.match_status }]));
  return { products, shops, knownMatches };
}

// items: [{ url, title, priceCents, inStock, productCode, matchStatus, matchScore, candidates, merchant }]
export async function ingestResults(db, { day, source = 'eshop', shopId = null, status = 'ok', note = '', items = [] }) {
  const stmts = [];
  for (const it of items) {
    if (!it.url || !it.priceCents) continue;
    stmts.push(db.prepare(`INSERT INTO listings (source, shop_id, merchant, url, title, price_cents, in_stock, product_code, match_status, match_score, candidates, first_seen, last_seen, gone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(url) DO UPDATE SET title = excluded.title, price_cents = excluded.price_cents, in_stock = excluded.in_stock,
        merchant = COALESCE(excluded.merchant, listings.merchant), last_seen = excluded.last_seen, gone = 0,
        product_code = CASE WHEN listings.match_status IN ('confirmed','rejected') THEN listings.product_code ELSE excluded.product_code END,
        match_status = CASE WHEN listings.match_status IN ('confirmed','rejected') THEN listings.match_status ELSE excluded.match_status END,
        match_score = excluded.match_score, candidates = excluded.candidates`)
      .bind(source, shopId, it.merchant || null, it.url, it.title, it.priceCents, it.inStock === false ? 0 : 1,
        it.productCode || null, it.matchStatus || 'pending', it.matchScore ?? null, it.candidates ? JSON.stringify(it.candidates) : null, day, day));
    stmts.push(db.prepare(`INSERT INTO price_history (listing_id, day, price_cents) SELECT id, ?, ? FROM listings WHERE url = ?
      ON CONFLICT(listing_id, day) DO UPDATE SET price_cents = excluded.price_cents`).bind(day, it.priceCents, it.url));
  }
  if (shopId != null) {
    stmts.push(db.prepare('UPDATE shops SET last_scan_at = ?, last_scan_status = ?, last_scan_note = ? WHERE id = ?').bind(day, status, note, shopId));
  }
  if (stmts.length) await db.batch(stmts);
  return { stored: items.length };
}

// Ενημερώνει καταστάσεις αποκλίσεων και επιστρέφει τα δεδομένα για το πρωινό email.
// scanned: [{ source, shopId }] που ελέγχθηκαν επιτυχώς σήμερα.
export async function finishRun(db, { runId, day, now, scanned = [], sourceStatus = {} }) {
  const okShops = scanned.filter(s => s.shopId != null).map(s => s.shopId);
  const okSources = [...new Set(scanned.filter(s => s.shopId == null).map(s => s.source))];
  const stmts = [];
  // Ό,τι δεν εμφανίστηκε σήμερα σε κατάστημα που ελέγχθηκε επιτυχώς → αφαιρέθηκε
  if (okShops.length) stmts.push(db.prepare(`UPDATE listings SET gone = 1 WHERE last_seen < ? AND shop_id IN (${okShops.map(() => '?').join(',')})`).bind(day, ...okShops));
  for (const src of okSources) stmts.push(db.prepare('UPDATE listings SET gone = 1 WHERE last_seen < ? AND source = ? AND shop_id IS NULL').bind(day, src));
  // Νέες αποκλίσεις
  stmts.push(db.prepare(`UPDATE listings SET below_since = ?, fixed_at = NULL WHERE below_since IS NULL AND gone = 0 AND match_status IN ${MATCHED}
    AND price_cents < (SELECT retail_cents FROM products p WHERE p.code = listings.product_code)`).bind(day));
  // Διορθώθηκαν: τιμή ≥ λιανικής, αφαιρέθηκε, ή απορρίφθηκε η αντιστοίχιση
  stmts.push(db.prepare(`UPDATE listings SET fixed_at = ?, below_since = NULL WHERE below_since IS NOT NULL AND (gone = 1 OR match_status NOT IN ${MATCHED}
    OR price_cents >= (SELECT retail_cents FROM products p WHERE p.code = listings.product_code))`).bind(day));
  await db.batch(stmts);

  const deviations = await listDeviations(db, {});
  const fixed = (await db.prepare(`SELECT l.*, p.name AS product_name, p.retail_cents, s.name AS shop_name FROM listings l
    LEFT JOIN products p ON p.code = l.product_code LEFT JOIN shops s ON s.id = l.shop_id WHERE l.fixed_at = ?`).bind(day).all()).results;
  const pending = (await db.prepare("SELECT COUNT(*) AS n FROM listings WHERE match_status = 'pending' AND gone = 0").first()).n;
  const shops = (await db.prepare("SELECT id, name, last_scan_at, last_scan_status, last_scan_note FROM shops WHERE status = 'approved'").all()).results;
  const notScanned = shops.filter(s => s.last_scan_at !== day || !['ok'].includes(s.last_scan_status))
    .map(s => ({ name: s.name, status: s.last_scan_at === day ? s.last_scan_status : 'not_run', note: s.last_scan_note }));
  for (const [src, st] of Object.entries(sourceStatus)) if (st.status !== 'ok') notScanned.push({ name: src, status: st.status, note: st.note });
  const summary = {
    day, newDeviations: deviations.filter(d => d.below_since === day), ongoing: deviations.filter(d => d.below_since !== day),
    fixed, pendingCount: pending, notScanned, shopsScanned: okShops.length,
  };
  await db.prepare('UPDATE runs SET finished_at = ?, summary_json = ? WHERE id = ?')
    .bind(now, JSON.stringify({ new: summary.newDeviations.length, ongoing: summary.ongoing.length, fixed: fixed.length, pending, notScanned }), runId).run();
  return summary;
}

export async function listDeviations(db, { shopId, source, category, minPct } = {}) {
  const where = [`l.match_status IN ${MATCHED}`, 'l.gone = 0', 'l.price_cents < p.retail_cents'];
  const binds = [];
  if (shopId) { where.push('l.shop_id = ?'); binds.push(+shopId); }
  if (source) { where.push('l.source = ?'); binds.push(source); }
  if (category) { where.push('p.category LIKE ?'); binds.push(`%${category}%`); }
  if (minPct) { where.push('(p.retail_cents - l.price_cents) * 100.0 / p.retail_cents >= ?'); binds.push(+minPct); }
  const rows = (await db.prepare(`SELECT l.id, l.source, l.shop_id, l.merchant, l.url, l.title, l.price_cents, l.in_stock, l.product_code,
      l.match_status, l.below_since, l.first_seen, l.last_seen, p.name AS product_name, p.category, p.retail_cents,
      COALESCE(s.name, l.merchant) AS shop_name, s.email AS shop_email
    FROM listings l JOIN products p ON p.code = l.product_code LEFT JOIN shops s ON s.id = l.shop_id
    WHERE ${where.join(' AND ')} ORDER BY (p.retail_cents - l.price_cents) * 1.0 / p.retail_cents DESC`).bind(...binds).all()).results;
  return rows.map(r => ({ ...r, diff_cents: r.retail_cents - r.price_cents, diff_pct: Math.round((r.retail_cents - r.price_cents) * 1000 / r.retail_cents) / 10 }));
}

export async function listPending(db) {
  return (await db.prepare(`SELECT l.id, l.url, l.title, l.price_cents, l.product_code, l.candidates, l.source,
      COALESCE(s.name, l.merchant) AS shop_name, p.name AS product_name, p.retail_cents
    FROM listings l LEFT JOIN shops s ON s.id = l.shop_id LEFT JOIN products p ON p.code = l.product_code
    WHERE l.match_status = 'pending' AND l.gone = 0 ORDER BY shop_name, l.title`).all()).results;
}

export async function setMatch(db, listingId, code, day) {
  const status = code ? 'confirmed' : 'rejected';
  await db.prepare('UPDATE listings SET match_status = ?, product_code = COALESCE(?, product_code) WHERE id = ?').bind(status, code || null, listingId).run();
  // Ενημέρωση κατάστασης απόκλισης αμέσως
  await db.batch([
    db.prepare(`UPDATE listings SET below_since = ? WHERE id = ? AND below_since IS NULL AND match_status = 'confirmed'
      AND price_cents < (SELECT retail_cents FROM products p WHERE p.code = listings.product_code)`).bind(day, listingId),
    db.prepare(`UPDATE listings SET below_since = NULL WHERE id = ? AND match_status = 'rejected'`).bind(listingId),
  ]);
  return { status };
}

export async function importProducts(db, products, now) {
  if (!Array.isArray(products) || !products.length) throw new Error('κενός τιμοκατάλογος');
  for (const p of products) {
    if (!/^\d{4,}$/.test(String(p.code)) || !Number.isInteger(p.retailCents) || p.retailCents <= 0) throw new Error(`μη έγκυρη γραμμή: ${p.code}`);
  }
  const stmts = [db.prepare('UPDATE products SET active = 0')];
  for (const p of products) {
    stmts.push(db.prepare(`INSERT INTO products (code, name, category, wheel, retail_cents, orient_url, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(code) DO UPDATE SET name = excluded.name, category = excluded.category, wheel = excluded.wheel,
      retail_cents = excluded.retail_cents, orient_url = excluded.orient_url, active = 1, updated_at = excluded.updated_at`)
      .bind(String(p.code), p.name, p.category || '', p.wheel || null, p.retailCents, p.orientUrl || null, now));
  }
  await db.batch(stmts);
  return { imported: products.length };
}

export async function history(db, listingId) {
  return (await db.prepare('SELECT day, price_cents FROM price_history WHERE listing_id = ? ORDER BY day').bind(listingId).all()).results;
}

export async function getSettings(db) {
  const rows = (await db.prepare('SELECT key, value FROM settings').all()).results;
  const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
  return { templateSubject: s.templateSubject ?? DEFAULT_TEMPLATE.subject, templateBody: s.templateBody ?? DEFAULT_TEMPLATE.body, signature: s.signature ?? '' };
}

export async function putSettings(db, values) {
  const allowed = ['templateSubject', 'templateBody', 'signature'];
  const stmts = Object.entries(values).filter(([k]) => allowed.includes(k))
    .map(([k, v]) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)));
  if (stmts.length) await db.batch(stmts);
  return getSettings(db);
}

const SHOP_FIELDS = ['name', 'city', 'site_url', 'listing_url', 'email', 'source', 'confidence', 'status', 'config_json'];
export async function upsertShop(db, shop, now) {
  if (shop.status && !['pending', 'approved', 'rejected'].includes(shop.status)) throw new Error('μη έγκυρη κατάσταση');
  if (shop.config_json) JSON.parse(shop.config_json);
  if (shop.id) {
    const fields = SHOP_FIELDS.filter(f => f in shop);
    if (!fields.length) return { id: shop.id };
    await db.prepare(`UPDATE shops SET ${fields.map(f => `${f} = ?`).join(', ')} WHERE id = ?`).bind(...fields.map(f => shop[f] ?? null), shop.id).run();
    return { id: shop.id };
  }
  if (!shop.name) throw new Error('λείπει το όνομα');
  const existing = shop.site_url ? await db.prepare('SELECT id FROM shops WHERE site_url = ?').bind(shop.site_url).first() : null;
  if (existing) return { id: existing.id, existed: true };
  const r = await db.prepare(`INSERT INTO shops (${SHOP_FIELDS.join(', ')}, created_at) VALUES (${SHOP_FIELDS.map(() => '?').join(', ')}, ?) RETURNING id`)
    .bind(...SHOP_FIELDS.map(f => shop[f] ?? (f === 'status' ? 'pending' : null)), now).first();
  return { id: r.id };
}

export async function listShops(db) {
  return (await db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM listings l JOIN products p ON p.code = l.product_code
      WHERE l.shop_id = s.id AND l.gone = 0 AND l.match_status IN ${MATCHED} AND l.price_cents < p.retail_cents) AS deviations
    FROM shops s ORDER BY CASE s.status WHEN 'approved' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, s.name`).all()).results;
}

export async function listProducts(db) {
  return (await db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM listings l WHERE l.product_code = p.code AND l.gone = 0 AND l.match_status IN ${MATCHED}) AS listings,
      (SELECT MIN(l.price_cents) FROM listings l WHERE l.product_code = p.code AND l.gone = 0 AND l.match_status IN ${MATCHED}) AS min_price
    FROM products p WHERE active = 1 ORDER BY category, name`).all()).results;
}
