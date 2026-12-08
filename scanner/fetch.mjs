// Ευγενική λήψη σελίδων: καθυστέρηση ανά host, σωστή κωδικοποίηση, εντοπισμός μπλοκαρίσματος.
export const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const lastHit = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function decodeHtml(buffer, contentType = '') {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let charset = (contentType.match(/charset=([\w-]+)/i) || [])[1];
  if (!charset) {
    const head = new TextDecoder('latin1').decode(bytes.slice(0, 4096));
    charset = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
  }
  try { return new TextDecoder((charset || 'utf-8').toLowerCase()).decode(bytes); }
  catch { return new TextDecoder('utf-8').decode(bytes); }
}

export function looksBlocked(status, html) {
  if ([401, 403, 429, 503].includes(status)) return true;
  return /cf-chl|challenge-platform|Έλεγχος ασφαλείας|captcha|Access Denied|Just a moment\.\.\./i.test(html.slice(0, 20000)) && html.length < 60000;
}

async function waitTurn(host, minDelayMs, maxDelayMs) {
  const delay = minDelayMs + Math.random() * (maxDelayMs - minDelayMs);
  const wait = (lastHit.get(host) || 0) + delay - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
}

export async function politeFetch(url, { minDelayMs = 3000, maxDelayMs = 5000, timeoutMs = 30000 } = {}) {
  await waitTurn(new URL(url).host, minDelayMs, maxDelayMs);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, 'accept-language': 'el-GR,el;q=0.9,en;q=0.8', accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow', signal: AbortSignal.timeout(timeoutMs),
    });
    const html = decodeHtml(await res.arrayBuffer(), res.headers.get('content-type') || '');
    return { status: res.status, html, url: res.url, blocked: looksBlocked(res.status, html) };
  } catch (e) {
    return { status: 0, html: '', url, blocked: false, error: String(e.message || e) };
  }
}

// Ένας κοινός browser για όλη την εκτέλεση, μόνο όταν χρειαστεί.
let browserPromise = null;
export async function getBrowser() {
  if (!browserPromise) browserPromise = import('playwright').then(p => p.chromium.launch());
  return browserPromise;
}
export async function closeBrowser() {
  if (browserPromise) { const b = await browserPromise; await b.close(); browserPromise = null; }
}

export async function renderPage(url, { minDelayMs = 3000, maxDelayMs = 5000, settleMs = 4000, context: ctx } = {}) {
  await waitTurn(new URL(url).host, minDelayMs, maxDelayMs);
  const browser = await getBrowser();
  const context = ctx || await browser.newContext({ userAgent: USER_AGENT, locale: 'el-GR', viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(settleMs);
    let html = await page.content();
    // Σελίδα ελέγχου ασφαλείας: δίνουμε λίγο χρόνο να περάσει μόνη της
    if (looksBlocked(200, html)) { await page.waitForTimeout(12000); html = await page.content(); }
    const status = res ? res.status() : 0;
    return { status, html, url: page.url(), rendered: true, blocked: status === 429 || looksBlocked(200, html) };
  } catch (e) {
    return { status: 0, html: '', url, blocked: false, error: String(e.message || e) };
  } finally {
    await page.close();
    if (!ctx) await context.close();
  }
}
