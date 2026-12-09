// Ενσωματώνει την εφαρμογή (public/ + shared/) στο Worker. Τα εικονίδια μπαίνουν ως base64.
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const JS = 'text/javascript; charset=utf-8';
const files = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/index.html': ['public/index.html', 'text/html; charset=utf-8'],
  '/style.css': ['public/style.css', 'text/css; charset=utf-8'],
  '/app.js': ['public/app.js', JS],
  '/sw.js': ['public/sw.js', JS],
  '/manifest.webmanifest': ['public/manifest.webmanifest', 'application/manifest+json'],
  '/logo.svg': ['public/logo.svg', 'image/svg+xml'],
  '/icon-192.png': ['public/icon-192.png', 'image/png', true],
  '/icon-512.png': ['public/icon-512.png', 'image/png', true],
  '/shared/price.mjs': ['../shared/price.mjs', JS],
  '/shared/pricelist.mjs': ['../shared/pricelist.mjs', JS],
};
const out = Object.fromEntries(Object.entries(files).map(([route, [file, type, binary]]) => {
  const buf = readFileSync(new URL(file, here));
  return [route, binary ? [buf.toString('base64'), type, 'base64'] : [buf.toString('utf8'), type]];
}));
writeFileSync(new URL('src/assets.generated.mjs', here), `// Παράγεται αυτόματα από build-assets.mjs. Μην το επεξεργάζεστε.\nexport const ASSETS = ${JSON.stringify(out)};\n`);
console.log(`assets: ${Object.keys(out).length}`);
