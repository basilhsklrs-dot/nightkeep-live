# Frostbound v0.1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Μια ομάδα agents στο `.claude/` και η εργαλειοθήκη που χρειάζεται, ώστε να
βγαίνει υπογεγραμμένο APK του Frostbound. Πρώτη αποστολή της ομάδας: το v0.1 του
παιχνιδιού.

**Architecture:** Vite + Three.js παιχνίδι στο `frostbound/`, τυλιγμένο σε Android με
Capacitor. Η λογική του παιχνιδιού (συναγερμός, μάχη, αποστολές) ζει σε καθαρά
modules χωρίς Three.js, ώστε να τεστάρεται με `node --test`. Ο Ελεγκτής παίζει το
build με Playwright σε προσομοίωση κινητού μέσα από ένα «test hook» (`window.__fb`).

**Tech Stack:** Node 20+, Vite, three, @capacitor/core|cli|android 7, Android SDK 35,
JDK 21, Playwright (προεγκατεστημένο).

**Spec:** `docs/superpowers/specs/2026-12-13-frostbound-design.md`

## Global Constraints

- Όλος ο κώδικας κάτω από `frostbound/`, οι οδηγίες της ομάδας κάτω από `.claude/`. Ο scanner τιμών δεν αλλάζει.
- appId `com.frostbound.game`, όνομα «Frostbound», minSdk 24, οριζόντια οθόνη.
- Κλειδί υπογραφής μόνο στο `~/.frostbound/`, ποτέ στο repo. Το APK δεν μπαίνει στο repo.
- Μόνο εξωτερικά αρχεία με άδεια CC0 ή MIT, καταγραμμένα στο `frostbound/CREDITS.md`.
- Κείμενα στα ελληνικά. Κανένα πραγματικό πρόσωπο, γεγονός ή θρησκεία.
- Μηδενικό κόστος: κανένα API κλειδί και καμία πληρωμένη υπηρεσία.

## Review Focus

1. Περιστροφή ή αλλαγή μεγέθους οθόνης στη μέση του παιχνιδιού: το canvas και τα κουμπιά προσαρμόζονται και δεν χάνεται η κατάσταση.
2. Η εφαρμογή πάει στο παρασκήνιο (κλήση, home): το παιχνίδι μπαίνει σε παύση και η μουσική σταματά.
3. Δύο δάχτυλα ταυτόχρονα (joystick και σύρσιμο κάμερας): λειτουργούν ανεξάρτητα.
4. Θάνατος μέσα στο βαν ή στη μέση καψίματος ναού: σωστό respawn, ο ναός μένει άκαυτος.
5. Χαλασμένα αποθηκευμένα δεδομένα στο localStorage: το παιχνίδι ξεκινά από την αρχή αντί να κολλήσει.

---

### Task 1: Σκελετός παιχνιδιού και έλεγχος με browser

**Files:**
- Create: `frostbound/package.json`, `frostbound/vite.config.js`, `frostbound/index.html`, `frostbound/src/main.js`, `frostbound/CREDITS.md`, `frostbound/.gitignore`
- Create: `frostbound/tools/play-check.mjs`

**Interfaces:**
- Produces: `npm run build` → `frostbound/dist/`. Το `window.__fb` εκθέτει `{ ready: boolean, fps: number, state(): object, input(name: string, down: boolean): void, axis(x: number, y: number): void }`.
- Produces: `node tools/play-check.mjs [--steps <json>] [--out <dir>]` → εξυπηρετεί το `dist/`, ανοίγει Playwright σε οριζόντιο κινητό (Pixel 7 landscape), περιμένει `__fb.ready`, εκτελεί τα βήματα εισόδου, γράφει `report.json` (`consoleErrors[]`, `fpsAvg`, `state`) και screenshots, και επιστρέφει exit 1 αν υπάρχουν λάθη στην κονσόλα ή το ready δεν έρθει σε 20 δευτερόλεπτα.

- [ ] Step 1: Σκηνή με έδαφος, ουρανό, ομίχλη και ένα κουτί. Ορίζει `__fb.ready=true` μετά το πρώτο frame.
- [ ] Step 2: Run `cd frostbound && npm i && npm run build && node tools/play-check.mjs`. Expected: exit 0, screenshot όχι μαύρο.
- [ ] Step 3: Commit.

### Task 2: Εργαλειοθήκη Android και υπογεγραμμένο APK

**Files:**
- Create: `frostbound/capacitor.config.json`, `frostbound/tools/setup-android.sh`, `frostbound/tools/build-apk.sh`
- Generated (committed): `frostbound/android/`

**Interfaces:**
- Produces: `bash tools/setup-android.sh`: idempotent. Εγκαθιστά το SDK στο `~/android-sdk` (cmdline-tools, platform-tools, platforms;android-35, build-tools;35.0.0) και δημιουργεί το keystore `~/.frostbound/release.jks` αν λείπει. Τυπώνει `NEW_KEYSTORE=1` όταν δημιουργήθηκε νέο.
- Produces: `bash tools/build-apk.sh <version>` → `frostbound/out/frostbound-<version>.apk`. Κάνει vite build, cap sync, `gradlew assembleRelease` με versionName/versionCode από το όρισμα, zipalign και apksigner sign/verify.

- [ ] Step 1: setup + build με τη σκηνή του Task 1.
- [ ] Step 2: Run `apksigner verify --print-certs out/frostbound-0.0.1.apk` και `aapt dump badging`. Expected: package `com.frostbound.game`, minSdk 24, έγκυρη υπογραφή.
- [ ] Step 3: Commit (όχι out/, όχι keystore).

### Task 3: Η ομάδα

**Files:**
- Create: `.claude/skills/frostbound/SKILL.md` (Διευθυντής: ροή έκδοσης από το spec, εγκρίσεις με AskUserQuestion, παράδοση με SendUserFile)
- Create: `.claude/agents/fb-sxediastis.md`, `fb-programmatistis.md`, `fb-kallitexnis.md`, `fb-elegktis.md`, `fb-builder.md`
- Create: `frostbound/docs/ROADMAP.md` (εκδόσεις, τι έγινε, τι ακολουθεί)

- [ ] Step 1: Γράψιμο αρχείων.
- [ ] Step 2: Commit και push.

### Task 4: Πρώτη αποστολή, Frostbound v0.1 (εκτελείται από την ομάδα)

Όλοι οι στόχοι v0.1 του spec. Καθαρή λογική με τεστ:
- `frostbound/src/logic/alarm.js`: `createAlarm()` → `{ level, onTempleBurned(), onGuardHit(), tick(dt, hidden) }`. Τεστ: ναός → +1, max 3, πέφτει κατά 1 μετά από 20s hidden.
- `frostbound/src/logic/combat.js`: ζημιές όπλων, κατάσταση καψίματος (DoT), cooldowns. Τεστ: ο πυρσός βάζει burning, το σπαθί > γροθιά, το roll δίνει i-frames.
- `frostbound/src/logic/progress.js`: ναοί, ξεκλείδωμα αντιπάλου, save/load με ασφαλή αποτυχία (Review Focus 5).
- Το play-check με σενάρια: περπάτημα, χτύπημα φρουρού, κάψιμο ναού (μέσω `__fb.state()`).
- APK `0.1.0` παραδίδεται με screenshots.
