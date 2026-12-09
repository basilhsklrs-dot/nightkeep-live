import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyGithubOidc, resetJwksCache } from '../worker/src/oidc.mjs';
import { isScanner } from '../worker/src/auth.mjs';

const REPO = 'basilhsklrs-dot/nightkeep-live';
const NOW = 1_800_000_000;
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
const fetchFn = async () => new Response(JSON.stringify({ keys: [jwk] }));
const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

async function sign(over = {}, header = { alg: 'RS256', kid: 'k1' }, key = privateKey) {
  const claims = {
    iss: 'https://token.actions.githubusercontent.com', aud: 'orient-price-monitor', exp: NOW + 300, nbf: NOW - 10,
    repository: REPO, ref: 'refs/heads/main', event_name: 'schedule',
    workflow_ref: `${REPO}/.github/workflows/scan.yml@refs/heads/main`, ...over,
  };
  const data = `${b64(header)}.${b64(claims)}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data));
  return `${data}.${Buffer.from(sig).toString('base64url')}`;
}
const check = async tok => { resetJwksCache(); return verifyGithubOidc(tok, { repo: REPO, fetchFn, nowSec: NOW }); };

test('δέχεται έγκυρο token του scan.yml στον main', async () => {
  assert.ok(await check(await sign()));
  assert.ok(await check(await sign({ event_name: 'workflow_dispatch' })));
});

test('απορρίπτει fork, άλλο branch, άλλο workflow, pull_request, λήξη, λάθος audience', async () => {
  for (const over of [
    { repository: 'someone/nightkeep-live' }, { ref: 'refs/heads/dev' },
    { workflow_ref: `${REPO}/.github/workflows/other.yml@refs/heads/main` }, { event_name: 'pull_request' }, { event_name: 'push', ref: 'refs/heads/dev' },
    { exp: NOW - 1 }, { aud: 'other' }, { iss: 'https://evil.example' },
  ]) assert.equal(await check(await sign(over)), null, JSON.stringify(over));
});

test('απορρίπτει πλαστή υπογραφή και alg none', async () => {
  const other = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
  assert.equal(await check(await sign({}, undefined, other.privateKey)), null);
  const good = await sign();
  const [, p] = good.split('.');
  assert.equal(await check(`${b64({ alg: 'none', kid: 'k1' })}.${p}.`), null);
  assert.equal(await check('garbage'), null);
});

test('isScanner: SCANNER_TOKEN ή OIDC, τίποτα άλλο', async () => {
  const req = h => new Request('https://x/api/scanner/config', { headers: h ? { authorization: h } : {} });
  const env = { GITHUB_REPO: REPO };
  resetJwksCache();
  assert.equal(await isScanner(env, req(`Bearer ${await sign()}`), { fetchFn, nowSec: NOW }), true);
  assert.equal(await isScanner(env, req('Bearer nope'), { fetchFn, nowSec: NOW }), false);
  assert.equal(await isScanner(env, req(), { fetchFn, nowSec: NOW }), false);
  assert.equal(await isScanner({ SCANNER_TOKEN: 't' }, req('Bearer t')), true);
});
