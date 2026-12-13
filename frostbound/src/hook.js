// Test hook `window.__fb` (σχέδιο 7.1-7.3). Το input κάνει ό,τι και τα κουμπιά αφής.
import { VERSION, GUARD } from './logic/tuning.js';
import { SAVE_KEY } from './logic/progress.js';
import { createGuard, updateActive, activeAliveCount } from './logic/guards.js';
import { placeHero } from './logic/hero.js';
import { resetVan } from './logic/vehicle.js';
import { TEMPLE_IDS } from './logic/layout.js';

const r2 = (n) => Math.round(n * 100) / 100;

export function installHook(app) {
  const ready = () => app.game && app.ready;
  const fb = {
    version: VERSION,
    ready: false,
    fps: 0,
    state() {
      if (!app.game) return { version: VERSION, screen: app.screen };
      const s = app.game.state();
      const info = app.R.renderer.info.render;
      return {
        version: VERSION, screen: app.screen, ...s,
        camera: { yaw: r2(app.rig.yaw), pitch: r2(app.rig.pitch), dist: r2(app.rig.dist) },
        audio: { muted: app.audio.muted, music: app.audio.music, sfx: [...app.audio.sfxLog] },
        save: { status: app.progress.status, hasSave: app.progress.hasSave() },
        perf: { drawCalls: info.calls, triangles: info.triangles, pixelRatio: app.R.pixelRatio },
        viewport: [window.innerWidth, window.innerHeight],
      };
    },
    input(name, down = true) { if (ready()) app.input(String(name), down !== false); },
    axis(x, y) { if (ready()) app.axis(x, y); },
    look(dx, dy) { if (ready()) app.look(dx, dy); },
    debug: {
      newGame() { app.newGame(); },
      continueGame() { app.continueGame(); },
      teleport(x, z, rotY = Math.PI) {
        const g = app.game;
        if (g.inVehicle) g.inVehicle = false;
        placeHero(g.hero, Number(x), Number(z), rotY);
        g.hero.doorT = 0;
        app.rig.reset(rotY);
        g.input.camYaw = rotY;
      },
      teleportVan(x, z, rotY = Math.PI) { resetVan(app.game.van, { x: Number(x), z: Number(z), rotY }); },
      spawnGuard(x, z, type = 'acolyte', st = 'idle') {
        const g = app.game;
        updateActive(g);
        if (activeAliveCount(g) >= GUARD.maxActive) return null;
        const gd = createGuard({ type, x: Number(x), z: Number(z), group: 'debug', state: st });
        if (st === 'chase' || st === 'search') gd.lastSeen = { x: g.hero.x, z: g.hero.z };
        g.guards.push(gd);
        updateActive(g);
        return gd.id;
      },
      killGuards() {
        for (const gd of app.game.guards) if (gd.active && !gd.f.dead) { gd.f.hp = 0; gd.f.dead = true; gd.f.burn = 0; gd.state = 'dead'; gd.deadT = 0; gd.atk = null; }
      },
      freezeAI(b = true) { app.game.flags.freeze = !!b; },
      setHp(n) {
        const g = app.game, h = g.hero;
        if (h.dead) return;
        if (Number(n) <= 0) { h.f.hp = 0; g.heroDied(); } else h.f.hp = Math.min(h.f.maxHp, Number(n));
      },
      god(b = true) { app.game.flags.god = !!b; },
      give(w) {
        const g = app.game;
        if (!['fists', 'sword', 'torch'].includes(w)) return;
        g.progress.addWeapon(w); g.progress.save();
        g.hero.weapon = w;
      },
      setAlarm(n) { const g = app.game; g.alarm.set(n); g.log(`alarm:${g.alarm.level}`); g.hunterCd = 0; },
      burnTemple(id) { if (TEMPLE_IDS.includes(id)) app.game.completeTemple(id); },
      setRivalHp(n) {
        const g = app.game, r = g.rival;
        if (r.defeated) return;
        r.f.hp = Math.max(0, Math.min(r.f.maxHp, Number(n)));
        if (r.f.hp <= 0) { r.f.dead = true; if (!r.active) r.active = true; g.rivalKilled(); }
      },
      timeScale(s) { app.timeScale = Math.max(0.1, Math.min(10, Number(s) || 1)); },
      background(b = true) { app.background(!!b); },
      clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } },
    },
  };
  window.__fb = fb;
  return fb;
}
