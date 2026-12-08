// Ανάγνωση τιμοκαταλόγου Orient από κείμενο (pdftotext -layout ή pdf.js).
// Η χονδρική τιμή ΔΕΝ κρατιέται πουθενά.
const CODE_LINE = /^\s*(\d{6})\s{2,}(.+?)\s{2,}\d+(?:[.,]\d+)?\s+(?:neto\s+)?(\d+(?:[.,]\d+)?)\s*(https?:\/\/\S+)?\s*$/i;
const NOISE = /(Email:|Τ:\+|ΤΙΜΟΚΑΤΑΛΟΓΟΣ|Χονδρική|Σελίδα\s+\d|ΣΤΙΣ ΠΑΡΑΠΑΝΩ|ΥΠΟΚΕΙΝΤΑΙ|ΙΣΧΥΕΙ ΑΠ)/i;

function wheelFromHeader(text) {
  const t = text.toUpperCase();
  if (/700C/.test(t)) return '28';
  if (/29ER/.test(t)) return '29';
  if (/650B/.test(t)) return '27.5';
  return null;
}

export function parsePriceList(text) {
  const products = [];
  let category = '', sub = '', ctxWheel = null;
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim() || NOISE.test(raw)) continue;
    const m = raw.match(CODE_LINE);
    if (m) {
      const [, code, name, retail, url] = m;
      products.push({
        code,
        name: name.replace(/\s+/g, ' ').trim(),
        category: [category, sub].filter(Boolean).join(' / '),
        wheel: ctxWheel,
        retailCents: Math.round(parseFloat(retail.replace(',', '.')) * 100),
        orientUrl: url || null,
      });
      continue;
    }
    const lead = raw.match(/^\s*/)[0].length;
    const label = raw.trim().replace(/\s{2,}/g, ' ');
    if (/^(700C|29er|650B|26)/i.test(label)) { ctxWheel = wheelFromHeader(label); continue; }
    if (lead > 20) { category = label; sub = ''; ctxWheel = null; continue; }
    sub = label; ctxWheel = wheelFromHeader(label);
  }
  return products;
}

// Γραμμές από Excel/CSV: εντοπίζει στήλες κωδικού, περιγραφής, προτεινόμενης λιανικής.
export function parsePriceRows(rows) {
  const products = [];
  let idx = null;
  for (const row of rows) {
    const cells = row.map(c => (c == null ? '' : String(c).trim()));
    if (!idx) {
      const low = cells.map(c => c.toLowerCase());
      const r = low.findIndex(c => /λιαν|retail|π\.?λ/.test(c));
      if (r >= 0) {
        idx = {
          code: Math.max(0, low.findIndex(c => /κωδ|code|sku/.test(c))),
          name: low.findIndex(c => /περιγρ|μοντελ|name|description|προϊ/.test(c)),
          retail: r,
          url: low.findIndex(c => /url|link/.test(c)),
        };
        if (idx.name < 0) idx.name = idx.code + 1;
        continue;
      }
      // Χωρίς επικεφαλίδες: κωδικός 6 ψηφίων, όνομα, ..., τελευταίος αριθμός = λιανική
      if (/^\d{6}$/.test(cells[0])) {
        const nums = cells.slice(2).filter(c => /^\d+([.,]\d+)?$/.test(c));
        if (nums.length) products.push({ code: cells[0], name: cells[1], category: '', wheel: null,
          retailCents: Math.round(parseFloat(nums[nums.length - 1].replace(',', '.')) * 100),
          orientUrl: cells.find(c => /^https?:/.test(c)) || null });
      }
      continue;
    }
    const code = cells[idx.code];
    const retail = parseFloat((cells[idx.retail] || '').replace(/[^\d.,]/g, '').replace(',', '.'));
    if (!/^\d{4,}$/.test(code) || !retail) continue;
    products.push({ code, name: cells[idx.name] || '', category: '', wheel: null,
      retailCents: Math.round(retail * 100), orientUrl: idx.url >= 0 ? cells[idx.url] || null : null });
  }
  return products;
}
