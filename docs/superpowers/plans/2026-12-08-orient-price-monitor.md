# Orient Price Monitor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nightly scan of Greek eshops + Skroutz/BestPrice for Orient bikes priced below suggested retail, with a morning digest email and a password-protected dashboard.

**Architecture:** A Node scanner runs in GitHub Actions (free, public repo). It reads config from and writes results to a Cloudflare Worker API backed by D1. The Worker also serves the dashboard. The digest is sent from the scanner via Gmail SMTP.

**Tech Stack:** Node 20 ESM, `node:test`, cheerio, playwright (fallback + marketplaces), nodemailer; Cloudflare Workers + D1 + static assets, wrangler; vanilla JS dashboard.

**Spec:** `docs/superpowers/specs/2026-12-08-orient-price-monitor-design.md`

## Global Constraints
- Zero cost: Cloudflare free plan, GitHub Actions on public repo.
- No price data, shop list, price list or wholesale price in the repo. Wholesale is never parsed into storage.
- Money is integer cents everywhere. Deviation = matched listing with `price_cents < retail_cents` (any amount, even 1 cent).
- Shop emails are only ever composed for the user to send (Gmail compose URL), never sent automatically; template is informational.
- Per-host politeness: eshops 3–5 s between requests; Skroutz/BestPrice 20–40 s random. Block (403/429/challenge) → stop that source for the run, status `blocked`.
- UI text in Greek.

## Review Focus
1. Greek number formats (`1.554,00 €`, `214.00&nbsp;&euro;`, `1554€`) and sale prices (`<del>` old / `<ins>` new) → take the current (lowest displayed final) price. Test in `price.test.mjs` / `extract.test.mjs`.
2. Similar models (SNAKE vs SNAKE PRO, BOOST vs BOOST III, HUNTER 26 vs 24, VOLTA man vs lady) must not cross-match. Test in `match.test.mjs`.
3. windows-1253 pages (e-shop.gr) decode correctly. Test in `fetch.test.mjs` via `decodeHtml`.
4. A product disappearing or going back above retail moves the deviation to `fixed`, not silently dropped. Test in worker `db.test.mjs`.
5. Scanner token missing/wrong → 401; dashboard without login → 401. Test in worker `auth.test.mjs`.

---

### Task 1: Clean repo + shared pure modules
**Files:** delete TikTok files; create `package.json`, `shared/price.mjs`, `shared/normalize.mjs`, `shared/pricelist.mjs`, `shared/match.mjs`, tests in `test/`.
**Produces:**
- `parsePriceToCents(text: string): number|null`
- `normalizeTitle(s: string): string` (lowercase, no accents, unified inch marks, `27,5`→`27.5`, Greek gender words → man/lady/boy/girl)
- `parsePriceList(text: string): Product[]` where `Product = {code, name, category, retailCents, orientUrl}` (from `pdftotext -layout` lines `^\d{6}`; wholesale column discarded)
- `productFeatures(name): {model: string[], variant: string[], wheel: string|null, gender: string|null, speeds: number|null, ebike: boolean}`
- `matchListing(title: string, products: Product[]): {code: string|null, score: number, status: 'auto'|'pending'|'none'}` — Orient code (6 digits) in title → auto; else model tokens required, conflicting wheel/gender/variant rejects, missing wheel/gender → pending, unique full match → auto, tie → pending.
- [ ] Tests: price formats; parse sample of the real list (116 rows, ROOKIE 16 = 18400); matches: "Ποδήλατο 20\" Terry Ροζ (151368)"→151368 auto, "ORIENT SNAKE 26\" (21SP)"→151410 auto (not 151652), "Orient BRO 24″ 7sp."→151639 auto, "ORIENT VITA 28\" MAN"→151370 auto, "Orient Snake"→pending, "Orient Hunter 26 7sp"→151627.
- [ ] Implement, run `npm test`, commit.

### Task 2: HTML extraction
**Files:** `scanner/extract.mjs`, `scanner/fetch.mjs`, tests with HTML fixtures.
**Produces:** `extractListings(html, baseUrl, shopConfig?): {title, url, priceCents, inStock}[]` trying in order: JSON-LD Product/ItemList, WooCommerce `li.product`, PrestaShop `article.product-miniature`, OpenCart `.product-thumb`/`.product-layout`, e-shop.gr `.web-product-container`, microdata `itemprop=price`, then `shopConfig.selectors {card,title,link,price}`. `nextPageUrl(html, url): string|null`. `politeFetch(url, {minDelayMs,maxDelayMs}) → {status, html}` with per-host queue, charset detection (`decodeHtml(buffer, contentType)`), and Playwright fallback `renderPage(url)`.
- [ ] Tests on trimmed fixtures from the six shops; commit.

### Task 3: Worker + D1
**Files:** `worker/wrangler.toml`, `worker/schema.sql`, `worker/src/index.mjs`, `worker/src/db.mjs`, `worker/src/auth.mjs`, `worker/public/*`.
**Schema:** `products(code PK, name, category, retail_cents, orient_url, active)`, `shops(id PK, name, city, site_url, listing_url, email, source, confidence, status pending|approved|rejected, config_json, last_scan_at, last_scan_status)`, `listings(id PK, source eshop|skroutz|bestprice, shop_id NULL, merchant, url UNIQUE, title, price_cents, in_stock, product_code, match_status auto|confirmed|pending|rejected, match_score, first_seen, last_seen, below_since, fixed_at)`, `price_history(listing_id, day, price_cents, PK(listing_id,day))`, `runs(id PK, started_at, finished_at, summary_json)`, `settings(key PK, value)`.
**API:** scanner (Bearer `SCANNER_TOKEN`): `GET /api/scanner/config`, `POST /api/scanner/results`, `POST /api/scanner/finish` → digest JSON. Dashboard (cookie from `POST /api/login` vs `DASHBOARD_PASSWORD`, HMAC-signed): `GET /api/deviations`, `GET /api/pending`, `POST /api/listings/:id/match`, `GET|POST /api/shops`, `POST /api/products/import`, `GET /api/history/:id`, `GET|PUT /api/settings`.
- [ ] Tests for db logic (deviation states incl. fixed) and auth with an in-memory SQLite shim; commit.

### Task 4: Dashboard UI
Greek single page: login, tabs Αποκλίσεις / Προς έλεγχο / Καταστήματα / Προϊόντα / Ρυθμίσεις, filters, history sparkline, «Email στο κατάστημα» → `https://mail.google.com/mail/?view=cm&to=&su=&body=` from template placeholders `{κατάστημα} {προϊόν} {link} {τιμή_καταστήματος} {προτεινόμενη_λιανική}`. Price list import: PDF via pdf.js text → `parsePriceList`, or CSV/XLSX.
- [ ] Manual check in Playwright screenshot; commit.

### Task 5: Scanner runners + digest + workflow
**Files:** `scanner/run.mjs`, `scanner/eshops.mjs`, `scanner/skroutz.mjs`, `scanner/bestprice.mjs`, `scanner/digest.mjs`, `.github/workflows/scan.yml` (cron `0 0 * * *`, manual dispatch, timeout 330 min).
- [ ] Dry-run against the six shops locally (`--dry`), verify extracted counts; commit.

### Task 6: Deploy + seed
- [ ] Create D1, deploy Worker, set secrets, import price list (116), import approved shops, set GitHub secrets `API_URL`, `SCANNER_TOKEN`; user adds `GMAIL_USER`, `GMAIL_APP_PASSWORD`.
- [ ] Trigger workflow manually; verify results in dashboard.

### Task 7: Shop discovery
- [ ] Extract dealers from orient-bikes.gr locator + Skroutz merchants; add as `pending` shops for the user to approve.
