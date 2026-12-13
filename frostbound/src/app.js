// Η εφαρμογή: οθόνες, βρόχος, είσοδος, ήχος, παύση/παρασκήνιο. Συνδέει προσομοίωση και προβολή.
import { createRenderer, setupSun, createFillLight } from './render/renderer.js';
import { createWorldView } from './render/worldView.js';
import { createHeroView } from './render/heroView.js';
import { createGuardsView, createRivalView } from './render/npcView.js';
import { createVanView } from './render/vanView.js';
import { createFxView } from './render/fxView.js';
import { createCameraRig } from './render/cameraRig.js';
import { createHud } from './ui/hud.js';
import { createControls } from './ui/controls.js';
import { createScreens, TEXT } from './ui/screens.js';
import { loadArtSafe, createAudioBus } from './artBridge.js';
import { setupLifecycle } from './lifecycle.js';
import { wireGameEvents } from './appEvents.js';
import { installHook } from './hook.js';
import { createGame, MSG } from './logic/game.js';
import { createProgress } from './logic/progress.js';
import { HERO, RIVAL } from './logic/tuning.js';
import { TEMPLE_IDS } from './logic/layout.js';

function safeStorage() { try { const s = window.localStorage; s.getItem('x'); return s; } catch { return undefined; } }

export async function startApp() {
  const ui = document.createElement('div');
  ui.id = 'ui';
  document.body.appendChild(ui);
  const app = { screen: 'loading', hitStop: 0, slowmoT: 0, timeScale: 1, deathT: 0, portrait: false, bg: false, audioHeld: false, fps: 0, ready: false };
  const fb = installHook(app);

  const screens = createScreens(ui, {
    action: (a) => app.action(a), unlock: () => app.unlockAudio(), click: () => app.audio?.sfx('ui_click'), back: () => app.audio?.sfx('ui_back'),
  });
  screens.show('loading');
  const R = createRenderer(document.body);
  const progress = createProgress(safeStorage());
  const audio = createAudioBus();
  audio.setMuted(progress.data.muted);
  const game = createGame({ progress });
  const art = await loadArtSafe((p) => screens.setLoading(p));
  const sky = art.sky(R.scene, R.renderer);
  const sun = setupSun(R.scene);
  const fill = createFillLight(R.scene);
  const worldView = createWorldView(art, R.scene, game.flora);
  const vanView = createVanView(art, R.scene);
  const heroView = createHeroView(art, R.scene);
  const guardsView = createGuardsView(art, R.scene);
  const rivalView = createRivalView(art, R.scene);
  const fx = createFxView(art, R.scene);
  const rig = createCameraRig(R.camera, game.world);
  const hud = createHud(ui);
  Object.assign(app, { R, progress, audio, game, art, rig, fx, hud, worldView, screens });
  const controls = createControls(ui, app);
  app.controls = controls;
  for (const s of ui.querySelectorAll('.screen')) ui.appendChild(s); // οι οθόνες πάνω από την αφή
  wireGameEvents(app);

  // ---- ήχος ----
  let unlocked = false;
  app.unlockAudio = () => {
    audio.unlock();
    if (!unlocked) { unlocked = true; audio.playMusic(audio.music); }
  };
  function desiredMusic() {
    if (app.audioHeld) return null;
    const s = app.screen;
    if (s === 'loading') return null;
    if (s === 'title') return 'title';
    if (s === 'victory' || app.slowmoT > 0) return 'victory';
    if (s === 'dead' || game.hero.dead) return 'death';
    if (game.rival.active && !game.rival.defeated) return 'boss';
    return game.alarm.level >= 2 ? 'alarm' : 'explore';
  }

  // ---- οθόνες / ροή ----
  const setScreen = (s) => {
    app.screen = s;
    screens.show(s === 'playing' ? null : s);
    const play = s === 'playing';
    hud.setVisible(play || s === 'paused');
    controls.setEnabled(play);
    if (s === 'title') screens.setTitle({ hasSave: progress.hasSave(), muted: audio.muted });
    if (s === 'paused') screens.setMuted(audio.muted);
    if (!play) { game.input.ax = 0; game.input.ay = 0; game.setHeld('interact', false); }
  };
  app.setScreen = setScreen;
  app.newGame = () => { progress.wipe(); game.reset(); game.message(MSG.intro); afterStart(); };
  app.continueGame = () => { game.reset(); afterStart(); };
  function afterStart() { app.hitStop = 0; app.slowmoT = 0; app.deathT = 0; setScreen('playing'); }
  app.pause = () => { if (app.screen === 'playing') { controls.releaseAll(); setScreen('paused'); } };
  app.resume = () => {
    if (app.screen !== 'paused') return;
    if (app.audioHeld) { app.audioHeld = false; audio.resume(); }
    setScreen('playing');
  };
  app.respawn = () => { game.respawn(); app.deathT = 0; setScreen('playing'); };
  app.toTitle = () => { game.reset(); app.slowmoT = 0; setScreen('title'); };
  app.wander = () => {
    game.alarm.reset(); game.rival.active = false;
    game.guards = game.guards.filter((gd) => gd.group !== 'rivalAdd');
    setScreen('playing');
  };
  app.toggleMute = () => {
    audio.setMuted(!audio.muted); progress.setMuted(audio.muted); progress.save();
    screens.setMuted(audio.muted);
  };
  app.action = (a) => {
    if (a === 'continue') app.continueGame();
    else if (a === 'new') { if (progress.hasSave()) screens.confirm(TEXT.newConfirm, TEXT.newGame, app.newGame); else app.newGame(); }
    else if (a === 'sound') app.toggleMute();
    else if (a === 'resume') app.resume();
    else if (a === 'toTitle') screens.confirm(TEXT.toTitleConfirm, TEXT.toTitle, app.toTitle);
    else if (a === 'respawn') { if (app.deathT >= HERO.deathScreenAt) app.respawn(); }
    else if (a === 'wander') app.wander();
    else if (a === 'victoryTitle') app.toTitle();
  };

  // ---- είσοδος (κοινή για αφή, πληκτρολόγιο και __fb) ----
  app.sprintOn = () => game.hero.sprint;
  app.input = (name, down = true) => {
    if (app.screen !== 'playing') {
      if (!down) return;
      if (name === 'pause' && app.screen === 'paused') app.resume();
      if (name === 'interact' && app.screen === 'dead') app.action('respawn');
      if (name === 'interact' && app.screen === 'victory') app.wander();
      return;
    }
    if (name === 'pause') { if (down) app.pause(); return; }
    if (name === 'sprint') { game.setSprint(down); return; }
    if (name === 'interact') { game.setHeld('interact', down); if (down) game.press('interact'); return; }
    if (down) game.press(name);
  };
  app.axis = (x, y) => {
    let ax = Number(x) || 0, ay = Number(y) || 0;
    const l = Math.hypot(ax, ay);
    if (l > 1) { ax /= l; ay /= l; }
    if (app.screen !== 'playing') { ax = 0; ay = 0; }
    game.input.ax = ax; game.input.ay = ay;
  };
  app.look = (dx, dy) => { if (app.screen === 'playing') rig.look(Number(dx) || 0, Number(dy) || 0); };

  // ---- παρασκήνιο / πίσω / resize ----
  app.background = (hidden) => {
    if (hidden) {
      if (app.bg) return;
      app.bg = true;
      controls.releaseAll();
      if (app.screen === 'playing') setScreen('paused');
      app.audioHeld = true;
      audio.playMusic(null);
      audio.engine(null); audio.fireLoop(false);
      audio.suspend();
    } else {
      if (!app.bg) return;
      app.bg = false;
      // Στην παύση μένουμε σιωπηλοί μέχρι το «Συνέχεια»
      if (app.screen !== 'paused') { app.audioHeld = false; audio.resume(); }
    }
  };
  const life = setupLifecycle({
    onBackground: app.background,
    onBack: () => {
      if (screens.dialogOpen) { screens.closeDialog(); return; }
      if (app.screen === 'title') life.exit();
      else if (app.screen === 'playing') app.pause();
      else if (app.screen === 'paused') app.resume();
    },
    onResize: () => {
      R.resize(); controls.resize();
      app.portrait = window.innerHeight > window.innerWidth;
      screens.setPortrait(app.portrait);
      if (app.portrait) controls.releaseAll();
    },
  });
  app.portrait = window.innerHeight > window.innerWidth;
  screens.setPortrait(app.portrait);

  // ---- βρόχος ----
  let last = performance.now(), frames = 0, fpsAcc = 0, engineT = 0;
  const focus = { x: 0, y: 0, z: 0, rotY: 0, moving: false, speed: 0 };
  setScreen('title');

  R.renderer.setAnimationLoop((now) => {
    const real = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    frames++; fpsAcc += real;
    if (fpsAcc >= 1) { app.fps = frames / fpsAcc; fb.fps = Math.round(app.fps * 10) / 10; frames = 0; fpsAcc = 0; }
    R.adapt(real, app.fps);

    const live = app.screen === 'playing' || app.screen === 'dead';
    let simDt = 0;
    if (live && !app.portrait) {
      if (app.hitStop > 0) app.hitStop = Math.max(0, app.hitStop - real);
      else simDt = real * app.timeScale * (app.slowmoT > 0 ? RIVAL.slowmoScale : 1);
      if (app.slowmoT > 0) { app.slowmoT -= real; if (app.slowmoT <= 0 && app.screen === 'playing') setScreen('victory'); }
      game.input.camYaw = rig.yaw;
      game.update(simDt);
      if (game.hero.dead) {
        app.deathT += real * app.timeScale;
        if (app.screen === 'playing' && app.deathT >= HERO.deathScreenAt) setScreen('dead');
        if (app.deathT >= HERO.respawnAt) app.respawn();
      } else app.deathT = 0;
    }

    const h = game.hero;
    Object.assign(focus, { x: g3(h, game, 'x'), y: g3(h, game, 'y'), z: g3(h, game, 'z'), rotY: game.inVehicle ? game.van.rotY : h.rotY, moving: h.speed > 0.5, speed: game.inVehicle ? game.van.speed : h.speed });
    vanView.update(simDt, game);
    heroView.update(simDt, game, vanView.seat);
    guardsView.update(simDt, game);
    rivalView.update(simDt, game);
    worldView.update(app.screen === 'paused' ? 0 : real, game, focus);
    if (app.screen === 'title' || app.screen === 'loading') rig.orbitVillage(real);
    else if (app.screen !== 'paused') rig.update(real, focus, game.inVehicle);
    worldView.foliage.update(R.camera.position, { x: focus.x, y: focus.y + 1.5, z: focus.z });
    fill.follow(R.camera.position, focus);
    sky.update(real, R.camera.position);
    sun.follow(focus.x, focus.y, focus.z);
    fx.update(app.screen === 'paused' ? 0 : (live ? simDt : real), R.camera.position);
    hud.update(real, game, rig.yaw);
    let burnP = 0; for (const id of TEMPLE_IDS) burnP = Math.max(burnP, game.temples[id].progress);
    controls.update(game, burnP);

    // ήχος
    const m = desiredMusic();
    if (m !== audio.music) audio.playMusic(m);
    engineT -= real;
    if (engineT <= 0 && !app.audioHeld) {
      engineT = 0.1;
      audio.engine(game.inVehicle && app.screen === 'playing' ? Math.min(1, Math.abs(game.van.speed) / 22) : null);
      audio.fireLoop(app.screen === 'playing' && (burnP > 0 || worldView.templeFireNear(focus)));
    }

    R.renderer.render(R.scene, R.camera);
    if (!app.ready && app.screen !== 'loading') { app.ready = true; fb.ready = true; }
  });
  return app;
}

function g3(h, game, k) { return game.inVehicle ? (k === 'y' ? game.hero.y - 0.6 : game.van[k]) : h[k]; }
