// Πρωινό email προς τον χρήστη.
import { formatEuro } from '../shared/price.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATUS = { partial: 'ελέγχθηκε μερικώς', blocked: 'μπλοκαρίστηκε', error: 'σφάλμα', empty: 'δεν βρέθηκαν προϊόντα', not_run: 'δεν ελέγχθηκε' };

function rows(list) {
  return list.map(d => `<tr>
    <td style="padding:6px;border-bottom:1px solid #eee">${esc(d.shop_name)}</td>
    <td style="padding:6px;border-bottom:1px solid #eee"><a href="${esc(d.url)}">${esc(d.product_name)}</a><br><small style="color:#777">${esc(d.title)}</small></td>
    <td style="padding:6px;border-bottom:1px solid #eee;text-align:right"><b>${formatEuro(d.price_cents)}</b></td>
    <td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${formatEuro(d.retail_cents)}</td>
    <td style="padding:6px;border-bottom:1px solid #eee;text-align:right;color:#c0392b">−${formatEuro(d.diff_cents)} (${String(d.diff_pct).replace('.', ',')}%)</td>
  </tr>`).join('');
}

function table(title, list) {
  if (!list.length) return '';
  return `<h3 style="margin:24px 0 8px">${title} (${list.length})</h3>
  <table style="border-collapse:collapse;width:100%;font-size:14px"><tr style="background:#f4f4f4;text-align:left">
  <th style="padding:6px">Κατάστημα</th><th style="padding:6px">Προϊόν</th><th style="padding:6px;text-align:right">Τιμή</th>
  <th style="padding:6px;text-align:right">Προτ. λιανική</th><th style="padding:6px;text-align:right">Διαφορά</th></tr>${rows(list)}</table>`;
}

export function buildDigest(s) {
  const total = s.newDeviations.length + s.ongoing.length;
  const subject = total
    ? `Orient τιμές ${s.day}: ${total} αποκλίσεις (${s.newDeviations.length} νέες)`
    : `Orient τιμές ${s.day}: καμία απόκλιση`;
  const notScanned = s.notScanned.length
    ? `<h3 style="margin:24px 0 8px">Δεν ελέγχθηκαν (${s.notScanned.length})</h3><ul>${s.notScanned.map(n => `<li>${esc(n.name)}: ${esc(STATUS[n.status] || n.status)}${n.note ? ` (${esc(n.note)})` : ''}</li>`).join('')}</ul>` : '';
  const fixed = s.fixed.length
    ? `<h3 style="margin:24px 0 8px">Διορθώθηκαν (${s.fixed.length})</h3><ul>${s.fixed.map(f => `<li>${esc(f.shop_name || f.merchant)}: ${esc(f.product_name)}${f.gone ? ' (δεν εμφανίζεται πλέον)' : ` τώρα ${formatEuro(f.price_cents)}`}</li>`).join('')}</ul>` : '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:900px;color:#222">
  <h2 style="margin:0 0 4px">Έλεγχος τιμών Orient: ${esc(s.day)}</h2>
  <p style="margin:0;color:#555">Ελέγχθηκαν ${s.shopsScanned} καταστήματα. ${total ? `<b>${total}</b> προϊόντα κάτω από την προτεινόμενη λιανική.` : 'Δεν βρέθηκε καμία τιμή κάτω από την προτεινόμενη λιανική.'}</p>
  ${table('Νέες αποκλίσεις', s.newDeviations)}
  ${table('Συνεχίζονται', s.ongoing)}
  ${fixed}${notScanned}
  ${s.pendingCount ? `<p style="margin-top:24px">🔎 <b>${s.pendingCount}</b> προϊόντα περιμένουν επιβεβαίωση αντιστοίχισης στη σελίδα.</p>` : ''}
  <p style="margin-top:24px"><a href="${esc(s.dashboardUrl)}" style="background:#1f6feb;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Άνοιγμα σελίδας</a></p>
  </div>`;
  const text = [
    `Έλεγχος τιμών Orient ${s.day}`, `Αποκλίσεις: ${total} (νέες ${s.newDeviations.length})`,
    ...[...s.newDeviations, ...s.ongoing].map(d => `- ${d.shop_name}: ${d.product_name} ${formatEuro(d.price_cents)} (Π.Λ. ${formatEuro(d.retail_cents)}) ${d.url}`),
    s.notScanned.length ? `Δεν ελέγχθηκαν: ${s.notScanned.map(n => n.name).join(', ')}` : '',
    `Σελίδα: ${s.dashboardUrl}`,
  ].filter(Boolean).join('\n');
  return { subject, html, text };
}

export async function sendDigest(digest, env = process.env) {
  if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) {
    console.log('ℹ️  Δεν έχουν οριστεί GMAIL_USER / GMAIL_APP_PASSWORD: το email δεν στάλθηκε.\n' + digest.text);
    return false;
  }
  const { default: nodemailer } = await import('nodemailer');
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD } });
  await t.sendMail({ from: `Orient Price Monitor <${env.GMAIL_USER}>`, to: env.DIGEST_TO || env.GMAIL_USER, subject: digest.subject, html: digest.html, text: digest.text });
  return true;
}
