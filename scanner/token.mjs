// Token για το Worker: SCANNER_TOKEN αν υπάρχει (τοπικά), αλλιώς φρέσκο GitHub OIDC token (στο GitHub Actions).
// Τα OIDC tokens λήγουν σε λίγα λεπτά, οπότε ζητάμε νέο κάθε 2 λεπτά.
export const OIDC_AUDIENCE = 'orient-price-monitor';
let cached = { at: 0, value: null };

export async function scannerToken(env = process.env, now = Date.now()) {
  if (env.SCANNER_TOKEN) return env.SCANNER_TOKEN;
  const url = env.ACTIONS_ID_TOKEN_REQUEST_URL, req = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !req) return null;
  if (cached.value && now - cached.at < 120_000) return cached.value;
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}audience=${OIDC_AUDIENCE}`, { headers: { authorization: `bearer ${req}` } });
  if (!res.ok) throw new Error(`GitHub OIDC: HTTP ${res.status}`);
  cached = { at: now, value: (await res.json()).value };
  return cached.value;
}

// Χρήση από το workflow: `node scanner/token.mjs pending` → τυπώνει πόσα αιτήματα περιμένουν
if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === 'pending') {
  try {
    const api = process.env.API_URL.replace(/\/$/, '');
    const res = await fetch(`${api}/api/scanner/pending`, { headers: { authorization: `Bearer ${await scannerToken()}` } });
    console.log(res.ok ? ((await res.json()).pending ?? 0) : 0);
    if (!res.ok) console.error(`pending: HTTP ${res.status}`);
  } catch (e) { console.error(e.message); console.log(0); }
}
