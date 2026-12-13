#!/usr/bin/env node
// Ο «Ελεγκτής» σε κώδικα: εξυπηρετεί το dist/, ανοίγει το παιχνίδι σε οριζόντιο
// κινητό με Playwright, εκτελεί σενάριο εισόδων και γράφει report.json + screenshots.
//
// Χρήση: node tools/play-check.mjs [--steps steps.json] [--out check-out] [--dist dist]
// Μορφή σεναρίου: [{ "name": "...", "do": [ {"input":"attack","down":true}, {"axis":[0,1]},
//                    {"wait":1000}, {"eval":"js έκφραση"}, {"viewport":[w,h]}, {"reload":true} ], "shot": true }]
// Exit 1 αν: λάθη στην κονσόλα, το __fb.ready δεν ήρθε σε 20s, ή κάποιο {"expect": "js"} βγήκε false.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
const root = path.resolve(process.cwd());
const distDir = path.resolve(root, args.dist || 'dist');
const outDir = path.resolve(root, args.out || 'check-out');
const steps = args.steps ? JSON.parse(fs.readFileSync(args.steps, 'utf8')) : [{ name: 'start', do: [{ wait: 2000 }], shot: true }];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(distDir, p === '/' ? 'index.html' : p);
  if (!file.startsWith(distDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const device = devices['Pixel 7 landscape'] || devices['Pixel 5 landscape'];
const context = await browser.newContext({ ...device, deviceScaleFactor: 1 });
const page = await context.newPage();

const report = { url, consoleErrors: [], failedExpects: [], steps: [], fpsSamples: [], state: null, ok: false };
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
page.on('pageerror', (e) => report.consoleErrors.push(String(e)));

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__fb && window.__fb.ready === true, null, { timeout: 20000 });
  for (const [i, step] of steps.entries()) {
    for (const a of step.do || []) {
      if (a.wait) await page.waitForTimeout(a.wait);
      if (a.input) await page.evaluate(([n, d]) => window.__fb.input(n, d), [a.input, a.down !== false]);
      if (a.axis) await page.evaluate(([x, y]) => window.__fb.axis(x, y), a.axis);
      if (a.eval) await page.evaluate(a.eval);
      if (a.viewport) await page.setViewportSize({ width: a.viewport[0], height: a.viewport[1] });
      if (a.reload) { await page.reload(); await page.waitForFunction(() => window.__fb && window.__fb.ready === true, null, { timeout: 20000 }); }
      if (a.expect) {
        const ok = await page.evaluate(a.expect);
        if (!ok) report.failedExpects.push({ step: step.name, expect: a.expect, state: await page.evaluate(() => window.__fb.state()) });
      }
    }
    const fps = await page.evaluate(() => window.__fb.fps);
    report.fpsSamples.push(fps);
    const entry = { name: step.name, fps, state: await page.evaluate(() => window.__fb.state()) };
    if (step.shot) {
      entry.screenshot = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${step.name}.png`);
      await page.screenshot({ path: entry.screenshot });
    }
    report.steps.push(entry);
  }
  report.state = await page.evaluate(() => window.__fb.state());
} catch (e) {
  report.consoleErrors.push(`play-check: ${e.message}`);
}

report.fpsAvg = report.fpsSamples.length ? report.fpsSamples.reduce((a, b) => a + b, 0) / report.fpsSamples.length : 0;
report.ok = report.consoleErrors.length === 0 && report.failedExpects.length === 0;
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
console.log(JSON.stringify({ ok: report.ok, fpsAvg: Math.round(report.fpsAvg), errors: report.consoleErrors.length, failedExpects: report.failedExpects.length, out: outDir }));
process.exit(report.ok ? 0 : 1);
