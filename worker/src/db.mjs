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

export async function startRun(db, day, now, { trigger = 'schedule', kind = 'all', target = null, label = 'Νυχτερινός έλεγχος' } = {}) {
  const r = await db.prepare(`INSERT INTO runs (day, started_at, requested_at, status, trigger, kind, target, label)
    VALUES (?, ?, ?, 'running', ?, ?, ?, ?) RETURNING id`).bind(day, now, now, trigger, kind, target, label).first();
  return r.id;
}

// ── Αιτήματα ελέγχου από την εφαρμογή ──
const STALE_MS = 6 * 3600 * 1000;

export async function requestScan(db, { kind = 'all', target = null }, now) {
  if (!['all', 'shop', 'model'].includes(kind)) throw new Error('μη έγκυρο είδος ελέγχου');
  let label = 'Όλα τα καταστήματα';
  if (kind === 'shop') {
    const s = await db.prepare("SELECT name FROM shops WHERE id = ? AND status = 'approved'").bind(+target).first();
    if (!s) throw new Error('το κατάστημα δεν είναι ενεργό');
    label = s.name; target = String(+target);
  }
  if (kind === 'model') {
    const p = await db.prepare('SELECT name FROM products WHERE code = ? AND active = 1').bind(String(target)).first();
    if (!p) throw new Error('άγνωστο μοντέλο');
    label = `ORIENT ${p.name}`; target = String(target);
  }
  if (kind === 'all') target = null;
  const dup = await db.prepare("SELECT id FROM runs WHERE status = 'queued' AND kind = ? AND COALESCE(target, '') = COALESCE(?, '')").bind(kind, target).first();
  if (dup) return { id: dup.id, existed: true };
  const r = await db.prepare(`INSERT INTO runs (status, trigger, kind, target, label, requested_at) VALUES ('queued', 'manual', ?, ?, ?, ?) RETURNING id`)
    .bind(kind, target, label, now).first();
  return { id: r.id };
}

export async function pendingRequests(db) {
  return (await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE status = 'queued'").first()).n;
}

// Ο scanner παίρνει το παλαιότερο αίτημα. Κολλημένοι έλεγχοι (>6 ώρες) σημειώνονται ως αποτυχημένοι.
export async function claimRequest(db, day, now) {
  const cutoff = new Date(Date.parse(now) - STALE_MS).toISOString();
  await db.prepare("UPDATE runs SET status = 'failed', finished_at = ? WHERE status = 'running' AND started_at < ?").bind(now, cutoff).run();
  const r = await db.prepare("SELECT id, kind, target, label FROM runs WHERE status = 'queued' ORDER BY id LIMIT 1").first();
  if (!r) return null;
  const upd = await db.prepare("UPDATE runs SET status = 'running', started_at = ?, day = ? WHERE id = ? AND status = 'queued' RETURNING id").bind(now, day, r.id).first();
  return upd ? { runId: r.id, kind: r.kind, target: r.target, label: r.label, day } : null;
}

export async function addProgress(db, runId, entry) {
  if (!runId) return;
  const r = await db.prepare('SELECT progress_json FROM runs WHERE id = ?').bind(runId).first();
  if (!r) return;
  const list = r.progress_json ? JSON.parse(r.progress_json) : [];
  list.push(entry);
  await db.prepare('UPDATE runs SET progress_json = ? WHERE id = ?').bind(JSON.stringify(list), runId).run();
}

export async function failRun(db, runId, now, note) {
  await db.prepare("UPDATE runs SET status = 'failed', finished_at = ?, summary_json = ? WHERE id = ?").bind(now, JSON.stringify({ error: note }), runId).run();
}

export async function listRuns(db, limit = 30) {
  return (await db.prepare('SELECT id, day, kind, target, label, status, trigger, requested_at, started_at, finished_at, summary_json, progress_json FROM runs ORDER BY id DESC LIMIT ?').bind(limit).all()).results
    .map(r => ({ ...r, summary: r.summary_json ? JSON.parse(r.summary_json) : null, progress: r.progress_json ? JSON.parse(r.progress_json) : [], summary_json: undefined, progress_json: undefined }));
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
export async function ingestResults(db, { day, runId = null, label = null, source = 'eshop', shopId = null, status = 'ok', note = '', items = [], discovered = null }) {
  const stmts = [];
  // Η αυτόματη εύρεση βρήκε σελίδα λίστας: την κρατάμε ώστε ο επόμενος έλεγχος να πάει κατευθείαν εκεί
  if (shopId && discovered?.via === 'listing' && /^https?:\/\//.test(discovered.listingUrl || '')) {
    stmts.push(db.prepare(`UPDATE shops SET listing_url = ?, config_json = ? WHERE id = ?`)
      .bind(discovered.listingUrl, discovered.render ? JSON.stringify({ render: true }) : null, shopId));
  }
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
  if (runId) {
    const below = items.filter(i => ['auto', 'confirmed'].includes(i.matchStatus)).map(i => [i.productCode, i.priceCents]);
    let belowCount = 0;
    if (below.length) {
      const codes = [...new Set(below.map(b => b[0]))];
      const retail = Object.fromEntries((await db.prepare(`SELECT code, retail_cents FROM products WHERE code IN (${codes.map(() => '?').join(',')})`).bind(...codes).all()).results.map(p => [p.code, p.retail_cents]));
      belowCount = below.filter(([c, p]) => retail[c] && p < retail[c]).length;
    }
    await addProgress(db, runId, { name: label || source, source, shopId, status, note, items: items.length, below: belowCount, at: new Date().toISOString() });
  }
  return { stored: items.length };
}

// Ενημερώνει καταστάσεις αποκλίσεων και επιστρέφει τα δεδομένα για το πρωινό email.
// scanned: [{ source, shopId }] που ελέγχθηκαν επιτυχώς σήμερα.
export async function finishRun(db, { runId, day, now, scanned = [], sourceStatus = {}, productCode = null }) {
  const okShops = scanned.filter(s => s.shopId != null).map(s => s.shopId);
  const okSources = [...new Set(scanned.filter(s => s.shopId == null).map(s => s.source))];
  const stmts = [];
  // Ό,τι δεν εμφανίστηκε σήμερα σε κατάστημα που ελέγχθηκε επιτυχώς → αφαιρέθηκε.
  // Σε έλεγχο ενός μοντέλου αφορά μόνο εκείνο το μοντέλο.
  const scope = productCode ? ' AND product_code = ?' : '';
  const scopeBind = productCode ? [productCode] : [];
  if (okShops.length) stmts.push(db.prepare(`UPDATE listings SET gone = 1 WHERE last_seen < ? AND shop_id IN (${okShops.map(() => '?').join(',')})${scope}`).bind(day, ...okShops, ...scopeBind));
  for (const src of okSources) stmts.push(db.prepare(`UPDATE listings SET gone = 1 WHERE last_seen < ? AND source = ? AND shop_id IS NULL${scope}`).bind(day, src, ...scopeBind));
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
  let shops = (await db.prepare("SELECT id, name, last_scan_at, last_scan_status, last_scan_note FROM shops WHERE status = 'approved'").all()).results;
  // Έλεγχος ενός καταστήματος: τα υπόλοιπα δεν ήταν στο πρόγραμμα, άρα δεν είναι «μη ελεγμένα»
  const run = runId ? await db.prepare('SELECT kind, target FROM runs WHERE id = ?').bind(runId).first() : null;
  if (run?.kind === 'shop') shops = shops.filter(s => String(s.id) === String(run.target));
  const notScanned = shops.filter(s => s.last_scan_at !== day || !['ok'].includes(s.last_scan_status))
    .map(s => ({ name: s.name, status: s.last_scan_at === day ? s.last_scan_status : 'not_run', note: s.last_scan_note }));
  for (const [src, st] of Object.entries(sourceStatus)) if (st.status !== 'ok') notScanned.push({ name: src, status: st.status, note: st.note });
  const summary = {
    day, newDeviations: deviations.filter(d => d.below_since === day), ongoing: deviations.filter(d => d.below_since !== day),
    fixed, pendingCount: pending, notScanned, shopsScanned: okShops.length,
  };
  await db.prepare("UPDATE runs SET status = 'done', finished_at = ?, summary_json = ? WHERE id = ?")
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
  await attachLikelyShops(db, rows);
  return rows.map(r => ({ ...r, diff_cents: r.retail_cents - r.price_cents, diff_pct: Math.round((r.retail_cents - r.price_cents) * 1000 / r.retail_cents) / 10 }));
}

// Skroutz/BestPrice δείχνουν μόνο τη χαμηλότερη τιμή, όχι το κατάστημα (αυτό είναι στη σελίδα που μπλοκάρει).
// Αν ένα eshop που ελέγχουμε απευθείας έχει το ίδιο μοντέλο στην ίδια ακριβώς τιμή, είναι σχεδόν σίγουρα αυτό.
export async function attachLikelyShops(db, rows) {
  const market = rows.filter(r => r.source !== 'eshop');
  if (!market.length) return rows;
  const codes = [...new Set(market.map(r => r.product_code))];
  const shopRows = (await db.prepare(`SELECT l.product_code, l.price_cents, s.name, s.email
    FROM listings l JOIN shops s ON s.id = l.shop_id
    WHERE l.source = 'eshop' AND l.gone = 0 AND l.match_status IN ${MATCHED}
      AND l.product_code IN (${codes.map(() => '?').join(',')})`).bind(...codes).all()).results;
  for (const r of market) {
    const hits = shopRows.filter(s => s.product_code === r.product_code && s.price_cents === r.price_cents);
    const names = [...new Set(hits.map(h => h.name))];
    r.likely_shops = names;
    if (names.length === 1) {
      r.shop_name = `${names[0]} (μέσω ${r.shop_name})`;
      r.shop_email = hits[0].email || null;
    } else if (names.length > 1) {
      r.shop_name = `${r.shop_name}: ${names.join(' ή ')}`;
    } else {
      r.shop_name = `${r.shop_name} (άγνωστο κατάστημα)`;
    }
  }
  return rows;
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

// ── Για την εφαρμογή ──
export async function summary(db, day) {
  const devs = await listDeviations(db, {});
  const last = (await db.prepare("SELECT id, day, label, status, finished_at, summary_json FROM runs WHERE status IN ('done','failed') ORDER BY id DESC LIMIT 1").first());
  const lastDay = last?.day || day;
  const fixed = (await db.prepare('SELECT COUNT(*) AS n FROM listings WHERE fixed_at = ?').bind(lastDay).first()).n;
  const pending = (await db.prepare("SELECT COUNT(*) AS n FROM listings WHERE match_status = 'pending' AND gone = 0").first()).n;
  const shops = (await db.prepare("SELECT COUNT(*) AS n FROM shops WHERE status = 'approved'").first()).n;
  const products = (await db.prepare('SELECT COUNT(*) AS n FROM products WHERE active = 1').first()).n;
  const active = (await db.prepare("SELECT COUNT(*) AS n FROM runs WHERE status IN ('queued','running')").first()).n;
  const byShop = {};
  for (const d of devs) byShop[d.shop_name] = (byShop[d.shop_name] || 0) + 1;
  return {
    day, lastDay, deviations: devs.length, newToday: devs.filter(d => d.below_since === lastDay).length, fixed, pending, shops, products, activeScans: active,
    lastRun: last ? { ...last, summary: last.summary_json ? JSON.parse(last.summary_json) : null, summary_json: undefined } : null,
    top: devs.slice(0, 5), byShop: Object.entries(byShop).sort((a, b) => b[1] - a[1]),
  };
}

const LISTING_COLS = `l.id, l.source, l.shop_id, l.merchant, l.url, l.title, l.price_cents, l.in_stock, l.product_code, l.match_status,
  l.below_since, l.first_seen, l.last_seen, l.fixed_at, p.name AS product_name, p.category, p.retail_cents,
  COALESCE(s.name, l.merchant) AS shop_name, s.email AS shop_email`;

export async function shopDetail(db, id) {
  const shop = await db.prepare('SELECT * FROM shops WHERE id = ?').bind(id).first();
  if (!shop) throw new Error('δεν βρέθηκε');
  const listings = (await db.prepare(`SELECT ${LISTING_COLS} FROM listings l LEFT JOIN products p ON p.code = l.product_code LEFT JOIN shops s ON s.id = l.shop_id
    WHERE l.shop_id = ? AND l.gone = 0 AND l.match_status IN ${MATCHED} ORDER BY (l.price_cents - p.retail_cents) * 1.0 / p.retail_cents`).bind(id).all()).results;
  return { shop, listings };
}

export async function productDetail(db, code) {
  const product = await db.prepare('SELECT * FROM products WHERE code = ?').bind(code).first();
  if (!product) throw new Error('δεν βρέθηκε');
  const listings = (await db.prepare(`SELECT ${LISTING_COLS} FROM listings l JOIN products p ON p.code = l.product_code LEFT JOIN shops s ON s.id = l.shop_id
    WHERE l.product_code = ? AND l.gone = 0 AND l.match_status IN ${MATCHED} ORDER BY l.price_cents`).bind(code).all()).results;
  await attachLikelyShops(db, listings);
  const hist = (await db.prepare(`SELECT h.day, MIN(h.price_cents) AS min_price FROM price_history h JOIN listings l ON l.id = h.listing_id
    WHERE l.product_code = ? AND l.match_status IN ${MATCHED} GROUP BY h.day ORDER BY h.day`).bind(code).all()).results;
  return { product, listings, history: hist };
}
