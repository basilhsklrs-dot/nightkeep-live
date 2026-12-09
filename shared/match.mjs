// Αντιστοίχιση τίτλου προϊόντος eshop με γραμμή του τιμοκαταλόγου Orient.
import { normalizeTitle, tokens } from './normalize.mjs';

const WHEELS = new Set(['12', '14', '16', '18', '20', '24', '26', '27.5', '28', '29']);
// Λέξεις που διαφοροποιούν μοντέλα με το ίδιο όνομα (π.χ. SNAKE vs SNAKE PRO).
const VARIANTS = new Set(['pro', 'ii', 'iii', 'iv', '1.0', '2.0', '3.0', 'susp', 'rigid', 'alu', 'folding',
  'touring', 'magnesium', 'foldable', 'hub', 'disc', 'fr']);
// Παραλλαγές που μπορεί να εμφανίζονται ως απλή περιγραφή (π.χ. «αλουμινίου», «δισκόφρενα»):
// δεν αποκλείουν ένα μοντέλο αν λείπουν από αυτό, απλώς προτιμάται το μοντέλο που τις έχει.
const SOFT = new Set(['alu', 'folding', 'disc', 'hub', 'fr', 'foldable']);
// Λέξεις που περιγράφουν αλλά δεν χρειάζεται να υπάρχουν στον τίτλο.
const DESCRIPTORS = new Set(['motor', 'middle', 'rear', 'front', 'basket', 'ebike', 'hydr', 'disk', 'hydr.disk',
  'mech', 'mech.disk', 'w', 'light', 'f', 'r', 'f+r', 'sp', 'v', 'brake', 'vbrake', 'orient']);
const GENDER = { man: 'man', lady: 'lady' };

function wheelOf(tok) {
  const t = tok.replace(/"$/, '');
  return WHEELS.has(t) && (tok.endsWith('"') || /^\d+(\.5)?$/.test(t)) ? t : null;
}

export function productFeatures(product) {
  const name = typeof product === 'string' ? product : product.name;
  const toks = tokens(normalizeTitle(name.replace(/\(.*?\)/g, ' ')));
  const f = { model: [], variant: [], wheel: null, gender: null, speeds: null };
  let modelDone = false;
  for (const tok of toks) {
    const w = wheelOf(tok);
    if (w) { f.wheel = w; modelDone = true; continue; }
    const sp = tok.match(/^(\d+)sp$/);
    if (sp) { f.speeds = +sp[1]; modelDone = true; continue; }
    if (GENDER[tok]) { f.gender = GENDER[tok]; modelDone = true; continue; }
    if (VARIANTS.has(tok)) { f.variant.push(tok); continue; }
    if (DESCRIPTORS.has(tok) || tok === '"') { modelDone = true; continue; }
    if (!modelDone) f.model.push(tok);
  }
  if (!f.wheel && product.wheel) f.wheel = product.wheel;
  if (toks.includes('ebike')) f.ebike = true;
  return f;
}

function titleFeatures(title) {
  const toks = tokens(normalizeTitle(title));
  const set = new Set(toks);
  let wheel = null, gender = null, speeds = null;
  const genders = new Set();
  for (const tok of toks) {
    const w = wheelOf(tok);
    if (w && (tok.endsWith('"') || !wheel)) wheel = w;
    const sp = tok.match(/^(\d+)sp$/);
    if (sp) speeds = +sp[1];
    if (GENDER[tok]) genders.add(GENDER[tok]);
  }
  if (genders.size === 1) gender = [...genders][0]; // "unisex" ή και τα δύο → άγνωστο
  return { set, toks, wheel, gender, speeds };
}

// Επιστρέφει { code, score, status: 'auto' | 'pending' | 'none', candidates }
export function matchListing(title, products, featCache = new Map()) {
  const codeHit = String(title).match(/\b(1[05]\d{4})\b/g);
  if (codeHit) {
    const p = products.find(p => codeHit.includes(p.code));
    if (p) return { code: p.code, score: 1, status: 'auto', candidates: [p.code] };
  }
  const t = titleFeatures(title);
  const scored = [];
  for (const p of products) {
    let f = featCache.get(p.code);
    if (!f) { f = productFeatures(p); featCache.set(p.code, f); }
    if (!f.model.length || !f.model.every(m => t.set.has(m))) continue;
    // Ο τίτλος έχει παραλλαγή που το προϊόν δεν έχει → άλλο μοντέλο
    if ([...t.set].some(x => VARIANTS.has(x) && !SOFT.has(x) && !f.variant.includes(x))) continue;
    const extraSoft = [...t.set].filter(x => SOFT.has(x) && !f.variant.includes(x)).length;
    if (f.wheel && t.wheel && f.wheel !== t.wheel) continue;
    if (f.gender && t.gender && f.gender !== t.gender) continue;
    if (f.speeds && t.speeds && f.speeds !== t.speeds) continue;
    let missing = 0;
    for (const v of f.variant) if (!t.set.has(v)) missing += SOFT.has(v) ? 0.5 : 1;
    if (f.wheel && !t.wheel) missing += 1;
    if (f.gender && !t.gender) missing += 1;
    // Ηλεκτρικό μοντέλο αλλά ο τίτλος δεν λέει «ηλεκτρικό»: μάλλον το απλό → μόνο για έλεγχο
    const ebikeMissing = f.ebike && !t.set.has('ebike');
    scored.push({ code: p.code, missing, extraSoft, modelLen: f.model.length, ebikeMissing });
  }
  if (!scored.length) return { code: null, score: 0, status: 'none', candidates: [] };
  // Προτιμάμε λιγότερα κενά και μετά πιο συγκεκριμένο όνομα μοντέλου
  scored.sort((a, b) => a.missing - b.missing || b.modelLen - a.modelLen || a.extraSoft - b.extraSoft);
  const best = scored[0];
  const ties = scored.filter(s => s.missing === best.missing && s.modelLen === best.modelLen && s.extraSoft === best.extraSoft);
  const candidates = scored.slice(0, 5).map(s => s.code);
  const score = Math.max(0, 1 - best.missing * 0.25);
  if (best.ebikeMissing) return { code: best.code, score: Math.min(score, 0.5), status: 'pending', candidates };
  if (best.missing <= 1 && ties.length === 1) return { code: best.code, score, status: 'auto', candidates };
  // Ισοβαθμία ανάμεσα σε μοντέλα με την ίδια προτεινόμενη λιανική (π.χ. boy/girl): η σύγκριση τιμής είναι ασφαλής
  if (best.missing <= 1 && ties.length > 1) {
    const prices = new Set(ties.map(t => products.find(p => p.code === t.code)?.retailCents));
    if (prices.size === 1 && !prices.has(undefined)) return { code: best.code, score, status: 'auto', candidates };
  }
  return { code: best.code, score: ties.length > 1 ? Math.min(score, 0.5) : score, status: 'pending', candidates };
}
