// Ενσωματώνει τη σελίδα (public/ + shared/) στο Worker ως κείμενο.
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const files = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/index.html': ['public/index.html', 'text/html; charset=utf-8'],
  '/style.css': ['public/style.css', 'text/css; charset=utf-8'],
  '/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  '/shared/price.mjs': ['../shared/price.mjs', 'text/javascript; charset=utf-8'],
  '/shared/pricelist.mjs': ['../shared/pricelist.mjs', 'text/javascript; charset=utf-8'],
};
const out = Object.fromEntries(Object.entries(files).map(([route, [file, type]]) => [route, [readFileSync(new URL(file, here), 'utf8'), type]]));
writeFileSync(new URL('src/assets.generated.mjs', here), `// Παράγεται αυτόματα από build-assets.mjs. Μην το επεξεργάζεστε.\nexport const ASSETS = ${JSON.stringify(out)};\n`);
console.log(`assets: ${Object.keys(out).length}`);
