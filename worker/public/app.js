import { formatEuro } from './shared/price.mjs';
import { parsePriceList, parsePriceRows } from './shared/pricelist.mjs';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => `${String(v).replace('.', ',')}%`;
const state = { deviations: [], products: [], shops: [], settings: null, sort: { key: 'diff_pct', dir: -1 }, today: '' };

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (res.status === 401 && path !== '/api/login') { showLogin(); throw new Error('unauthorized'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function showLogin() { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#password').focus(); }
async function showApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  await Promise.all([loadDeviations(), loadPending(), loadShops(), loadProducts(), loadSettings()]);
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#loginError').textContent = '';
  try { await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('#password').value }) }); $('#password').value = ''; showApp(); }
  catch (err) { $('#loginError').textContent = err.message; }
});
$('#logout').addEventListener('click', async () => { await api('/api/logout'); showLogin(); });

for (const b of document.querySelectorAll('#tabs button')) {
  b.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('main > section').forEach(s => s.classList.toggle('hidden', s.id !== `tab-${b.dataset.tab}`));
  });
}

// ── Αποκλίσεις ──
async function loadDeviations() {
  state.deviations = await api('/api/deviations');
  const shops = [...new Set(state.deviations.map(d => d.shop_name))].sort();
  const cats = [...new Set(state.deviations.map(d => (d.category || '').split(' / ')[0]).filter(Boolean))].sort();
  fillSelect('#fShop', shops, 'Όλα τα καταστήματα');
  fillSelect('#fCat', cats, 'Όλες οι κατηγορίες');
  renderDeviations();
}
function fillSelect(sel, values, first) {
  const cur = $(sel).value;
  $(sel).innerHTML = `<option value="">${first}</option>` + values.map(v => `<option>${esc(v)}</option>`).join('');
  $(sel).value = values.includes(cur) ? cur : '';
}
for (const id of ['#fText', '#fShop', '#fSource', '#fCat', '#fState', '#fPct']) $(id).addEventListener('input', renderDeviations);
document.querySelectorAll('#devTable th[data-sort]').forEach(th => th.addEventListener('click', () => {
  const key = th.dataset.sort === 'diff_cents' ? 'diff_pct' : th.dataset.sort;
  state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : 1 };
  renderDeviations();
}));

function renderDeviations() {
  const text = $('#fText').value.toLowerCase(), shop = $('#fShop').value, source = $('#fSource').value,
    cat = $('#fCat').value, onlyNew = $('#fState').value === 'new', minPct = parseFloat($('#fPct').value) || 0;
  const latest = state.deviations.reduce((m, d) => (d.last_seen > m ? d.last_seen : m), '');
  let rows = state.deviations.filter(d =>
    (!text || `${d.product_name} ${d.title} ${d.shop_name}`.toLowerCase().includes(text)) &&
    (!shop || d.shop_name === shop) && (!source || d.source === source) &&
    (!cat || (d.category || '').startsWith(cat)) && (!onlyNew || d.below_since === latest) && d.diff_pct >= minPct);
  const { key, dir } = state.sort;
  rows.sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * dir);
  $('#cntDev').textContent = state.deviations.length || '';
  $('#devSummary').textContent = `${rows.length} από ${state.deviations.length} αποκλίσεις` + (latest ? ` · τελευταίος έλεγχος ${fmtDay(latest)}` : '');
  $('#devTable tbody').innerHTML = rows.map(d => `<tr>
    <td>${esc(d.shop_name)}${d.source !== 'eshop' ? ` <span class="tag">${esc(d.source)}</span>` : ''}</td>
    <td><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.product_name)}</a> <small>${esc(d.product_code)}</small><br><small>${esc(d.title)}</small>${d.in_stock === 0 ? ' <span class="tag warn">εκτός αποθέματος</span>' : ''}</td>
    <td class="num"><b>${formatEuro(d.price_cents)}</b></td>
    <td class="num">${formatEuro(d.retail_cents)}</td>
    <td class="num diff">−${formatEuro(d.diff_cents)}<br><small>${pct(d.diff_pct)}</small></td>
    <td>${d.below_since === latest ? '<span class="tag new">νέα</span>' : fmtDay(d.below_since)}</td>
    <td><button class="small" data-mail="${d.id}">✉ Email στο κατάστημα</button> <button class="small secondary" data-hist="${d.id}">Ιστορικό</button></td>
  </tr>`).join('') || '<tr><td colspan="7" class="muted">Καμία απόκλιση 🎉</td></tr>';
}
function fmtDay(d) { if (!d) return ''; const [y, m, dd] = d.split('-'); return dd ? `${dd}/${m}/${y}` : d; }

$('#devTable').addEventListener('click', async e => {
  const mail = e.target.closest('[data-mail]'), hist = e.target.closest('[data-hist]');
  if (mail) openMail(state.deviations.find(d => d.id === +mail.dataset.mail));
  if (hist) openHistory(state.deviations.find(d => d.id === +hist.dataset.hist));
});

function fillTemplate(t, d) {
  return t.replaceAll('{κατάστημα}', d.shop_name || '').replaceAll('{προϊόν}', `ORIENT ${d.product_name}`)
    .replaceAll('{link}', d.url).replaceAll('{τιμή_καταστήματος}', formatEuro(d.price_cents))
    .replaceAll('{προτεινόμενη_λιανική}', formatEuro(d.retail_cents));
}
function openMail(d) {
  const s = state.settings;
  const body = fillTemplate(s.templateBody, d) + (s.signature ? `\n${s.signature}` : '');
  if (!d.shop_email && !confirm('Δεν υπάρχει email για αυτό το κατάστημα. Μπορείτε να το προσθέσετε στην καρτέλα «Καταστήματα». Να ανοίξει το μήνυμα χωρίς παραλήπτη;')) return;
  const u = new URL('https://mail.google.com/mail/');
  u.searchParams.set('view', 'cm'); u.searchParams.set('fs', '1');
  if (d.shop_email) u.searchParams.set('to', d.shop_email);
  u.searchParams.set('su', fillTemplate(s.templateSubject, d));
  u.searchParams.set('body', body);
  window.open(u.toString(), '_blank', 'noopener');
}

async function openHistory(d) {
  const h = await api(`/api/history/${d.id}`);
  $('#histTitle').textContent = `${d.shop_name}: ${d.product_name}`;
  const W = 560, H = 200, P = 30, vals = h.map(x => x.price_cents).concat(d.retail_cents);
  const min = Math.min(...vals) * 0.97, max = Math.max(...vals) * 1.03;
  const X = i => P + (h.length < 2 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (h.length - 1)), Y = v => H - P - (v - min) / (max - min || 1) * (H - 2 * P);
  $('#histSvg').innerHTML = `<line x1="${P}" x2="${W - P}" y1="${Y(d.retail_cents)}" y2="${Y(d.retail_cents)}" stroke="#1e8e3e" stroke-dasharray="4"/>
    <text x="${W - P}" y="${Y(d.retail_cents) - 4}" font-size="11" text-anchor="end" fill="#1e8e3e">Π.Λ. ${formatEuro(d.retail_cents)}</text>
    <polyline fill="none" stroke="#c0392b" stroke-width="2" points="${h.map((x, i) => `${X(i)},${Y(x.price_cents)}`).join(' ')}"/>
    ${h.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.price_cents)}" r="3" fill="#c0392b"/>`).join('')}`;
  $('#histList').innerHTML = h.slice(-10).reverse().map(x => `<div>${fmtDay(x.day)}: ${formatEuro(x.price_cents)}</div>`).join('');
  $('#histDlg').showModal();
}

// ── Προς έλεγχο ──
async function loadPending() {
  const [rows, products] = await Promise.all([api('/api/pending'), state.products.length ? state.products : api('/api/products')]);
  state.products = products;
  $('#cntPend').textContent = rows.length || '';
  const opts = sel => state.products.map(p => `<option value="${p.code}" ${p.code === sel ? 'selected' : ''}>${esc(p.name)} (${formatEuro(p.retail_cents)})</option>`).join('');
  $('#pendTable tbody').innerHTML = rows.map(r => `<tr data-id="${r.id}">
    <td>${esc(r.shop_name)}</td><td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a></td>
    <td class="num">${formatEuro(r.price_cents)}</td>
    <td><select>${r.product_code ? '' : '<option value="">—</option>'}${opts(r.product_code)}</select></td>
    <td style="white-space:nowrap"><button class="small" data-ok>✓</button> <button class="small secondary" data-no>✗</button></td></tr>`).join('')
    || '<tr><td colspan="5" class="muted">Δεν υπάρχει τίποτα προς έλεγχο.</td></tr>';
}
$('#pendTable').addEventListener('click', async e => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr || !e.target.matches('[data-ok],[data-no]')) return;
  const code = e.target.matches('[data-ok]') ? tr.querySelector('select').value : null;
  if (e.target.matches('[data-ok]') && !code) return alert('Επιλέξτε μοντέλο');
  await api(`/api/listings/${tr.dataset.id}/match`, { method: 'POST', body: JSON.stringify({ code }) });
  tr.remove();
  $('#cntPend').textContent = document.querySelectorAll('#pendTable tr[data-id]').length || '';
  loadDeviations();
});

// ── Καταστήματα ──
const SHOP_STATUS = { approved: 'Ενεργό', pending: 'Προς έγκριση', rejected: 'Απορρίφθηκε' };
const SCAN_STATUS = { ok: ['ok', 'OK'], blocked: ['warn', 'μπλοκαρίστηκε'], partial: ['warn', 'μερικώς'], error: ['warn', 'σφάλμα'], empty: ['warn', 'χωρίς προϊόντα'] };
async function loadShops() {
  state.shops = await api('/api/shops');
  $('#shopTable tbody').innerHTML = state.shops.map(s => {
    const sc = SCAN_STATUS[s.last_scan_status];
    return `<tr data-id="${s.id}">
    <td><b>${esc(s.name)}</b>${s.city ? `<br><small>${esc(s.city)}</small>` : ''}<br><small>${esc(s.source || '')}</small></td>
    <td><input data-f="listing_url" value="${esc(s.listing_url || '')}" style="width:100%;min-width:220px"></td>
    <td><input data-f="email" value="${esc(s.email || '')}" placeholder="email" style="min-width:170px"></td>
    <td>${s.last_scan_at ? fmtDay(s.last_scan_at) : '—'} ${sc ? `<span class="tag ${sc[0]}" title="${esc(s.last_scan_note || '')}">${sc[1]}</span>` : ''}</td>
    <td class="num">${s.deviations || ''}</td>
    <td><select data-f="status">${Object.entries(SHOP_STATUS).map(([k, v]) => `<option value="${k}" ${k === s.status ? 'selected' : ''}>${v}</option>`).join('')}</select></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">Δεν υπάρχουν καταστήματα.</td></tr>';
}
$('#shopTable').addEventListener('change', async e => {
  const tr = e.target.closest('tr[data-id]'), f = e.target.dataset.f;
  if (!tr || !f) return;
  await api('/api/shops', { method: 'POST', body: JSON.stringify({ id: +tr.dataset.id, [f]: e.target.value.trim() }) });
  e.target.style.outline = '2px solid #1e8e3e'; setTimeout(() => (e.target.style.outline = ''), 800);
});

export function parseCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === ',' && !q) { cells.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    cells.push(cur.trim());
    rows.push(cells);
  }
  return rows;
}
$('#shopImport').addEventListener('click', async () => {
  const rows = parseCsv($('#shopCsv').value).filter(r => r[0] && !/^κατάστημα$/i.test(r[0]) && /^https?:/.test(r[2] || ''));
  const shops = rows.map(([name, city, site_url, listing_url, email, source, confidence]) => ({ name, city, site_url, listing_url: listing_url || site_url, email, source, confidence, status: 'pending' }));
  if (!shops.length) return ($('#shopImportMsg').textContent = 'Δεν βρέθηκαν έγκυρες γραμμές');
  const r = await api('/api/shops', { method: 'POST', body: JSON.stringify(shops) });
  $('#shopImportMsg').textContent = `Προστέθηκαν ${r.filter(x => !x.existed).length}, υπήρχαν ήδη ${r.filter(x => x.existed).length}`;
  $('#shopCsv').value = '';
  loadShops();
});

// ── Τιμοκατάλογος ──
async function loadProducts() {
  state.products = await api('/api/products');
  $('#prodTable tbody').innerHTML = state.products.map(p => `<tr><td>${esc(p.code)}</td>
    <td>${p.orient_url ? `<a href="${esc(p.orient_url)}" target="_blank" rel="noopener">${esc(p.name)}</a>` : esc(p.name)}</td>
    <td><small>${esc(p.category)}</small></td><td class="num">${formatEuro(p.retail_cents)}</td><td class="num">${p.listings || ''}</td>
    <td class="num ${p.min_price && p.min_price < p.retail_cents ? 'diff' : ''}">${p.min_price ? formatEuro(p.min_price) : ''}</td></tr>`).join('');
}

// Ανασύνθεση γραμμών από PDF με διατήρηση στηλών (όπως pdftotext -layout)
async function pdfToLayoutText(buf) {
  const pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter(i => i.str.trim());
    const cw = items.reduce((s, i) => s + i.width, 0) / Math.max(1, items.reduce((s, i) => s + i.str.length, 0)) || 5;
    // Ομαδοποίηση σε γραμμές: στοιχεία με σχεδόν ίδιο ύψος (y) ανήκουν στην ίδια γραμμή
    const sorted = [...items].sort((a, b) => b.transform[5] - a.transform[5]);
    const lines = new Map();
    let curY = null;
    for (const it of sorted) {
      const y = it.transform[5];
      if (curY == null || Math.abs(y - curY) > Math.max(2.5, (it.height || 8) * 0.45)) { curY = y; lines.set(curY, []); }
      lines.get(curY).push(it);
    }
    for (const y of [...lines.keys()].sort((a, b) => b - a)) {
      let s = '', lastEnd = null;
      for (const it of lines.get(y).sort((a, b) => a.transform[4] - b.transform[4])) {
        const x = it.transform[4];
        const col = Math.round(x / cw);
        // Μεγάλο κενό ανάμεσα σε κείμενα = αλλαγή στήλης → τουλάχιστον 2 κενά
        const pad = lastEnd == null ? col : Math.max(col - s.length, x - lastEnd > cw * 1.2 ? 2 : 1);
        s += ' '.repeat(Math.max(0, pad)) + it.str;
        lastEnd = x + it.width;
      }
      out.push(s);
    }
  }
  return out.join('\n');
}

$('#plFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  $('#plPreview').innerHTML = 'Ανάγνωση…';
  try {
    let products;
    if (/\.pdf$/i.test(file.name)) products = parsePriceList(await pdfToLayoutText(await file.arrayBuffer()));
    else {
      const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
      const wb = XLSX.read(await file.arrayBuffer());
      products = wb.SheetNames.flatMap(n => parsePriceRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false })));
    }
    if (!products.length) throw new Error('Δεν αναγνωρίστηκαν προϊόντα στο αρχείο.');
    const old = Object.fromEntries(state.products.map(p => [p.code, p.retail_cents]));
    const changed = products.filter(p => old[p.code] !== undefined && old[p.code] !== p.retailCents);
    const added = products.filter(p => old[p.code] === undefined);
    const removed = state.products.filter(p => !products.some(x => x.code === p.code));
    $('#plPreview').innerHTML = `<p>Βρέθηκαν <b>${products.length}</b> προϊόντα. Αλλαγές τιμής: ${changed.length}, νέα: ${added.length}, αφαιρούνται: ${removed.length}.</p>
      ${changed.slice(0, 20).map(p => `<div>${esc(p.code)} ${esc(p.name)}: ${formatEuro(old[p.code])} → <b>${formatEuro(p.retailCents)}</b></div>`).join('')}
      <button id="plApply">Εφαρμογή</button>`;
    $('#plApply').onclick = async () => {
      await api('/api/products/import', { method: 'POST', body: JSON.stringify({ products }) });
      $('#plPreview').innerHTML = '✔ Ο τιμοκατάλογος ενημερώθηκε.';
      loadProducts(); loadDeviations();
    };
  } catch (err) { $('#plPreview').innerHTML = `<span class="error">${esc(err.message)}</span>`; }
});

// ── Ρυθμίσεις ──
async function loadSettings() {
  state.settings = await api('/api/settings');
  $('#tplSubject').value = state.settings.templateSubject;
  $('#tplBody').value = state.settings.templateBody;
  $('#tplSig').value = state.settings.signature;
  const runs = await api('/api/runs');
  $('#runs').innerHTML = runs.map(r => {
    const s = r.summary_json ? JSON.parse(r.summary_json) : null;
    return `<div>${fmtDay(r.day)}: ${s ? `${s.new} νέες, ${s.ongoing} συνεχίζονται, ${s.fixed} διορθώθηκαν${s.notScanned?.length ? `, δεν ελέγχθηκαν: ${s.notScanned.map(n => esc(n.name)).join(', ')}` : ''}` : '<span class="muted">σε εξέλιξη ή διακόπηκε</span>'}</div>`;
  }).join('') || '<span class="muted">Δεν έχει γίνει ακόμα έλεγχος.</span>';
}
$('#tplSave').addEventListener('click', async () => {
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ templateSubject: $('#tplSubject').value, templateBody: $('#tplBody').value, signature: $('#tplSig').value }) });
  $('#tplMsg').textContent = '✔ Αποθηκεύτηκε';
  setTimeout(() => ($('#tplMsg').textContent = ''), 2000);
});

api('/api/me').then(showApp).catch(() => showLogin());
