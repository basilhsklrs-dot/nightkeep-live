// Ταυτοποίηση του GitHub Actions χωρίς αποθηκευμένο κλειδί (GitHub OIDC).
// Το workflow ζητά από το GitHub ένα υπογεγραμμένο token (JWT) που λέει «είμαι το scan.yml του
// basilhsklrs-dot/nightkeep-live στον main». Εδώ ελέγχουμε την υπογραφή με τα δημόσια κλειδιά του GitHub.
export const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
export const OIDC_AUDIENCE = 'orient-price-monitor';
const JWKS_URL = `${OIDC_ISSUER}/.well-known/jwks`;
const ALLOWED_EVENTS = new Set(['schedule', 'workflow_dispatch', 'push']); // push μόνο στον main (ελέγχεται πιο κάτω)

let jwksCache = { at: 0, keys: null };

function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
const b64urlJson = s => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

async function jwks(fetchFn, nowMs, force) {
  if (!force && jwksCache.keys && nowMs - jwksCache.at < 3600_000) return jwksCache.keys;
  const res = await fetchFn(JWKS_URL);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  jwksCache = { at: nowMs, keys: (await res.json()).keys || [] };
  return jwksCache.keys;
}

export function resetJwksCache() { jwksCache = { at: 0, keys: null }; }

// Επιστρέφει τα claims αν το token είναι έγκυρο για το repo, αλλιώς null.
export async function verifyGithubOidc(token, { repo, fetchFn = fetch, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || !repo) return null;
    const header = b64urlJson(parts[0]);
    const claims = b64urlJson(parts[1]);
    if (header.alg !== 'RS256' || !header.kid) return null;

    let keys = await jwks(fetchFn, nowSec * 1000, false);
    let jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) { keys = await jwks(fetchFn, nowSec * 1000, true); jwk = keys.find(k => k.kid === header.kid); }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;

    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const wf = `${repo}/.github/workflows/scan.yml@refs/heads/main`;
    if (claims.iss !== OIDC_ISSUER) return null;
    if (!aud.includes(OIDC_AUDIENCE)) return null;
    if (!(claims.exp > nowSec) || (claims.nbf && claims.nbf > nowSec + 60)) return null;
    if (claims.repository !== repo || claims.ref !== 'refs/heads/main') return null;
    if (claims.workflow_ref !== wf && claims.job_workflow_ref !== wf) return null;
    if (!ALLOWED_EVENTS.has(claims.event_name)) return null;
    return claims;
  } catch {
    return null;
  }
}
