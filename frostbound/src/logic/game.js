// Το παιχνίδι ως καθαρή προσομοίωση: ήρωας, βαν, φρουροί, Αντίπαλος, ναοί, συναγερμός.
// Χωρίς three.js / DOM. Η προβολή διαβάζει την κατάσταση και ακούει τα γεγονότα (emit).
import { SIM, HERO, ALARM, GUARD, VAN, RIVAL, WORLD, MESSAGE_TIME, MESSAGE_MOVE, TEMPLE } from './tuning.js';
import { createAlarm } from './alarm.js';
import { createHero, placeHero, heroUpdate, heroPress, nearestTemple, heroStartBurn, cancelBurn } from './hero.js';
import { initialGuards, guardsUpdate, updateActive, updateHunters, alertNearby, respawnGuard } from './guards.js';
import { createRival, resetRival, rivalUpdate, rivalDamaged } from './rival.js';
import { createVan, resetVan, updateVan, bounceVan, VAN_CIRCLES, VAN_CIRCLE_R } from './vehicle.js';
import { applyHit } from './combat.js';
import { circleBoxPush, toWorld } from './collision.js';
import { buildColliders } from './worldColliders.js';
import { LOC, TEMPLES, TEMPLE_IDS, onIce } from './layout.js';
import { mulberry32 } from './rng.js';
import { heightAt } from '../world/terrain.js';
import { snapshot } from './gameState.js';

export const MSG = {
  intro: 'Το Τάγμα φυλάκισε τα πνεύματα του δάσους. Πάρε τον πυρσό από τη φωτιά του χωριού.',
  torch: 'Πυρσός. Κάψε τους τρεις ναούς-φυλακές του Τάγματος.',
  sword: 'Σπαθί. Ο Ξένος δεν θα το χρειαστεί πια.',
  temple: (n) => `Το πνεύμα είναι ελεύθερο. (${n}/3)`,
  allBurned: 'Η Σφραγίδα του Βάλκρυμ έσπασε. Ο Κάρνβολντ σε περιμένει στα ερείπια.',
  duel: 'Κάρνβολντ: «Η μπάντα πέθανε τη νύχτα που έφυγα.»',
  alarmUp: 'Ο συναγερμός του Τάγματος ανεβαίνει.',
  alarmZero: 'Το Τάγμα έχασε τα ίχνη σου.',
  sealClosed: 'Η Σφραγίδα κρατά. Κάψε πρώτα τους ναούς.',
};
export const PROMPT = { enter: 'Μπες στο βαν', exit: 'Βγες', burn: 'Κράτα για να κάψεις', needTorch: 'Χρειάζεσαι πυρσό' };

export function createGame({ progress }) {
  const { world, seal, flora } = buildColliders();
  const listeners = [];
  const g = {
    progress, world, seal, flora, time: 0, rnd: mulberry32(99),
    hero: createHero(), van: createVan(LOC.van), inVehicle: false,
    alarm: createAlarm(), hidden: true, guards: [], rival: createRival(),
    temples: {}, deaths: 0, events: [], msg: null, prompt: null, hunterCd: 0, activeT: 0,
    input: { ax: 0, ay: 0, camYaw: Math.PI, held: { interact: false } },
    flags: { god: false, freeze: false }, sealMsgT: 0,
    emit(ev) { for (const l of listeners) l(ev); },
    on(fn) { listeners.push(fn); },
    log(s) { g.events.push(s); if (g.events.length > 30) g.events.shift(); },
    message(text) { g.msg = { text, t: MESSAGE_TIME }; g.emit({ type: 'message', text }); },
  };

  g.gateOpen = () => progress.rivalUnlocked() && !(g.rival.active && !g.rival.defeated);

  g.enemies = () => {
    const list = [];
    for (const gd of g.guards) if (gd.active && !gd.f.dead && !gd.removed) list.push({ kind: 'guard', ref: gd, x: gd.x, z: gd.z, r: GUARD.radius });
    const r = g.rival;
    if (r.active && !r.f.dead && r.state !== 'leapAir') list.push({ kind: 'rival', ref: r, x: r.x, z: r.z, r: RIVAL.radius });
    return list;
  };

  g.hitEnemy = (e, atk, nx, nz) => {
    const t = e.ref;
    const res = applyHit(t.f, atk);
    if (res.ignored) return;
    const kb = atk.knockback * (e.kind === 'rival' ? 0.35 : 1);
    t.kbx = nx * kb * 12; t.kbz = nz * kb * 12; // εκθετική απόσβεση 12/δ → απόσταση = kb
    const heavy = atk.kind === 'heavy';
    g.emit({ type: 'hit', target: e.kind, x: t.x, y: (t.y || 0) + 1.2, z: t.z, nx, nz, heavy, weapon: atk.weapon, damage: res.damage, killed: res.killed, ignited: res.ignited });
    if (atk.weapon !== 'van') g.emit({ type: 'sfx', name: atk.weapon === 'sword' ? 'hit_blade' : atk.weapon === 'torch' ? 'hit_wood' : 'hit_punch', volume: heavy ? 1 : 0.8 });
    if (res.ignited) g.emit({ type: 'sfx', name: 'ignite', volume: 0.6 });
    if (e.kind === 'guard') {
      g.guardHit(t);
      if (t.state !== 'chase' && t.state !== 'attack' && !res.killed) { t.lastSeen = { x: g.hero.x, z: g.hero.z }; }
      if (res.killed) g.guardKilled(t); else g.emit({ type: 'sfx', name: 'guard_hurt', volume: 0.7 });
    } else {
      rivalDamaged(g, t, res.damage);
      if (res.killed) g.rivalKilled(); else g.emit({ type: 'sfx', name: 'rival_hurt', volume: 0.6 });
    }
  };

  g.guardHit = (gd) => {
    const r = g.alarm.onGuardHit();
    if (r === 'up') alarmRaised();
    if (!['chase', 'attack', 'stagger'].includes(gd.state) || gd.state === 'stagger') gd.lastSeen = { x: g.hero.x, z: g.hero.z };
  };
  g.guardKilled = (gd) => {
    gd.state = 'dead'; gd.deadT = 0; gd.atk = null;
    g.emit({ type: 'sfx', name: 'guard_death', x: gd.x, z: gd.z });
    g.emit({ type: 'guardDeath', id: gd.id, x: gd.x, y: gd.y, z: gd.z });
  };

  function alarmRaised() {
    g.log(`alarm:${g.alarm.level}`);
    g.emit({ type: 'sfx', name: 'alarm_up' });
    g.message(MSG.alarmUp);
    alertNearby(g, g.hero.x, g.hero.z);
    g.hunterCd = 0;
  }

  g.rivalKilled = () => {
    const r = g.rival;
    if (r.defeated) return;
    r.defeated = true; r.state = 'dead'; r.defeatT = 0;
    progress.defeatRival(); progress.save();
    g.log('rival:defeated');
    g.emit({ type: 'sfx', name: 'rival_death' });
    g.emit({ type: 'rivalDefeated' });
    g.emit({ type: 'gate', open: true });
    g.emit({ type: 'sfx', name: 'gate_open' });
    for (const gd of g.guards) if (gd.group === 'rivalAdd' && !gd.f.dead) { gd.f.hp = 0; gd.f.dead = true; g.guardKilled(gd); }
  };

  g.heroDied = () => {
    const h = g.hero;
    if (h.dead) return;
    if (g.inVehicle) g.exitVan(true);
    cancelBurn(g);
    h.dead = true; h.deathT = 0; h.atk = null; h.f.hp = 0; h.f.dead = true;
    g.deaths++;
    g.log('death');
    g.emit({ type: 'sfx', name: 'player_death' });
    g.emit({ type: 'death' });
  };

  g.completeTemple = (id) => {
    if (!progress.burnTemple(id)) return;
    const st = g.temples[id];
    st.burned = true; st.progress = 0; st.burnedT = 0;
    const r = g.alarm.onTempleBurned();
    progress.save();
    g.log(`temple:${id}`);
    for (const s of ['ignite', 'temple_collapse', 'spirit_release']) g.emit({ type: 'sfx', name: s });
    g.emit({ type: 'templeBurned', id });
    g.message(MSG.temple(progress.burnedCount()));
    if (r === 'up') { g.log(`alarm:${g.alarm.level}`); g.emit({ type: 'sfx', name: 'alarm_up' }); alertNearby(g, g.hero.x, g.hero.z); g.hunterCd = 0; }
    if (progress.rivalUnlocked()) {
      g.emit({ type: 'sfx', name: 'gate_open' });
      g.emit({ type: 'gate', open: true });
      setTimeout0(() => g.message(MSG.allBurned));
    }
  };
  // Το μήνυμα 3/3 έρχεται μετά το «N/3» (χωρίς timers: στο επόμενο update)
  const pending = [];
  const setTimeout0 = (fn) => pending.push({ fn, t: 2.5 });

  // ---- βαν ----
  const vanBox = () => ({ x: g.van.x, z: g.van.z, hw: VAN.width / 2, hd: VAN.length / 2, rot: g.van.rotY });
  g.vanBox = vanBox;
  g.pushOutOfVan = (o, r) => {
    if (g.inVehicle && Math.abs(g.van.speed) > VAN.ramMinSpeed) return;
    const p = circleBoxPush(vanBox(), o.x, o.z, r);
    if (p) { o.x += p[0]; o.z += p[1]; }
  };
  g.enterVan = () => {
    const h = g.hero;
    cancelBurn(g);
    h.doorT = VAN.doorTime; h.vx = h.vz = 0; h.atk = null; h.sprint = false;
    h.rotY = Math.atan2(g.van.x - h.x, g.van.z - h.z);
    g.emit({ type: 'sfx', name: 'van_door' });
    g.log('van:enter');
  };
  g.finishEnterVan = () => { g.inVehicle = true; g.emit({ type: 'vanEnter' }); };
  g.exitVan = (force = false) => {
    const v = g.van, h = g.hero;
    if (!force && Math.abs(v.speed) >= VAN.exitMaxSpeed) return false;
    const tries = [[VAN.width / 2 + 1, 0.8], [-(VAN.width / 2 + 1), 0.8], [0, -(VAN.length / 2 + 1)], [0, VAN.length / 2 + 1]];
    let spot = null;
    for (const [lx, lz] of tries) {
      const [x, z] = toWorld({ x: v.x, z: v.z, rot: v.rotY }, lx, lz);
      if (world.free(x, z, HERO.radius) && x > WORLD.min.x && x < WORLD.max.x && z > WORLD.min.z && z < WORLD.max.z) { spot = [x, z]; break; }
    }
    if (!spot) spot = toWorld({ x: v.x, z: v.z, rot: v.rotY }, tries[0][0], tries[0][1]);
    g.inVehicle = false;
    placeHero(h, spot[0], spot[1], v.rotY);
    if (!force) { v.speed *= 0.3; }
    g.emit({ type: 'sfx', name: 'van_door' });
    g.emit({ type: 'vanExit' });
    g.log('van:exit');
    return true;
  };

  function updateVanSim(dt) {
    const v = g.van;
    if (g.inVehicle) updateVan(v, dt, { throttle: g.input.ay, steer: g.input.ax, ice: onIce(v.x, v.z) });
    else updateVan(v, dt, { ice: onIce(v.x, v.z) });
    // στατικά εμπόδια
    let hit = false;
    for (const lz of VAN_CIRCLES) {
      const [cx, cz] = toWorld({ x: v.x, z: v.z, rot: v.rotY }, 0, lz);
      const p = { x: cx, z: cz };
      if (world.resolve(p, VAN_CIRCLE_R, { vehicle: true })) { v.x += p.x - cx; v.z += p.z - cz; hit = true; }
    }
    const m = 2.6;
    const cx = Math.max(WORLD.min.x + m, Math.min(WORLD.max.x - m, v.x)), cz = Math.max(WORLD.min.z + m, Math.min(WORLD.max.z - m, v.z));
    if (cx !== v.x || cz !== v.z) { v.x = cx; v.z = cz; hit = true; }
    if (hit && Math.abs(v.speed) > 2) {
      const sp = Math.abs(v.speed);
      bounceVan(v);
      g.emit({ type: 'sfx', name: 'van_impact', volume: Math.min(1, sp / 15) });
      g.emit({ type: 'shake', t: 0.25, a: Math.min(0.3, sp / 50) });
    } else if (hit) { v.vx *= 0.5; v.vz *= 0.5; }
    // πρόσκρουση σε φρουρούς
    if (Math.abs(v.speed) > VAN.ramMinSpeed) {
      const box = vanBox();
      for (const gd of g.guards) {
        if (!gd.active || gd.f.dead || gd.ramCd > 0) continue;
        if (!circleBoxPush(box, gd.x, gd.z, GUARD.radius + 0.1)) continue;
        gd.ramCd = 1;
        const side = Math.sign((gd.x - v.x) * Math.cos(v.rotY) - (gd.z - v.z) * Math.sin(v.rotY)) || 1;
        const nx = Math.sin(v.rotY) * 0.7 + Math.cos(v.rotY) * side * 0.7, nz = Math.cos(v.rotY) * 0.7 - Math.sin(v.rotY) * side * 0.7;
        g.hitEnemy({ kind: 'guard', ref: gd, x: gd.x, z: gd.z, r: GUARD.radius }, { damage: VAN.ramDamage, knockback: VAN.ramKnockback, stun: 0.7, kind: 'heavy', weapon: 'van' }, nx, nz);
        v.speed *= VAN.ramSlow;
        g.emit({ type: 'sfx', name: 'van_impact' });
      }
    }
    if (g.inVehicle) { const h = g.hero; h.x = v.x; h.z = v.z; h.y = heightAt(v.x, v.z) + 0.6; h.rotY = v.rotY; h.speed = Math.abs(v.speed); }
  }

  g.collideHero = () => {
    const h = g.hero;
    world.resolve(h, HERO.radius);
    if (!g.inVehicle) g.pushOutOfVan(h, HERO.radius);
    h.x = Math.max(WORLD.min.x, Math.min(WORLD.max.x, h.x));
    h.z = Math.max(WORLD.min.z, Math.min(WORLD.max.z, h.z));
    // Σφραγίδα κλειστή: μήνυμα όταν την ακουμπάς
    if (seal.enabled !== false && Math.abs(h.x) < 4 && Math.abs(h.z - LOC.gate.z) < 1.8 && g.sealMsgT <= 0 && !progress.rivalUnlocked()) {
      g.sealMsgT = 6; g.message(MSG.sealClosed);
    }
  };

  g.onCamera = (x, z) => {
    const dx = x - g.hero.x, dz = z - g.hero.z;
    let d = Math.atan2(dx, dz) - g.input.camYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) < 1.15;
  };

  // ---- είσοδος ----
  g.press = (name) => {
    const h = g.hero;
    if (h.dead) return;
    if (name === 'interact') {
      if (g.inVehicle) { g.exitVan(); return; }
      if (h.doorT > 0) return;
      if (Math.hypot(h.x - g.van.x, h.z - g.van.z) <= VAN.enterDist) { g.enterVan(); return; }
      const t = nearestTemple(h, g);
      if (t) heroStartBurn(g, t);
      return;
    }
    if (g.inVehicle) {
      if (name === 'attack') {
        g.emit({ type: 'sfx', name: 'van_horn' });
        for (const gd of g.guards) {
          if (!gd.active || gd.f.dead || Math.hypot(gd.x - g.van.x, gd.z - g.van.z) > VAN.hornRadius) continue;
          if (gd.state === 'chase' || gd.state === 'attack') continue;
          gd.state = 'search'; gd.lastSeen = { x: g.van.x, z: g.van.z }; gd.searchT = GUARD.searchTime;
        }
      }
      return;
    }
    if (h.doorT > 0) return;
    heroPress(g, name);
  };
  g.setHeld = (name, down) => { g.input.held[name] = down; };
  g.setSprint = (on) => { g.hero.sprint = !!on; };

  function computePrompt() {
    const h = g.hero;
    if (h.dead) return null;
    if (g.inVehicle) return Math.abs(g.van.speed) < VAN.exitMaxSpeed ? PROMPT.exit : null;
    if (h.doorT > 0) return null;
    if (Math.hypot(h.x - g.van.x, h.z - g.van.z) <= VAN.enterDist) return PROMPT.enter;
    const t = nearestTemple(h, g);
    if (t) return h.weapon === 'torch' ? PROMPT.burn : PROMPT.needTorch;
    return null;
  }

  function checkPickups() {
    const h = g.hero;
    if (h.dead || g.inVehicle) return;
    for (const [id, loc, text] of [['torch', LOC.brazier, MSG.torch], ['sword', LOC.cairn, MSG.sword]]) {
      if (progress.data.weapons.includes(id)) continue;
      if (Math.hypot(h.x - loc.x, h.z - loc.z) > HERO.pickupRadius + 0.5) continue;
      progress.addWeapon(id); progress.save();
      cancelBurn(g);
      h.weapon = id; h.pickupT = HERO.pickupTime; h.atk = null; h.vx = h.vz = 0;
      g.log(`pickup:${id}`);
      g.emit({ type: 'sfx', name: 'pickup' }); g.emit({ type: 'pickup', id });
      g.message(text);
    }
  }

  function checkDuel() {
    const r = g.rival, h = g.hero;
    if (!progress.rivalUnlocked() || r.defeated || progress.data.rivalDefeated || r.active || h.dead || g.inVehicle) return;
    if (Math.hypot(h.x - LOC.arena.x, h.z - LOC.arena.z) < RIVAL.arenaR && h.z < LOC.gate.z - 2) {
      r.active = true; r.state = 'idle';
      g.log('rival:start');
      g.emit({ type: 'sfx', name: 'rival_scream' });
      g.emit({ type: 'gate', open: false });
      g.message(MSG.duel);
    }
  }

  function step(dt) {
    g.time += dt;
    for (let i = pending.length - 1; i >= 0; i--) { pending[i].t -= dt; if (pending[i].t <= 0) { pending[i].fn(); pending.splice(i, 1); } }
    g.sealMsgT = Math.max(0, g.sealMsgT - dt);
    if (g.msg) {
      g.msg.t -= dt; g.msg.age = (g.msg.age || 0) + dt;
      // ο παίκτης κινείται: το μήνυμα διαβάστηκε, φεύγει νωρίτερα
      if (g.hero.speed > 0.5 && g.msg.age > MESSAGE_MOVE.after) g.msg.t = Math.min(g.msg.t, MESSAGE_MOVE.rest);
      if (g.msg.t <= 0) g.msg = null;
    }
    seal.enabled = !g.gateOpen();
    updateVanSim(dt);
    heroUpdate(g, dt);
    g.activeT -= dt;
    if (g.activeT <= 0) { g.activeT = 0.25; updateActive(g); }
    guardsUpdate(g, dt);
    rivalUpdate(g, dt);
    updateHunters(g, dt);
    checkPickups();
    checkDuel();
    for (const id of TEMPLE_IDS) if (g.temples[id].burned) g.temples[id].burnedT += dt;
    // συναγερμός
    const h = g.hero;
    g.hidden = !g.guards.some((gd) => gd.active && !gd.f.dead && !gd.removed
      && (gd.canSee || Math.hypot(gd.x - h.x, gd.z - h.z) < ALARM.nearDist));
    const before = g.alarm.level;
    if (g.alarm.tick(dt, g.hidden && !h.dead) === 'down') {
      g.log(`alarm:${g.alarm.level}`);
      g.emit({ type: 'sfx', name: 'alarm_down' });
      if (g.alarm.level === 0 && before > 0) g.message(MSG.alarmZero);
    }
    // ζωή
    const inCombat = g.inCombat();
    if (!inCombat && !h.dead && h.f.hp < h.f.maxHp) h.f.hp = Math.min(h.f.maxHp, h.f.hp + HERO.heal * dt);
    g.prompt = computePrompt();
  }

  g.inCombat = () => {
    const h = g.hero;
    if (g.time - h.lastCombat < HERO.combatWindow) return true;
    return g.guards.some((gd) => gd.active && !gd.f.dead && (gd.state === 'chase' || gd.state === 'attack')
      && Math.hypot(gd.x - h.x, gd.z - h.z) < HERO.combatChaseDist);
  };

  g.update = (dt) => {
    let left = Math.min(dt, 1);
    while (left > 1e-6) { const s = Math.min(SIM.subStep, left); step(s); left -= s; }
  };

  // ---- νέο παιχνίδι / respawn ----
  g.reset = () => {
    g.time = 0; g.deaths = 0; g.events = []; g.msg = null;
    g.hero = createHero();
    const w = progress.data.weapons;
    g.hero.weapon = w.includes('torch') ? 'torch' : w.includes('sword') ? 'sword' : 'fists';
    resetVan(g.van, LOC.van); g.inVehicle = false;
    g.alarm.reset();
    g.guards = initialGuards();
    resetRival(g.rival);
    if (progress.data.rivalDefeated) { g.rival.defeated = true; g.rival.f.dead = true; g.rival.f.hp = 0; }
    for (const id of TEMPLE_IDS) g.temples[id] = { burned: !!progress.data.temples[id], progress: 0, burnedT: 999 };
    pending.length = 0;
    updateActive(g);
    g.emit({ type: 'reset' });
    g.emit({ type: 'camReset', yaw: g.hero.rotY });
  };

  g.respawn = () => {
    const h = g.hero, weapon = h.weapon;
    g.hero = createHero(); g.hero.weapon = progress.data.weapons.includes(weapon) ? weapon : 'fists';
    resetVan(g.van, LOC.van); g.inVehicle = false;
    g.alarm.reset();
    g.guards = g.guards.filter((gd) => gd.group !== 'hunter' && gd.group !== 'debug' && gd.group !== 'rivalAdd');
    for (const gd of g.guards) {
      const temple = TEMPLES[gd.group];
      if (gd.group === 'path' || (temple && !g.temples[gd.group].burned)) respawnGuard(gd);
      else if (!gd.f.dead) respawnGuard(gd);
    }
    for (const id of TEMPLE_IDS) g.temples[id].progress = 0;
    if (!g.rival.defeated) resetRival(g.rival);
    g.input.held.interact = false;
    updateActive(g);
    g.log('respawn');
    g.emit({ type: 'respawn' });
    g.emit({ type: 'camReset', yaw: g.hero.rotY });
  };

  g.state = () => snapshot(g);
  g.TEMPLE = TEMPLE;
  g.reset();
  return g;
}
