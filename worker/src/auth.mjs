// Απλή είσοδος με κωδικό: υπογεγραμμένο cookie (HMAC-SHA256), διάρκεια 30 ημέρες.
import { verifyGithubOidc } from './oidc.mjs';

const enc = new TextEncoder();
const COOKIE = 'opm_session';
const MAX_AGE = 30 * 24 * 3600;

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function sessionSecret(env) {
  return env.SESSION_SECRET || `${env.DASHBOARD_PASSWORD}::opm`;
}

export async function checkPassword(env, password) {
  if (!env.DASHBOARD_PASSWORD) return false;
  // Σύγκριση των HMAC ώστε να έχουν ίδιο μήκος
  return safeEqual(await hmac('pw', String(password || '')), await hmac('pw', env.DASHBOARD_PASSWORD));
}

export async function makeSessionCookie(env, nowSec = Math.floor(Date.now() / 1000)) {
  const exp = nowSec + MAX_AGE;
  const value = `${exp}.${await hmac(sessionSecret(env), String(exp))}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE}`;
}

export async function isLoggedIn(env, request, nowSec = Math.floor(Date.now() / 1000)) {
  if (!env.DASHBOARD_PASSWORD) return false;
  const m = (request.headers.get('cookie') || '').match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || +exp < nowSec) return false;
  return safeEqual(sig, await hmac(sessionSecret(env), exp));
}

// Το scanner ταυτοποιείται είτε με SCANNER_TOKEN (τοπικές δοκιμές) είτε με GitHub OIDC token (GitHub Actions).
export async function isScanner(env, request, opts = {}) {
  const h = request.headers.get('authorization') || '';
  if (env.SCANNER_TOKEN && safeEqual(h, `Bearer ${env.SCANNER_TOKEN}`)) return true;
  const m = h.match(/^Bearer (.+)$/);
  if (!m || !env.GITHUB_REPO) return false;
  return !!(await verifyGithubOidc(m[1], { repo: env.GITHUB_REPO, ...opts }));
}

export const logoutCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
