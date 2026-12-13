// Φρουροί του Τάγματος: αντίληψη, κατάσταση, επιθέσεις, κυνηγοί, όριο ενεργών.
// Καθαρή λογική πάνω στο `g` (βλ. game.js).
import { GUARD, ALARM, WORLD } from './tuning.js';
import { createFighter, tickFighter } from './combat.js';
import { heightAt } from '../world/terrain.js';
import { TEMPLES, inForest } from './layout.js';
import { heroTakeHit, yawOf } from './hero.js';

let nextId = 1;

export function createGuard({ type = 'acolyte', x, z, group = 'debug', patrol = null, state = 'idle', hunter = false }) {
  const T = GUARD[type] || GUARD.acolyte;
  return {
    id: `g${nextId++}`, type: GUARD[type] ? type : 'acolyte', group, patrol, hunter, leaving: false,
    home: { x, z }, x, z, y: heightAt(x, z), rotY: Math.PI * 2 * ((nextId * 0.618) % 1),
    f: createFighter({ maxHp: T.hp }), state, react: 0, lastSeen: null, lostT: 0, searchT: 0,
    atk: null, atkCd: 0, active: true, deadT: 0, kbx: 0, kbz: 0, canSee: false, patrolT: Math.random() * 6,
    circle: Math.random() * 6.28, huntT: 0, huntX: x, huntZ: z, speed: 0, ramCd: 0, removed: false,
  };
}

/** Αρχική τοποθέτηση (8 φρουροί). */
export function initialGuards() {
  const F = TEMPLES.forest, L = TEMPLES.lake, J = TEMPLES.fjord;
  const circle = (t, r, dir) => ({ kind: 'circle', cx: t.x, cz: t.z, r, dir });
  const line = (a, b) => ({ kind: 'line', a, b });
  return [
    createGuard({ type: 'acolyte', x: F.x + 10, z: F.z, group: 'forest', patrol: circle(F, 10, 1), state: 'patrol' }),
    createGuard({ type: 'warden', x: F.x - 10, z: F.z, group: 'forest', patrol: circle(F, 10, -1), state: 'patrol' }),
    createGuard({ type: 'acolyte', x: L.x + 14, z: L.z, group: 'lake', patrol: circle(L, 14, 1), state: 'patrol' }),
    createGuard({ type: 'warden', x: L.x, z: L.z + 7, group: 'lake', patrol: circle(L, 7, -1), state: 'patrol' }),
    createGuard({ type: 'acolyte', x: J.x + 5, z: J.z + 6, group: 'fjord', patrol: line([J.x + 5, J.z + 6], [-112, -8]), state: 'patrol' }),
    createGuard({ type: 'warden', x: J.x - 6, z: J.z + 2, group: 'fjord', patrol: line([J.x - 6, J.z + 2], [J.x + 6, J.z - 7]), state: 'patrol' }),
    createGuard({ type: 'acolyte', x: 55, z: -15, group: 'path', patrol: line([55, -15], [50, -90]), state: 'patrol' }),
    createGuard({ type: 'acolyte', x: 50, z: -90, group: 'path', patrol: line([50, -90], [55, -15]), state: 'patrol' }),
  ];
}

export function respawnGuard(gd) {
  const T = GUARD[gd.type];
  Object.assign(gd, { x: gd.home.x, z: gd.home.z, y: heightAt(gd.home.x, gd.home.z), f: createFighter({ maxHp: T.hp }), state: gd.patrol ? 'patrol' : 'idle', atk: null, atkCd: 0, deadT: 0, lastSeen: null, lostT: 0, kbx: 0, kbz: 0, react: 0 });
}

const alive = (gd) => !gd.f.dead && !gd.removed;
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function sightParams(g) {
  const L = ALARM.levels[g.alarm.level];
  const mul = inForest(g.hero.x, g.hero.z) ? ALARM.forestSightMul : 1;
  return { range: L.sight * mul, half: ((L.fov / 2) * Math.PI) / 180, react: L.react };
}

function sees(g, gd, sp) {
  const h = g.hero;
  if (h.dead) return false;
  const dx = h.x - gd.x, dz = h.z - gd.z, d = Math.hypot(dx, dz);
  if (d > sp.range) return false;
  if (d > 2.5 && Math.abs(angDiff(yawOf(dx, dz), gd.rotY)) > sp.half) return false;
  return !g.world.blocked(gd.x, gd.z, h.x, h.z);
}

function moveToward(g, gd, tx, tz, speed, dt, stopAt = 0) {
  const dx = tx - gd.x, dz = tz - gd.z, d = Math.hypot(dx, dz);
  if (d <= stopAt + 0.05) { gd.speed = 0; return true; }
  const step = Math.min(speed * dt, d - stopAt);
  gd.x += (dx / d) * step; gd.z += (dz / d) * step;
  turnTo(gd, yawOf(dx, dz), dt);
  gd.speed = speed;
  return false;
}
function turnTo(gd, yaw, dt, rate = 8) {
  const d = angDiff(yaw, gd.rotY), s = rate * dt;
  gd.rotY += Math.abs(d) <= s ? d : Math.sign(d) * s;
}

function patrolStep(g, gd, dt) {
  const p = gd.patrol;
  if (!p) { gd.speed = 0; return; }
  if (p.kind === 'circle') {
    const ang = Math.atan2(gd.z - p.cz, gd.x - p.cx) + (p.dir * 0.9) / p.r;
    moveToward(g, gd, p.cx + Math.cos(ang) * p.r, p.cz + Math.sin(ang) * p.r, GUARD.patrolSpeed, dt);
  } else {
    gd.patrolT = gd.patrolT ?? 0;
    const tgt = gd.patrolLeg ? p.a : p.b;
    if (moveToward(g, gd, tgt[0], tgt[1], GUARD.patrolSpeed, dt, 0.5)) gd.patrolLeg = !gd.patrolLeg;
  }
}

function setAlert(g, gd, sp) {
  gd.state = 'alert'; gd.react = sp.react;
  gd.lastSeen = { x: g.hero.x, z: g.hero.z };
  g.emit({ type: 'sfx', name: 'guard_alert', x: gd.x, z: gd.z });
}

function attackTokensUsed(g) { return g.guards.filter((o) => alive(o) && o.active && o.state === 'attack').length; }

function guardAI(g, gd, dt, sp) {
  const h = g.hero, T = GUARD[gd.type];
  const dx = h.x - gd.x, dz = h.z - gd.z, dist = Math.hypot(dx, dz);
  gd.canSee = sees(g, gd, sp);
  if (gd.canSee) { gd.lastSeen = { x: h.x, z: h.z }; gd.lostT = 0; }
  gd.atkCd = Math.max(0, gd.atkCd - dt);
  if (gd.f.stun > 0) { gd.state = 'stagger'; gd.atk = null; gd.speed = 0; return; }
  if (gd.state === 'stagger') gd.state = h.dead ? 'search' : 'chase';
  if (h.dead && ['chase', 'attack', 'alert'].includes(gd.state)) { gd.state = 'search'; gd.searchT = GUARD.searchTime; gd.atk = null; }

  switch (gd.state) {
    case 'idle': case 'patrol':
      if (gd.canSee) { setAlert(g, gd, sp); break; }
      if (gd.hunter) huntStep(g, gd, dt);
      else if (gd.state === 'patrol') patrolStep(g, gd, dt); else gd.speed = 0;
      break;
    case 'alert':
      turnTo(gd, yawOf(dx, dz), dt); gd.speed = 0;
      gd.react -= dt;
      if (gd.react <= 0) gd.state = 'chase';
      break;
    case 'search': {
      if (gd.canSee) { setAlert(g, gd, sp); break; }
      const t = gd.lastSeen || gd.home;
      if (moveToward(g, gd, t.x, t.z, GUARD.chaseSpeed * 0.7, dt, 1)) {
        gd.searchT -= dt; gd.rotY += dt * 1.2;
        if (gd.searchT <= 0) { gd.state = 'patrol'; gd.lastSeen = null; if (!gd.patrol && !gd.hunter) gd.patrol = { kind: 'line', a: [gd.home.x, gd.home.z], b: [gd.home.x + 0.1, gd.home.z] }; }
      }
      break;
    }
    case 'chase': {
      if (!gd.canSee) {
        gd.lostT += dt;
        if (gd.lostT > GUARD.loseSight) { gd.state = 'search'; gd.searchT = GUARD.searchTime; break; }
      }
      const reach = T.reach * 0.85;
      const driverOk = !g.inVehicle || Math.abs(g.van.speed) < 2;
      if (dist <= reach && gd.atkCd <= 0 && driverOk && attackTokensUsed(g) < GUARD.attackTokens) {
        gd.state = 'attack'; gd.atk = { t: 0, hit: false }; gd.speed = 0;
        break;
      }
      const tgt = gd.canSee || dist < 4 || !gd.lastSeen ? h : gd.lastSeen;
      const speed = gd.hunter ? GUARD.hunterSpeed : GUARD.chaseSpeed;
      if (dist < GUARD.circleDist + 0.6 && (gd.atkCd > 0 || attackTokensUsed(g) >= GUARD.attackTokens)) {
        gd.circle += dt * 0.6;
        const ang = Math.atan2(gd.z - h.z, gd.x - h.x) + 0.4;
        moveToward(g, gd, h.x + Math.cos(ang) * GUARD.circleDist, h.z + Math.sin(ang) * GUARD.circleDist, GUARD.patrolSpeed * 1.5, dt);
        turnTo(gd, yawOf(dx, dz), dt);
      } else moveToward(g, gd, tgt.x, tgt.z, speed, dt, Math.min(reach * 0.8, 1.2));
      break;
    }
    case 'attack': {
      const a = gd.atk; a.t += dt; gd.speed = 0;
      if (a.t < T.windup * 0.7) turnTo(gd, yawOf(dx, dz), dt, 5);
      if (!a.hit && a.t >= T.windup) {
        a.hit = true;
        const fx = Math.sin(gd.rotY), fz = Math.cos(gd.rotY);
        const cos = dist > 1e-3 ? (dx * fx + dz * fz) / dist : 1;
        const tx = g.inVehicle ? g.van.x : h.x, tz = g.inVehicle ? g.van.z : h.z;
        const dd = g.inVehicle ? Math.max(0, Math.hypot(tx - gd.x, tz - gd.z) - 1.2) : dist;
        if (dd <= T.reach + 0.4 && (g.inVehicle || cos > Math.cos(GUARD.attackArc))) {
          heroTakeHit(g, { damage: T.damage, knockback: 0.4, fromX: gd.x, fromZ: gd.z, source: gd.type });
        }
        g.emit({ type: 'sfx', name: gd.type === 'warden' ? 'swing_heavy' : 'swing_light', x: gd.x, z: gd.z, volume: 0.7 });
      }
      if (a.t >= T.windup + T.active + T.recovery) { gd.atk = null; gd.atkCd = T.between - T.recovery; gd.state = 'chase'; }
      break;
    }
    default: break;
  }
}

function huntStep(g, gd, dt) {
  const h = g.hero;
  if (gd.leaving) {
    const dx = gd.x - h.x, dz = gd.z - h.z, d = Math.hypot(dx, dz) || 1;
    moveToward(g, gd, gd.x + (dx / d) * 10, gd.z + (dz / d) * 10, GUARD.hunterSpeed, dt);
    return;
  }
  gd.huntT -= dt;
  if (gd.huntT <= 0) {
    gd.huntT = ALARM.hunterRetarget;
    const a = g.rnd() * Math.PI * 2, r = g.rnd() * ALARM.hunterJitter;
    gd.huntX = h.x + Math.cos(a) * r; gd.huntZ = h.z + Math.sin(a) * r;
  }
  moveToward(g, gd, gd.huntX, gd.huntZ, GUARD.hunterSpeed, dt, 1);
}

/** Ενεργοποίηση έως 8: προτεραιότητα σε όσους κυνηγούν, μετά οι πλησιέστεροι. */
export function updateActive(g) {
  const h = g.hero;
  const cand = g.guards.filter((gd) => !gd.removed && !gd.f.dead);
  for (const gd of cand) gd._d = Math.hypot(gd.x - h.x, gd.z - h.z);
  const want = cand.filter((gd) => gd._d < GUARD.activeDist || gd.group === 'rivalAdd');
  want.sort((a, b) => (Number(b.state === 'chase' || b.state === 'attack') - Number(a.state === 'chase' || a.state === 'attack')) || a._d - b._d);
  const on = new Set(want.slice(0, GUARD.maxActive));
  for (const gd of g.guards) {
    if (gd.f.dead) gd.active = !gd.removed && gd.deadT < GUARD.deadTime;
    else gd.active = on.has(gd);
  }
}

export function activeAliveCount(g) { return g.guards.filter((gd) => gd.active && alive(gd)).length; }

export function guardsUpdate(g, dt) {
  const sp = sightParams(g);
  const h = g.hero;
  for (const gd of g.guards) {
    if (gd.removed) continue;
    if (gd.f.dead) {
      gd.deadT += dt; gd.speed = 0;
      // επανεμφάνιση φρουρών περιπολίας/ναών
      const temple = TEMPLES[gd.group];
      const canRespawn = (gd.group === 'path' || (temple && !g.temples[gd.group].burned));
      if (canRespawn && gd.deadT > GUARD.respawnTime && Math.hypot(gd.home.x - h.x, gd.home.z - h.z) > GUARD.respawnFar) respawnGuard(gd);
      else if (!canRespawn && gd.deadT > GUARD.deadTime + 1) gd.removed = true;
      continue;
    }
    if (!gd.active) { gd.canSee = false; continue; }
    // knockback (και με παγωμένο AI)
    if (gd.kbx || gd.kbz) {
      gd.x += gd.kbx * dt; gd.z += gd.kbz * dt;
      const k = Math.exp(-12 * dt); gd.kbx *= k; gd.kbz *= k;
      if (Math.hypot(gd.kbx, gd.kbz) < 0.05) { gd.kbx = 0; gd.kbz = 0; }
    }
    gd.ramCd = Math.max(0, gd.ramCd - dt);
    const burnDmg = tickFighter(gd.f, dt);
    if (burnDmg > 0 && gd.f.dead) g.guardKilled(gd);
    if (gd.f.dead) continue;
    if (!g.flags.freeze) guardAI(g, gd, dt, sp); else { gd.canSee = false; gd.speed = 0; }
    // όρια και συγκρούσεις
    g.world.resolve(gd, GUARD.radius);
    gd.x = Math.max(WORLD.min.x + 0.5, Math.min(WORLD.max.x, gd.x));
    gd.z = Math.max(WORLD.min.z, Math.min(WORLD.max.z, gd.z));
    g.pushOutOfVan(gd, GUARD.radius);
    if (!h.dead && !g.inVehicle) {
      const dx = gd.x - h.x, dz = gd.z - h.z, d = Math.hypot(dx, dz), R = GUARD.radius + 0.4;
      if (d < R && d > 1e-4) { gd.x = h.x + (dx / d) * R; gd.z = h.z + (dz / d) * R; }
    }
    gd.y = heightAt(gd.x, gd.z);
  }
  // διαχωρισμός μεταξύ φρουρών
  const act = g.guards.filter((gd) => gd.active && alive(gd));
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    const a = act[i], b = act[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), R = GUARD.radius * 2;
    if (d < R) { const p = (R - (d || 0.01)) / 2, nx = d ? dx / d : 1, nz = d ? dz / d : 0; a.x -= nx * p; a.z -= nz * p; b.x += nx * p; b.z += nz * p; }
  }
}

/** Κυνηγοί: όσοι χρειάζονται για το επίπεδο, εκτός οπτικού πεδίου κάμερας, 35-45 μ. */
export function updateHunters(g, dt) {
  const need = ALARM.levels[g.alarm.level].hunters;
  const hunters = g.guards.filter((gd) => gd.hunter && alive(gd));
  const staying = hunters.filter((gd) => !gd.leaving);
  // περισσότεροι από όσους χρειάζονται → φεύγουν (όσοι δεν κυνηγούν ήδη)
  for (let i = need; i < staying.length; i++) staying[i].leaving = true;
  for (const gd of hunters) {
    if (!gd.leaving) continue;
    const d = Math.hypot(gd.x - g.hero.x, gd.z - g.hero.z);
    if (d > ALARM.hunterLeaveDist || (d > 25 && !g.onCamera(gd.x, gd.z))) gd.removed = true;
  }
  g.hunterCd = Math.max(0, (g.hunterCd || 0) - dt);
  let have = staying.filter((gd) => !gd.leaving).length;
  while (have < need && g.hunterCd <= 0 && activeAliveCount(g) < GUARD.maxActive) {
    const p = findHunterSpot(g);
    if (!p) break;
    const gd = createGuard({ type: g.rnd() < 0.5 ? 'acolyte' : 'warden', x: p.x, z: p.z, group: 'hunter', state: 'patrol', hunter: true });
    gd.rotY = yawOf(g.hero.x - p.x, g.hero.z - p.z);
    g.guards.push(gd); have++;
    updateActive(g);
  }
}

function findHunterSpot(g) {
  const h = g.hero;
  for (let i = 0; i < 30; i++) {
    const back = g.input.camYaw + Math.PI + (g.rnd() - 0.5) * Math.PI * 1.1;
    const r = ALARM.hunterMin + g.rnd() * (ALARM.hunterMax - ALARM.hunterMin);
    const x = h.x + Math.sin(back) * r, z = h.z + Math.cos(back) * r;
    if (x < WORLD.min.x + 5 || x > WORLD.max.x - 2 || z < WORLD.min.z + 2 || z > WORLD.max.z - 2) continue;
    if (g.onCamera(x, z)) continue;
    if (!g.world.free(x, z, GUARD.radius + 0.3)) continue;
    return { x, z };
  }
  return null;
}

/** Όσοι είναι σε 60 μ. από τον ήρωα πάνε στο σημείο όπου τον είδαν τελευταία. */
export function alertNearby(g, x, z, radius = ALARM.investigateDist) {
  for (const gd of g.guards) {
    if (!gd.active || !alive(gd) || ['chase', 'attack', 'alert', 'stagger'].includes(gd.state)) continue;
    if (Math.hypot(gd.x - x, gd.z - z) > radius) continue;
    gd.state = 'search'; gd.lastSeen = { x, z }; gd.searchT = GUARD.searchTime;
  }
}
