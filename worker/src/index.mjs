import * as db from './db.mjs';
import { checkPassword, makeSessionCookie, isLoggedIn, isScanner, logoutCookie } from './auth.mjs';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// Ημερομηνία Ελλάδας (YYYY-MM-DD)
export const athensDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(d);

export async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const D = env.DB;
  const now = new Date().toISOString();
  const day = athensDay();
  const body = async () => { try { return await request.json(); } catch { return {}; } };

  try {
    if (path === '/api/health') return json({ ok: true });

    // ── Scanner (GitHub Actions) ──
    if (path.startsWith('/api/scanner/')) {
      if (!(await isScanner(env, request))) return json({ error: 'unauthorized' }, 401);
      if (path === '/api/scanner/config' && method === 'GET') return json(await db.getScannerConfig(D));
      if (path === '/api/scanner/start' && method === 'POST') return json({ runId: await db.startRun(D, day, now), day, kind: 'all' });
      if (path === '/api/scanner/pending' && method === 'GET') return json({ pending: await db.pendingRequests(D) });
      if (path === '/api/scanner/claim' && method === 'POST') return json((await db.claimRequest(D, day, now)) || { none: true });
      if (path === '/api/scanner/fail' && method === 'POST') { const b = await body(); await db.failRun(D, b.runId, now, b.note); return json({ ok: true }); }
      if (path === '/api/scanner/results' && method === 'POST') { const b = await body(); return json(await db.ingestResults(D, { ...b, day: b.day || day })); }
      if (path === '/api/scanner/finish' && method === 'POST') {
        const b = await body();
        const summary = await db.finishRun(D, { ...b, day: b.day || day, now });
        return json({ ...summary, dashboardUrl: url.origin });
      }
      return json({ error: 'not found' }, 404);
    }

    // ── Είσοδος ──
    if (path === '/api/login' && method === 'POST') {
      const { password } = await body();
      if (!(await checkPassword(env, password))) {
        await new Promise(r => setTimeout(r, 800));
        return json({ error: 'Λάθος κωδικός' }, 401);
      }
      return json({ ok: true }, 200, { 'set-cookie': await makeSessionCookie(env) });
    }
    if (path === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': logoutCookie });

    if (path.startsWith('/api/')) {
      if (env.OPEN_ACCESS !== '1' && !(await isLoggedIn(env, request))) return json({ error: 'unauthorized' }, 401);
      const q = Object.fromEntries(url.searchParams);
      if (path === '/api/me') return json({ ok: true, day, open: env.OPEN_ACCESS === '1' });
      if (path === '/api/deviations') return json(await db.listDeviations(D, q));
      if (path === '/api/pending') return json(await db.listPending(D));
      let m;
      if ((m = path.match(/^\/api\/listings\/(\d+)\/match$/)) && method === 'POST') { const b = await body(); return json(await db.setMatch(D, +m[1], b.code || null, day)); }
      if ((m = path.match(/^\/api\/history\/(\d+)$/))) return json(await db.history(D, +m[1]));
      if (path === '/api/shops' && method === 'GET') return json(await db.listShops(D));
      if (path === '/api/shops' && method === 'POST') {
        const b = await body();
        const list = Array.isArray(b) ? b : [b];
        const out = [];
        for (const s of list) out.push(await db.upsertShop(D, s, now));
        return json(out);
      }
      if (path === '/api/products' && method === 'GET') return json(await db.listProducts(D));
      if (path === '/api/products/import' && method === 'POST') { const b = await body(); return json(await db.importProducts(D, b.products, now)); }
      if (path === '/api/settings' && method === 'GET') return json(await db.getSettings(D));
      if (path === '/api/settings' && method === 'PUT') return json(await db.putSettings(D, await body()));
      if (path === '/api/runs' || (path === '/api/scans' && method === 'GET')) return json(await db.listRuns(D));
      if (path === '/api/scans' && method === 'POST') return json(await db.requestScan(D, await body(), now));
      if (path === '/api/summary') return json(await db.summary(D, day));
      if ((m = path.match(/^\/api\/shops\/(\d+)$/))) return json(await db.shopDetail(D, +m[1]));
      if ((m = path.match(/^\/api\/products\/(\w+)$/))) return json(await db.productDetail(D, m[1]));
      return json({ error: 'not found' }, 404);
    }
  } catch (e) {
    return json({ error: String(e.message || e) }, 400);
  }
  if (env.STATIC) {
    const a = env.STATIC[path];
    if (a) return new Response(a[2] === 'base64' ? Uint8Array.from(atob(a[0]), c => c.charCodeAt(0)) : a[0], { headers: { 'content-type': a[1], 'cache-control': a[2] === 'base64' ? 'public, max-age=86400' : 'no-cache', 'x-robots-tag': 'noindex',
      'content-security-policy': "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com https://cdn.sheetjs.com; worker-src 'self' blob: https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; manifest-src 'self'; connect-src 'self' https://cdnjs.cloudflare.com https://cdn.sheetjs.com; frame-ancestors 'none'" } });
  }
  return new Response('Not found', { status: 404 });
}


