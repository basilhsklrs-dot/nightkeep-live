import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/src/index.mjs';
import { makeD1 } from './d1-shim.mjs';

const env = { DB: makeD1(), DASHBOARD_PASSWORD: 'σωστός-κωδικός', SCANNER_TOKEN: 'tok123' };
const req = (path, opts = {}) => new Request(`https://x.workers.dev${path}`, opts);

test('scanner χωρίς ή με λάθος token → 401', async () => {
  assert.equal((await handle(req('/api/scanner/config'), env)).status, 401);
  assert.equal((await handle(req('/api/scanner/config', { headers: { authorization: 'Bearer nope' } }), env)).status, 401);
  assert.equal((await handle(req('/api/scanner/config', { headers: { authorization: 'Bearer tok123' } }), env)).status, 200);
});

test('σελίδα χωρίς είσοδο → 401, λάθος κωδικός → 401, σωστός → cookie', async () => {
  assert.equal((await handle(req('/api/deviations'), env)).status, 401);
  const bad = await handle(req('/api/login', { method: 'POST', body: JSON.stringify({ password: 'x' }) }), env);
  assert.equal(bad.status, 401);
  const ok = await handle(req('/api/login', { method: 'POST', body: JSON.stringify({ password: 'σωστός-κωδικός' }) }), env);
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await handle(req('/api/deviations', { headers: { cookie } }), env)).status, 200);
  const forged = cookie.replace(/\.[^.]+$/, '.AAAA');
  assert.equal((await handle(req('/api/deviations', { headers: { cookie: forged } }), env)).status, 401);
});

test('χωρίς ρυθμισμένο κωδικό κανείς δεν μπαίνει', async () => {
  const e2 = { DB: env.DB };
  assert.equal((await handle(req('/api/login', { method: 'POST', body: JSON.stringify({ password: '' }) }), e2)).status, 401);
  assert.equal((await handle(req('/api/scanner/config', { headers: { authorization: 'Bearer ' } }), e2)).status, 401);
});
