// Screenshots της προβολής + έλεγχος ήχου. node tools/art/preview-shot.mjs <outDir> [view-query ...]
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || 'check-out/art';
const views = process.argv.slice(3);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const server = await createServer({ root, server: { port: 0 }, logLevel: 'error' });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
for (const v of views) {
  if (v === 'audio') {
    await page.goto(`http://localhost:${port}/tools/art/preview.html?view=none`);
    await page.waitForFunction(() => window.__audioCheck, null, { timeout: 60000 });
    const r = await page.evaluate(() => window.__audioCheck(5));
    console.log(JSON.stringify(r, null, 0));
    continue;
  }
  await page.goto(`http://localhost:${port}/tools/art/preview.html?${v}`);
  await page.waitForFunction(() => window.__preview?.ready, null, { timeout: 90000 });
  const info = await page.evaluate(() => window.__preview);
  const file = `${out}/${v.replace(/[^a-z0-9]+/gi, '_')}.png`;
  await page.screenshot({ path: file });
  console.log(v, JSON.stringify(info), file);
}
console.log('console:', errors.length ? errors.slice(0, 20).join('\n') : 'clean');
await browser.close();
await server.close();
