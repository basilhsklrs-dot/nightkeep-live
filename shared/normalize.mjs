// Κανονικοποίηση τίτλων προϊόντων για σύγκριση.
const GREEK_WORDS = [
  [/ανδρικ\S*/g, ' man '], [/γυναικει\S*/g, ' lady '], [/γυναικ\S*/g, ' lady '],
  [/αγορι\S*/g, ' man '], [/κοριτσι\S*/g, ' lady '],
  [/αλουμινι\S*/g, ' alu '], [/αναδιπλουμεν\S*|πτυσσομεν\S*|σπαστ\S*/g, ' folding '],
  [/ηλεκτρικ\S*/g, ' ebike '], [/ταχυτητ\S*/g, ' sp '], [/ιντσ\S*/g, ' " '],
];

export function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function normalizeTitle(input) {
  let s = stripAccents(String(input || '').toLowerCase());
  s = s.replace(/&quot;|&#34;|″|”|“|''|’’|``|inch(es)?\b/g, '"');
  s = s.replace(/(\d)\s*,\s*5\b/g, '$1.5');
  s = s.replace(/\bfat\s*-?\s*boy\b/g, ' fatboy ');
  s = s.replace(/\blll\b/g, 'iii').replace(/\bll\b/g, 'ii');
  for (const [re, rep] of GREEK_WORDS) s = s.replace(re, rep);
  s = s.replace(/\bwomen'?s?\b|\bladies\b|\bwoman\b|\bgirls?\b|\bfemale\b/g, ' lady ');
  s = s.replace(/\bmen'?s?\b|\bboys?\b|\bmale\b/g, ' man ');
  s = s.replace(/\be-?bike\b/g, ' ebike ');
  s = s.replace(/\b700\s*c\b/g, ' 28" ');
  s = s.replace(/\b29\s*er\b/g, ' 29" ');
  s = s.replace(/\b650\s*b\b/g, ' 27.5" ');
  s = s.replace(/(\d+)\s*-?\s*(sp|spd|speeds?|ταχ)\b\.?/g, ' $1sp ');
  // Ενώνουμε παύλες μέσα σε λέξεις: e-suv → esuv, s-400 → s400, x-trail → xtrail
  s = s.replace(/([a-zα-ω0-9])-(?=[a-zα-ω0-9])/g, '$1');
  s = s.replace(/[^a-zα-ω0-9."+\s]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function tokens(normalized) {
  return normalized.split(' ').map(t => t.replace(/^\.+|\.+$/g, '')).filter(Boolean);
}
