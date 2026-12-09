import { formatEuro } from './shared/price.mjs';
import { parsePriceList, parsePriceRows } from './shared/pricelist.mjs';

// ── Βοηθητικά ──
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = c => formatEuro(c);
const pct = v => `${String(Math.round(v * 10) / 10).replace('.', ',')}%`;
const day = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return dd ? `${dd}/${m}/${y}` : d; };
const time = iso => { if (!iso) return ''; const t = new Date(iso); return Number.isNaN(+t) ? '' : t.toLocaleString('el-GR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const ago = iso => {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'μόλις τώρα';
  if (m < 60) return `πριν ${m}′`;
  if (m < 1440) return `πριν ${Math.round(m / 60)} ώρ.`;
  return day(iso);
};
const SOURCE = { eshop: 'Eshop', skroutz: 'Skroutz', bestprice: 'BestPrice' };

const state = { summary: null, deviations: null, products: null, shops: null, settings: null, pollTimer: null };

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (res.status === 401 && path !== '/api/login') { showLogin(); throw new Error('Χρειάζεται είσοδος'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Σφάλμα ${res.status}`);
  return data;
}

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms);
}

// ── Είσοδος ──
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; setTimeout(() => $('#password').focus(), 50); }
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#loginError').textContent = '';
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('#password').value }) });
    $('#password').value = '';
    start();
  } catch (err) { $('#loginError').textContent = err.message; }
});

// ── Πλοήγηση ──
const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M12 3.5v6.5M12 14v6.5M3.5 12H10M14 12h6.5"/></svg>',
  deviations: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18M6 12h12M10 18h4"/></svg>',
  shops: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/></svg>',
  models: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l3 8h-7M13.5 5H16"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></svg>',
};
const TABS = [['home', '#/', 'Αρχική'], ['deviations', '#/deviations', 'Αποκλίσεις'], ['shops', '#/shops', 'Καταστήματα'], ['models', '#/models', 'Μοντέλα'], ['scan', '#/scan', 'Έλεγχος']];
function renderNav() {
  const html = TABS.map(([k, href, label]) => `<a href="${href}" data-route="${k}">${ICONS[k]}<span>${label}</span>${k === 'deviations' && state.summary?.deviations ? `<i class="navbadge">${state.summary.deviations}</i>` : ''}${k === 'scan' && state.summary?.activeScans ? '<i class="navbadge">•</i>' : ''}</a>`).join('');
  $('.tabbar').innerHTML = html;
  $('.sidenav').innerHTML = html;
  markActive();
}
function markActive() {
  const r = currentRoute()[0] || 'home';
  const map = { shop: 'shops', model: 'models', pending: 'home' };
  document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === (map[r] || r)));
}
const currentRoute = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);

const ROUTES = { '': viewHome, deviations: viewDeviations, shops: viewShops, shop: viewShop, models: viewModels, model: viewModel, scan: viewScan, pending: viewPending, settings: viewSettings };
async function route() {
  clearInterval(state.pollTimer);
  closeSheet();
  const [name = '', ...args] = currentRoute();
  const fn = ROUTES[name] || viewHome;
  markActive();
  const view = $('#view');
  try { await fn(view, ...args); }
  catch (e) { if (e.message !== 'Χρειάζεται είσοδος') view.innerHTML = `<div class="empty glass"><b>Δεν φορτώθηκε η οθόνη</b>${esc(e.message)}</div>`; }
  view.focus({ preventScroll: true });
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });

async function refreshSummary() {
  state.summary = await api('/api/summary');
  renderNav();
  return state.summary;
}

// ── Κοινά στοιχεία ──
function devRow(d, { showShop = true } = {}) {
  const gapPct = (d.retail_cents - d.price_cents) * 100 / d.retail_cents;
  const width = Math.min(100, Math.max(2, gapPct * 4)); // 25% → γεμάτη μπάρα
  const isNew = state.summary && d.below_since === state.summary.lastDay;
  return `<article class="row glass" tabindex="0" data-listing="${d.id}">
    <div><div class="row-title">ORIENT ${esc(d.product_name)}</div>
      <div class="row-sub">${showShop ? `${esc(d.shop_name)} · ` : ''}${esc(d.title)}</div></div>
    <div class="row-end"><div class="row-price">${eur(d.price_cents)}</div><div class="row-retail">λιανική ${eur(d.retail_cents)}</div></div>
    <div class="gap" title="${pct(gapPct)} κάτω από τη λιανική"><div class="gap-track"><div class="gap-fill" style="width:${width}%"></div></div><span class="gap-val">−${eur(d.retail_cents - d.price_cents)} · ${pct(gapPct)}</span></div>
    <div class="row-meta">${isNew ? '<span class="pill red"><i class="dot"></i>Νέα</span>' : `<span class="pill">από ${day(d.below_since)}</span>`}
      ${d.source !== 'eshop' ? `<span class="pill">${SOURCE[d.source] || esc(d.source)}</span>` : ''}
      ${d.in_stock === 0 ? '<span class="pill warn">Εκτός αποθέματος</span>' : ''}</div>
  </article>`;
}
function bindRows(root, list) {
  root.querySelectorAll('[data-listing]').forEach(el => {
    const open = () => openListing(list.find(x => x.id === +el.dataset.listing));
    el.addEventListener('click', open);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
  });
}
const empty = (title, text) => `<div class="empty glass"><b>${title}</b>${text}</div>`;

function chartSvg(points, retail, { w = 560, h = 190 } = {}) {
  if (!points.length) return '<p class="muted">Δεν υπάρχει ακόμα ιστορικό τιμών.</p>';
  const P = { l: 8, r: 70, t: 14, b: 24 };
  const vals = points.map(p => p.v).concat(retail);
  const min = Math.min(...vals) * 0.96, max = Math.max(...vals) * 1.03;
  const X = i => P.l + (points.length < 2 ? (w - P.l - P.r) / 2 : i * (w - P.l - P.r) / (points.length - 1));
  const Y = v => P.t + (1 - (v - min) / (max - min || 1)) * (h - P.t - P.b);
  const line = points.map((p, i) => `${X(i)},${Y(p.v)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Ιστορικό τιμών">
    <line x1="${P.l}" x2="${w - P.r}" y1="${Y(retail)}" y2="${Y(retail)}" stroke="#4ade80" stroke-dasharray="5 5" stroke-width="1.5"/>
    <text x="${w - P.r + 6}" y="${Y(retail) + 4}" fill="#4ade80">λιανική</text>
    <polyline fill="none" stroke="#ef3b42" stroke-width="2.5" stroke-linejoin="round" points="${line}"/>
    ${points.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.v)}" r="3.5" fill="#ef3b42"><title>${day(p.d)}: ${eur(p.v)}</title></circle>`).join('')}
    <text x="${w - P.r + 6}" y="${Y(points.at(-1).v) + 4}" fill="#f2f2f2">${eur(points.at(-1).v)}</text>
    <text x="${P.l}" y="${h - 6}">${day(points[0].d)}</text>
    ${points.length > 1 ? `<text x="${w - P.r}" y="${h - 6}" text-anchor="end">${day(points.at(-1).d)}</text>` : ''}
  </svg>`;
}

// ── Φύλλο λεπτομερειών προϊόντος σε κατάστημα ──
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; $('.sheet-x').focus(); }
function closeSheet() { $('#sheet').hidden = true; }
$('#sheet').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

async function openListing(d) {
  if (!d) return;
  openSheet('<p class="muted">Φόρτωση…</p>');
  const [hist, settings] = await Promise.all([api(`/api/history/${d.id}`), getSettings()]);
  const gap = d.retail_cents - d.price_cents;
  const below = gap > 0;
  openSheet(`<div class="detail-head">
      <span class="muted">${esc(d.shop_name)}${d.source !== 'eshop' ? ` · ${SOURCE[d.source]}` : ''}</span>
      <h2 id="sheetTitle">ORIENT ${esc(d.product_name)}</h2>
      <span class="muted" style="font-size:14px">${esc(d.title)}</span>
    </div>
    <div class="price-pair"><span class="big" style="color:${below ? 'var(--red-hi)' : 'var(--text)'}">${eur(d.price_cents)}</span>
      <span class="muted">προτεινόμενη λιανική ${eur(d.retail_cents)}</span></div>
    ${below ? `<span class="pill red">−${eur(gap)} · ${pct(gap * 100 / d.retail_cents)} κάτω από τη λιανική</span>` : '<span class="pill ok">Στη λιανική ή πάνω</span>'}
    ${chartSvg(hist.map(h => ({ d: h.day, v: h.price_cents })), d.retail_cents)}
    <dl class="kv"><dt>Κωδικός</dt><dd>${esc(d.product_code)}</dd><dt>Πρώτη φορά</dt><dd>${day(d.first_seen)}</dd><dt>Τελευταίος έλεγχος</dt><dd>${day(d.last_seen)}</dd>
      ${d.shop_email ? `<dt>Email</dt><dd>${esc(d.shop_email)}</dd>` : ''}</dl>
    <div class="actions">
      <a class="btn btn-red" href="${esc(mailUrl(d, settings))}" target="_blank" rel="noopener">Email στο κατάστημα</a>
      <a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Άνοιγμα στο eshop</a>
      <a class="btn" href="#/model/${encodeURIComponent(d.product_code)}">Όλες οι τιμές του μοντέλου</a>
    </div>
    ${d.shop_email ? '' : '<p class="muted" style="font-size:13px;margin-top:10px">Δεν υπάρχει email για το κατάστημα. Προσθέστε το από «Καταστήματα».</p>'}`);
}

async function getSettings() { if (!state.settings) state.settings = await api('/api/settings'); return state.settings; }
function fillTemplate(t, d) {
  return t.replaceAll('{κατάστημα}', d.shop_name || '').replaceAll('{προϊόν}', `ORIENT ${d.product_name}`)
    .replaceAll('{link}', d.url).replaceAll('{τιμή_καταστήματος}', eur(d.price_cents)).replaceAll('{προτεινόμενη_λιανική}', eur(d.retail_cents));
}
function mailUrl(d, s) {
  const u = new URL('https://mail.google.com/mail/');
  u.searchParams.set('view', 'cm'); u.searchParams.set('fs', '1');
  if (d.shop_email) u.searchParams.set('to', d.shop_email);
  u.searchParams.set('su', fillTemplate(s.templateSubject, d));
  u.searchParams.set('body', fillTemplate(s.templateBody, d) + (s.signature ? `\n${s.signature}` : ''));
  return u.toString();
}

// ── Αρχική ──
async function viewHome(v) {
  const s = await refreshSummary();
  const scanning = s.activeScans > 0;
  const last = s.lastRun;
  v.innerHTML = `<section class="hero">
      <button class="wheel ${scanning ? 'spinning' : ''}" id="wheel" aria-label="${scanning ? 'Έλεγχος σε εξέλιξη' : 'Έλεγχος όλων τώρα'}">
        <svg viewBox="0 0 260 260" aria-hidden="true">
          <g class="spokes">${Array.from({ length: 18 }, (_, i) => `<line x1="130" y1="130" x2="${130 + 104 * Math.cos(i * Math.PI / 9)}" y2="${130 + 104 * Math.sin(i * Math.PI / 9)}"/>`).join('')}</g>
          <circle class="rim" cx="130" cy="130" r="112"/>
          <circle class="hub" cx="130" cy="130" r="74"/>
        </svg>
        <div class="wheel-label"><strong>${s.deviations}</strong><span>${s.deviations === 1 ? 'απόκλιση' : 'αποκλίσεις'}</span><em>${scanning ? 'Έλεγχος σε εξέλιξη' : 'Πάτα για έλεγχο'}</em></div>
      </button>
      <div class="hero-side">
        <h1>${s.deviations ? `${s.deviations} τιμές κάτω από τη λιανική` : 'Όλες οι τιμές είναι εντάξει'}</h1>
        <p>${last ? `Τελευταίος έλεγχος ${time(last.finished_at)}${last.label ? ` · ${esc(last.label)}` : ''}.` : 'Δεν έχει γίνει ακόμα έλεγχος.'} Ελέγχονται ${s.shops} καταστήματα και ${s.products} μοντέλα.</p>
        <div class="facts">
          <a class="fact glass" href="#/deviations?new=1"><b>${s.newToday}</b><span>νέες</span></a>
          <a class="fact glass good" href="#/deviations"><b>${s.fixed}</b><span>διορθώθηκαν</span></a>
          <a class="fact glass ${s.pending ? 'attn' : ''}" href="#/pending"><b>${s.pending}</b><span>προς έλεγχο</span></a>
        </div>
        ${s.pending ? `<a class="btn btn-block" href="#/pending">Επιβεβαίωσε ${s.pending} προϊόντα που δεν αναγνωρίστηκαν σίγουρα</a>` : ''}
      </div>
    </section>
    ${s.top.length ? `<h2 class="section-title">Μεγαλύτερες αποκλίσεις <a href="#/deviations">Όλες</a></h2><div class="list" id="top">${s.top.map(d => devRow(d)).join('')}</div>` : ''}
    ${s.byShop.length ? `<h2 class="section-title">Ανά κατάστημα <a href="#/shops">Όλα</a></h2><div class="list">${s.byShop.map(([n, c]) => `<a class="row glass" href="#/shops?q=${encodeURIComponent(n)}"><div class="row-title">${esc(n)}</div><div class="row-end"><span class="pill red">${c}</span></div></a>`).join('')}</div>` : ''}`;
  bindRows(v, s.top);
  $('#wheel').addEventListener('click', () => (scanning ? (location.hash = '#/scan') : requestScan({ kind: 'all' })));
  if (scanning) state.pollTimer = setInterval(async () => { const n = await api('/api/summary'); if (!n.activeScans) route(); }, 20000);
}

// ── Αποκλίσεις ──
async function viewDeviations(v) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const [devs] = await Promise.all([api('/api/deviations'), state.summary || refreshSummary()]);
  state.deviations = devs;
  const shops = [...new Set(devs.map(d => d.shop_name))].sort((a, b) => a.localeCompare(b, 'el'));
  const cats = [...new Set(devs.map(d => (d.category || '').split(' / ')[0]).filter(Boolean))].sort();
  const f = { q: '', shop: params.get('shop') || '', cat: '', only: params.get('new') ? 'new' : '', sort: 'pct' };
  v.innerHTML = `<div class="page-head"><div><h1>Αποκλίσεις</h1><p id="devCount"></p></div></div>
    <input class="search" id="q" type="search" placeholder="Αναζήτηση μοντέλου ή καταστήματος">
    <div class="chips" id="onlyChips">
      <button class="chip" data-only="">Όλες</button><button class="chip" data-only="new">Νέες</button>
      <button class="chip" data-only="eshop">Eshop</button><button class="chip" data-only="market">Skroutz / BestPrice</button>
    </div>
    <div class="toolbar">
      <select id="fShop"><option value="">Όλα τα καταστήματα</option>${shops.map(x => `<option ${x === f.shop ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <select id="fCat"><option value="">Όλες οι κατηγορίες</option>${cats.map(x => `<option>${esc(x)}</option>`).join('')}</select>
      <select id="fSort"><option value="pct">Μεγαλύτερη διαφορά %</option><option value="eur">Μεγαλύτερη διαφορά €</option><option value="new">Πιο πρόσφατες</option><option value="shop">Κατάστημα</option></select>
    </div>
    <div class="list" id="devList"></div>`;
  const draw = () => {
    let list = devs.filter(d => (!f.q || `${d.product_name} ${d.title} ${d.shop_name}`.toLowerCase().includes(f.q)) &&
      (!f.shop || d.shop_name === f.shop) && (!f.cat || (d.category || '').startsWith(f.cat)) &&
      (f.only !== 'new' || d.below_since === state.summary?.lastDay) && (f.only !== 'eshop' || d.source === 'eshop') && (f.only !== 'market' || d.source !== 'eshop'));
    const sorters = { pct: (a, b) => b.diff_pct - a.diff_pct, eur: (a, b) => b.diff_cents - a.diff_cents, new: (a, b) => String(b.below_since).localeCompare(String(a.below_since)), shop: (a, b) => a.shop_name.localeCompare(b.shop_name, 'el') };
    list.sort(sorters[f.sort]);
    $('#devCount').textContent = `${list.length} από ${devs.length}`;
    document.querySelectorAll('#onlyChips .chip').forEach(c => c.classList.toggle('on', c.dataset.only === f.only));
    $('#devList').innerHTML = list.map(d => devRow(d)).join('') || empty('Καμία απόκλιση', devs.length ? 'Δεν ταιριάζει κάτι με τα φίλτρα.' : 'Όλα τα καταστήματα πουλάνε στη λιανική ή πάνω.');
    bindRows($('#devList'), list);
  };
  $('#q').addEventListener('input', e => { f.q = e.target.value.toLowerCase(); draw(); });
  $('#onlyChips').addEventListener('click', e => { const c = e.target.closest('[data-only]'); if (c) { f.only = c.dataset.only; draw(); } });
  $('#fShop').addEventListener('change', e => { f.shop = e.target.value; draw(); });
  $('#fCat').addEventListener('change', e => { f.cat = e.target.value; draw(); });
  $('#fSort').addEventListener('change', e => { f.sort = e.target.value; draw(); });
  draw();
}

// ── Καταστήματα ──
const SHOP_STATUS = { approved: ['ok', 'Ενεργό'], pending: ['warn', 'Προς έγκριση'], rejected: ['', 'Εκτός ελέγχου'] };
const SCAN_STATUS = { ok: ['ok', 'Ελέγχθηκε'], partial: ['warn', 'Μερικός έλεγχος'], blocked: ['warn', 'Μπλοκαρίστηκε'], error: ['red', 'Σφάλμα'], empty: ['warn', 'Χωρίς προϊόντα'] };
async function viewShops(v) {
  const q0 = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  const shops = state.shops = await api('/api/shops');
  v.innerHTML = `<div class="page-head"><div><h1>Καταστήματα</h1><p>${shops.filter(s => s.status === 'approved').length} ενεργά από ${shops.length}</p></div>
      <a class="btn btn-sm" href="#/settings">Προσθήκη</a></div>
    <input class="search" id="q" type="search" placeholder="Αναζήτηση καταστήματος" value="${esc(q0)}">
    <div class="list" id="shopList"></div>`;
  const draw = q => {
    const list = shops.filter(s => !q || `${s.name} ${s.city || ''}`.toLowerCase().includes(q.toLowerCase()));
    $('#shopList').innerHTML = list.map(s => {
      const st = SHOP_STATUS[s.status] || ['', s.status], sc = SCAN_STATUS[s.last_scan_status];
      return `<a class="row glass" href="#/shop/${s.id}"><div><div class="row-title">${esc(s.name)}</div>
        <div class="row-sub">${esc([s.city, s.site_url?.replace(/^https?:\/\/(www\.)?/, '')].filter(Boolean).join(' · '))}</div></div>
        <div class="row-end">${s.deviations ? `<div class="row-price" style="color:var(--red-hi)">${s.deviations}</div><div class="row-retail">αποκλίσεις</div>` : '<div class="row-retail">καμία απόκλιση</div>'}</div>
        <div class="row-meta"><span class="pill ${st[0]}">${st[1]}</span>${sc ? `<span class="pill ${sc[0]}" title="${esc(s.last_scan_note || '')}">${sc[1]} ${day(s.last_scan_at)}</span>` : ''}${s.email ? '' : '<span class="pill">Χωρίς email</span>'}</div></a>`;
    }).join('') || empty('Κανένα κατάστημα', 'Προσθέστε καταστήματα από τις Ρυθμίσεις.');
  };
  $('#q').addEventListener('input', e => draw(e.target.value));
  draw(q0);
}

async function viewShop(v, id) {
  const { shop, listings } = await api(`/api/shops/${+id}`);
  const below = listings.filter(l => l.price_cents < l.retail_cents);
  const sc = SCAN_STATUS[shop.last_scan_status];
  v.innerHTML = `<a class="back" href="#/shops">‹ Καταστήματα</a>
    <div class="page-head"><div><h1>${esc(shop.name)}</h1><p>${esc(shop.city || '')} ${sc ? `· ${sc[1]} ${day(shop.last_scan_at)}` : ''}${shop.last_scan_note ? ` · ${esc(shop.last_scan_note)}` : ''}</p></div>
      ${shop.status === 'approved' ? `<button class="btn btn-red btn-sm" id="scanShop">Έλεγχος καταστήματος</button>` : ''}</div>
    <div class="facts"><div class="fact glass"><b>${listings.length}</b><span>μοντέλα Orient</span></div>
      <div class="fact glass"><b style="color:${below.length ? 'var(--red-hi)' : 'var(--ok)'}">${below.length}</b><span>κάτω από λιανική</span></div>
      <a class="fact glass" href="${esc(shop.site_url || shop.listing_url || '#')}" target="_blank" rel="noopener"><b>↗</b><span>eshop</span></a></div>
    ${below.length ? `<h2 class="section-title">Κάτω από τη λιανική</h2><div class="list" id="belowList">${below.map(d => devRow(d, { showShop: false })).join('')}</div>` : ''}
    <h2 class="section-title">Ρυθμίσεις καταστήματος</h2>
    <form class="card glass" id="shopForm"><div class="form-grid">
      <div><label for="sEmail">Email επικοινωνίας</label><input id="sEmail" name="email" type="email" value="${esc(shop.email || '')}" placeholder="info@…"></div>
      <div><label for="sStatus">Κατάσταση</label><select id="sStatus" name="status">${Object.entries(SHOP_STATUS).map(([k, [, t]]) => `<option value="${k}" ${k === shop.status ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div style="grid-column:1/-1"><label for="sUrl">Σελίδα με τα Orient στο eshop</label><input id="sUrl" name="listing_url" type="url" value="${esc(shop.listing_url || '')}"></div>
    </div><div class="actions"><button class="btn">Αποθήκευση</button></div></form>
    <h2 class="section-title">Όλα τα μοντέλα στο κατάστημα</h2>
    <div class="list" id="allList">${listings.map(d => devRow(d, { showShop: false })).join('') || empty('Δεν βρέθηκαν μοντέλα', 'Τρέξτε έλεγχο για το κατάστημα.')}</div>`;
  bindRows(v, listings);
  $('#scanShop')?.addEventListener('click', () => requestScan({ kind: 'shop', target: shop.id }));
  $('#shopForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    await api('/api/shops', { method: 'POST', body: JSON.stringify({ id: shop.id, ...fd }) });
    toast('Αποθηκεύτηκε');
    route();
  });
}

// ── Μοντέλα ──
async function viewModels(v) {
  const products = state.products = await api('/api/products');
  const cats = [...new Set(products.map(p => (p.category || '').split(' / ')[0]).filter(Boolean))];
  let cat = '', q = '';
  v.innerHTML = `<div class="page-head"><div><h1>Μοντέλα</h1><p>${products.length} ποδήλατα του τιμοκαταλόγου</p></div></div>
    <input class="search" id="q" type="search" placeholder="Αναζήτηση μοντέλου ή κωδικού">
    <div class="chips" id="catChips"><button class="chip on" data-cat="">Όλα</button>${cats.map(c => `<button class="chip" data-cat="${esc(c)}">${esc(c.charAt(0) + c.slice(1).toLowerCase())}</button>`).join('')}</div>
    <div class="list" id="modelList"></div>`;
  const draw = () => {
    const list = products.filter(p => (!cat || (p.category || '').startsWith(cat)) && (!q || `${p.name} ${p.code}`.toLowerCase().includes(q)));
    $('#modelList').innerHTML = list.map(p => {
      const below = p.min_price && p.min_price < p.retail_cents;
      return `<a class="row glass" href="#/model/${encodeURIComponent(p.code)}"><div><div class="row-title">ORIENT ${esc(p.name)}</div><div class="row-sub">${esc(p.code)} · ${esc(p.category)}</div></div>
        <div class="row-end"><div class="row-price">${eur(p.retail_cents)}</div><div class="row-retail">λιανική</div></div>
        <div class="row-meta">${p.listings ? `<span class="pill">σε ${p.listings} ${p.listings === 1 ? 'eshop' : 'eshop'}</span>` : '<span class="pill">δεν βρέθηκε σε eshop</span>'}
        ${p.min_price ? `<span class="pill ${below ? 'red' : 'ok'}">χαμηλότερη ${eur(p.min_price)}</span>` : ''}</div></a>`;
    }).join('') || empty('Κανένα μοντέλο', 'Δοκιμάστε άλλη αναζήτηση.');
  };
  $('#q').addEventListener('input', e => { q = e.target.value.toLowerCase(); draw(); });
  $('#catChips').addEventListener('click', e => { const c = e.target.closest('[data-cat]'); if (!c) return; cat = c.dataset.cat; document.querySelectorAll('#catChips .chip').forEach(x => x.classList.toggle('on', x === c)); draw(); });
  draw();
}

async function viewModel(v, code) {
  const { product: p, listings, history } = await api(`/api/products/${encodeURIComponent(code)}`);
  const below = listings.filter(l => l.price_cents < l.retail_cents);
  v.innerHTML = `<a class="back" href="#/models">‹ Μοντέλα</a>
    <div class="page-head"><div><h1>ORIENT ${esc(p.name)}</h1><p>${esc(p.code)} · ${esc(p.category)}</p></div>
      <button class="btn btn-red btn-sm" id="scanModel">Έλεγχος μοντέλου</button></div>
    <div class="facts"><div class="fact glass"><b>${eur(p.retail_cents)}</b><span>λιανική</span></div>
      <div class="fact glass"><b>${listings.length}</b><span>eshop</span></div>
      <div class="fact glass"><b style="color:${below.length ? 'var(--red-hi)' : 'var(--ok)'}">${below.length}</b><span>κάτω από λιανική</span></div></div>
    <div class="card glass"><h3>Χαμηλότερη τιμή ανά ημέρα</h3>${chartSvg(history.map(h => ({ d: h.day, v: h.min_price })), p.retail_cents)}</div>
    <h2 class="section-title">Τιμές ανά κατάστημα</h2>
    <div class="list">${listings.map(d => devRow(d)).join('') || empty('Δεν βρέθηκε σε κανένα eshop', 'Μπορεί να μην πωλείται online ή να γράφεται διαφορετικά. Δείτε και τα «Προς έλεγχο».')}</div>
    ${p.orient_url ? `<div class="actions"><a class="btn" href="${esc(p.orient_url)}" target="_blank" rel="noopener">Σελίδα στο orient-bikes.gr</a></div>` : ''}`;
  bindRows(v, listings);
  $('#scanModel').addEventListener('click', () => requestScan({ kind: 'model', target: p.code }));
}

// ── Έλεγχος ──
async function requestScan(req) {
  try {
    const r = await api('/api/scans', { method: 'POST', body: JSON.stringify(req) });
    toast(r.existed ? 'Αυτός ο έλεγχος είναι ήδη στη σειρά.' : 'Ο έλεγχος μπήκε στη σειρά. Ξεκινά σε 10–30 λεπτά.', 4500);
    if (currentRoute()[0] !== 'scan') location.hash = '#/scan'; else route();
  } catch (e) { toast(e.message); }
}

const RUN_STATUS = { queued: ['warn live', 'Σε αναμονή'], running: ['red live', 'Σε εξέλιξη'], done: ['ok', 'Ολοκληρώθηκε'], failed: ['red', 'Απέτυχε'] };
function runCard(r) {
  const [cls, label] = RUN_STATUS[r.status] || ['', r.status];
  const s = r.summary;
  const steps = (r.progress || []).map(p => {
    const sc = SCAN_STATUS[p.status];
    return `<li><span>${esc(p.name)}</span><span>${p.status === 'ok' ? `${p.items} μοντέλα${p.below ? ` · <b style="color:var(--red-hi)">${p.below} κάτω</b>` : ''}` : `${sc ? sc[1] : esc(p.status)}${p.note ? ` · ${esc(p.note)}` : ''}`}</span></li>`;
  }).join('');
  const when = r.status === 'queued' ? `ζητήθηκε ${ago(r.requested_at)}` : r.status === 'running' ? `ξεκίνησε ${ago(r.started_at)}` : time(r.finished_at || r.started_at);
  return `<article class="run glass"><div class="run-head"><div><b>${esc(r.label || (r.kind === 'all' ? 'Όλα τα καταστήματα' : r.target))}</b>
      <small>${r.trigger === 'manual' ? 'Χειροκίνητος' : 'Νυχτερινός'} · ${when}</small></div>
      <span class="pill ${cls}"><i class="dot"></i>${label}</span></div>
    ${s && r.status === 'done' ? `<p class="muted" style="margin:8px 0 0;font-size:14px">${s.new} νέες · ${s.ongoing} συνεχίζονται · ${s.fixed} διορθώθηκαν${s.notScanned?.length ? ` · δεν ελέγχθηκαν: ${s.notScanned.map(n => esc(n.name)).join(', ')}` : ''}</p>` : ''}
    ${s?.error ? `<p class="error">${esc(s.error)}</p>` : ''}
    ${steps ? `<ul class="run-steps">${steps}</ul>` : ''}
  </article>`;
}

async function viewScan(v) {
  const [runs, shops, products] = await Promise.all([api('/api/scans'), state.shops || api('/api/shops'), state.products || api('/api/products')]);
  state.shops = shops; state.products = products;
  const active = runs.filter(r => r.status === 'queued' || r.status === 'running');
  const done = runs.filter(r => !active.includes(r));
  const approved = shops.filter(s => s.status === 'approved');
  v.innerHTML = `<div class="page-head"><div><h1>Έλεγχος</h1><p>Κάθε νύχτα γίνεται αυτόματα πλήρης έλεγχος.</p></div></div>
    <div class="scan-options">
      <div class="scan-opt glass"><h3>Όλα τα καταστήματα</h3><p>${approved.length} eshop, και Skroutz / BestPrice.</p><button class="btn btn-red" data-scan="all">Έλεγχος όλων</button></div>
      <div class="scan-opt glass"><h3>Ένα κατάστημα</h3><select id="pickShop" aria-label="Κατάστημα">${approved.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select><button class="btn" data-scan="shop">Έλεγχος καταστήματος</button></div>
      <div class="scan-opt glass"><h3>Ένα μοντέλο</h3><input id="pickModel" list="modelOptions" placeholder="π.χ. ROOKIE 16 ή 151521" aria-label="Μοντέλο">
        <datalist id="modelOptions">${products.map(p => `<option value="${esc(p.code)} · ${esc(p.name)}"></option>`).join('')}</datalist>
        <button class="btn" data-scan="model">Έλεγχος μοντέλου</button></div>
    </div>
    <p class="note glass">Ο έλεγχος τρέχει στο GitHub, που κοιτάζει κάθε 10 λεπτά για νέα αιτήματα. Μετά το πάτημα ξεκινά συνήθως σε 10–30 λεπτά. Ένα κατάστημα παίρνει 1–5 λεπτά, όλα μαζί έως μία ώρα. Μπορείτε να κλείσετε την εφαρμογή στο μεταξύ.</p>
    ${active.length ? `<h2 class="section-title">Τώρα</h2><div class="list">${active.map(runCard).join('')}</div>` : ''}
    <h2 class="section-title">Ιστορικό ελέγχων</h2>
    <div class="list">${done.map(runCard).join('') || empty('Δεν έχει γίνει ακόμα έλεγχος', 'Πατήστε «Έλεγχος όλων» για να ξεκινήσει ο πρώτος.')}</div>`;
  v.querySelectorAll('[data-scan]').forEach(b => b.addEventListener('click', () => {
    const kind = b.dataset.scan;
    if (kind === 'all') return requestScan({ kind });
    if (kind === 'shop') return requestScan({ kind, target: $('#pickShop').value });
    const val = $('#pickModel').value.trim();
    const code = (val.match(/\b\d{6}\b/) || [])[0] || products.find(p => p.name.toLowerCase().includes(val.toLowerCase()))?.code;
    if (!code) return toast('Διαλέξτε μοντέλο από τη λίστα.');
    requestScan({ kind, target: code });
  }));
  if (active.length) state.pollTimer = setInterval(async () => {
    const fresh = await api('/api/scans');
    const key = r => `${r.id}:${r.status}:${(r.progress || []).length}`;
    if (fresh.map(key).join() !== runs.map(key).join()) { refreshSummary(); route(); }
  }, 15000);
}

// ── Προς έλεγχο ──
async function viewPending(v) {
  const [rows, products] = await Promise.all([api('/api/pending'), state.products || api('/api/products')]);
  state.products = products;
  v.innerHTML = `<a class="back" href="#/">‹ Αρχική</a><div class="page-head"><div><h1>Προς έλεγχο</h1>
    <p>Η εφαρμογή δεν είναι σίγουρη σε ποιο μοντέλο αντιστοιχούν. Διαλέξτε το σωστό. Η επιλογή μένει για πάντα.</p></div></div>
    <div class="list" id="pendList">${rows.map(r => `<article class="card glass" data-id="${r.id}">
      <div class="row-sub" style="margin-bottom:4px">${esc(r.shop_name)}</div>
      <a href="${esc(r.url)}" target="_blank" rel="noopener" class="row-title" style="text-decoration:none">${esc(r.title)} ↗</a>
      <div class="row-price" style="margin:6px 0 10px">${eur(r.price_cents)}</div>
      <select aria-label="Μοντέλο">${r.product_code ? '' : '<option value="">Διαλέξτε μοντέλο</option>'}${products.map(p => `<option value="${p.code}" ${p.code === r.product_code ? 'selected' : ''}>${esc(p.name)} · ${eur(p.retail_cents)}</option>`).join('')}</select>
      <div class="actions"><button class="btn btn-red btn-sm" data-ok>Σωστό μοντέλο</button><button class="btn btn-sm" data-no>Δεν είναι του τιμοκαταλόγου</button></div>
    </article>`).join('') || empty('Όλα επιβεβαιώθηκαν', 'Δεν υπάρχει τίποτα προς έλεγχο.')}</div>`;
  $('#pendList').addEventListener('click', async e => {
    const card = e.target.closest('[data-id]');
    if (!card || !e.target.matches('[data-ok],[data-no]')) return;
    const code = e.target.matches('[data-ok]') ? $('select', card).value : null;
    if (e.target.matches('[data-ok]') && !code) return toast('Διαλέξτε μοντέλο');
    await api(`/api/listings/${card.dataset.id}/match`, { method: 'POST', body: JSON.stringify({ code }) });
    card.remove();
    toast(code ? 'Επιβεβαιώθηκε' : 'Εξαιρέθηκε');
    refreshSummary();
  });
}

// ── Ρυθμίσεις ──
async function viewSettings(v) {
  const s = state.settings = await api('/api/settings');
  v.innerHTML = `<div class="page-head"><div><h1>Ρυθμίσεις</h1></div><button class="btn btn-sm" id="logout">Έξοδος</button></div>
    <form class="card glass" id="tplForm"><h3>Email προς κατάστημα</h3>
      <p>Πεδία: {κατάστημα} {προϊόν} {link} {τιμή_καταστήματος} {προτεινόμενη_λιανική}. Κρατήστε το ενημερωτικό, χωρίς απαίτηση αλλαγής τιμής (ν. 3959/2011).</p>
      <label for="tplSubject">Θέμα</label><input id="tplSubject" value="${esc(s.templateSubject)}">
      <label for="tplBody">Κείμενο</label><textarea id="tplBody" rows="10">${esc(s.templateBody)}</textarea>
      <label for="tplSig">Υπογραφή</label><textarea id="tplSig" rows="3">${esc(s.signature)}</textarea>
      <div class="actions"><button class="btn btn-red">Αποθήκευση</button></div></form>
    <div class="card glass"><h3>Νέος τιμοκατάλογος</h3><p>Ανεβάστε το PDF ή το Excel της Orient. Οι προτεινόμενες λιανικές θα ενημερωθούν. Η χονδρική δεν αποθηκεύεται.</p>
      <input type="file" id="plFile" accept=".pdf,.xlsx,.xls,.csv"><div id="plPreview" style="margin-top:10px"></div></div>
    <div class="card glass"><h3>Προσθήκη καταστημάτων</h3><p>Επικολλήστε γραμμές: κατάστημα, πόλη, eshop, σελίδα Orient, email, πηγή, βεβαιότητα. Μπαίνουν ως «Προς έγκριση».</p>
      <textarea id="shopCsv" rows="5" placeholder="Bike Shop,Αθήνα,https://…,https://…/orient,info@…,Google,υψηλή"></textarea>
      <div class="actions"><button class="btn" id="shopImport">Προσθήκη</button></div></div>
    <div class="card glass"><h3>Εγκατάσταση εφαρμογής</h3><p>Στο κινητό: από το μενού του browser «Προσθήκη στην αρχική οθόνη». Στον υπολογιστή: το εικονίδιο εγκατάστασης στη γραμμή διευθύνσεων.</p>
      <div class="actions"><button class="btn" id="installBtn" ${deferredInstall ? '' : 'hidden'}>Εγκατάσταση</button></div></div>`;
  if (openAccess) $('#logout').remove();
  else $('#logout').addEventListener('click', async () => { await api('/api/logout'); showLogin(); });
  $('#tplForm').addEventListener('submit', async e => {
    e.preventDefault();
    state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ templateSubject: $('#tplSubject').value, templateBody: $('#tplBody').value, signature: $('#tplSig').value }) });
    toast('Αποθηκεύτηκε');
  });
  $('#installBtn').addEventListener('click', async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } });
  $('#shopImport').addEventListener('click', async () => {
    const rows = parseCsv($('#shopCsv').value).filter(r => r[0] && /^https?:/.test(r[2] || ''));
    if (!rows.length) return toast('Δεν βρέθηκαν έγκυρες γραμμές');
    const shops = rows.map(([name, city, site_url, listing_url, email, source, confidence]) => ({ name, city, site_url, listing_url: listing_url || site_url, email, source, confidence, status: 'pending' }));
    const r = await api('/api/shops', { method: 'POST', body: JSON.stringify(shops) });
    toast(`Προστέθηκαν ${r.filter(x => !x.existed).length}, υπήρχαν ήδη ${r.filter(x => x.existed).length}`);
    $('#shopCsv').value = '';
    state.shops = null;
  });
  $('#plFile').addEventListener('change', onPriceList);
}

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

async function onPriceList(e) {
  const file = e.target.files[0];
  if (!file) return;
  const box = $('#plPreview');
  box.textContent = 'Ανάγνωση…';
  try {
    let products;
    if (/\.pdf$/i.test(file.name)) products = parsePriceList(await pdfToLayoutText(await file.arrayBuffer()));
    else {
      const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
      const wb = XLSX.read(await file.arrayBuffer());
      products = wb.SheetNames.flatMap(n => parsePriceRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false })));
    }
    if (!products.length) throw new Error('Δεν αναγνωρίστηκαν προϊόντα στο αρχείο.');
    const current = await api('/api/products');
    const old = Object.fromEntries(current.map(p => [p.code, p.retail_cents]));
    const changed = products.filter(p => old[p.code] !== undefined && old[p.code] !== p.retailCents);
    const added = products.filter(p => old[p.code] === undefined);
    const removed = current.filter(p => !products.some(x => x.code === p.code));
    box.innerHTML = `<p>Βρέθηκαν <b>${products.length}</b> μοντέλα. Αλλαγές τιμής: ${changed.length}, νέα: ${added.length}, αφαιρούνται: ${removed.length}.</p>
      ${changed.slice(0, 30).map(p => `<div class="muted" style="font-size:14px">${esc(p.name)}: ${eur(old[p.code])} → <b style="color:var(--text)">${eur(p.retailCents)}</b></div>`).join('')}
      <div class="actions"><button class="btn btn-red" id="plApply">Εφαρμογή τιμοκαταλόγου</button></div>`;
    $('#plApply').onclick = async () => {
      await api('/api/products/import', { method: 'POST', body: JSON.stringify({ products }) });
      box.textContent = 'Ο τιμοκατάλογος ενημερώθηκε.';
      state.products = null;
      toast('Ο τιμοκατάλογος ενημερώθηκε');
    };
  } catch (err) { box.innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}

// ── Εγκατάσταση (PWA) ──
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const b = $('#installBtn'); if (b) b.hidden = false; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// ── Εκκίνηση ──
async function start() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  await refreshSummary();
  route();
}
let openAccess = false;
api('/api/me').then(me => { openAccess = !!me.open; return start(); }).catch(() => showLogin());
