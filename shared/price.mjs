// Μετατροπή κειμένου τιμής σε ακέραια λεπτά. Δέχεται ελληνική (1.554,00) και διεθνή (1,554.00 / 214.00) μορφή.
export function parsePriceToCents(text) {
  if (text == null) return null;
  if (typeof text === 'number') return Number.isFinite(text) ? Math.round(text * 100) : null;
  let s = String(text)
    .replace(/&nbsp;|&#160;| | /g, ' ')
    .replace(/&euro;|€|eur\b/gi, ' ')
    .trim();
  // "4 499,00": χιλιάδες με κενό (μόνο ομάδες των 3 ψηφίων)
  const m = s.match(/\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?(?![\d.,])/) || s.match(/\d[\d.,]*/);
  if (!m) return null;
  s = m[0].replace(/\s+/g, '');
  s = s.replace(/[.,]$/, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let intPart, decPart = '';
  const sep = Math.max(lastDot, lastComma);
  if (sep === -1) {
    intPart = s;
  } else {
    const after = s.slice(sep + 1);
    if (after.length === 3 && (lastDot === -1 || lastComma === -1) && s.split(s[sep]).length === 2 && s.slice(0, sep).length <= 3) {
      // "1.554" ή "1,554": διαχωριστικό χιλιάδων, χωρίς δεκαδικά
      intPart = s.replace(/[.,]/g, '');
    } else if (after.length === 3) {
      intPart = s.replace(/[.,]/g, '');
    } else {
      intPart = s.slice(0, sep).replace(/[.,]/g, '');
      decPart = after;
    }
  }
  if (!/^\d+$/.test(intPart) || (decPart && !/^\d+$/.test(decPart))) return null;
  const cents = parseInt(intPart, 10) * 100 + (decPart ? Math.round(parseInt(decPart.padEnd(2, '0').slice(0, 3), 10) / (decPart.length >= 3 ? 10 : 1)) : 0);
  return cents > 0 ? cents : null;
}

export function formatEuro(cents) {
  if (cents == null) return '';
  const neg = cents < 0;
  const v = Math.abs(cents);
  const euros = Math.floor(v / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}${euros},${String(v % 100).padStart(2, '0')} €`;
}
