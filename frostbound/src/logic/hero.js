// Ήρωας: κίνηση, άλμα, roll, επιθέσεις, μάζεμα όπλων, κάψιμο ναών. Καθαρή λογική·
// δουλεύει πάνω στο αντικείμενο του παιχνιδιού `g` (βλ. game.js).
import { HERO, WEAPON_ORDER, TEMPLE, WORLD } from './tuning.js';
import { createFighter, startAttack, startRoll, rolling, invulnerable, tickFighter, applyHit } from './combat.js';
import { heightAt } from '../world/terrain.js';
import { LOC, TEMPLES, TEMPLE_IDS } from './layout.js';

export function createHero() {
  return {
    x: LOC.start.x, y: 0, z: LOC.start.z, vx: 0, vz: 0, vy: 0, rotY: LOC.start.rotY,
    onGround: true, speed: 0, f: createFighter({ maxHp: HERO.maxHp }),
    sprint: false, stickWas: false, action: 'idle', atk: null, buffer: null,
    rollX: 0, rollZ: 1, pickupT: 0, burnId: null, dead: false, deathT: 0, stepT: 0,
    landT: 0, doorT: 0, weapon: 'fists', lastCombat: -99, airT: 0,
  };
}

export function placeHero(h, x, z, rotY) {
  Object.assign(h, { x, z, y: heightAt(x, z), vx: 0, vz: 0, vy: 0, rotY, onGround: true, speed: 0, atk: null, buffer: null, pickupT: 0, burnId: null, doorT: 0, airT: 0 });
  h.f.roll = -1; h.f.stun = 0; h.f.cooldown = 0;
}

const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const yawOf = (dx, dz) => Math.atan2(dx, dz);

/** Διάνυσμα κίνησης από joystick, σχετικό με την κάμερα. */
export function stickWorld(ax, ay, camYaw) {
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  return [fx * ay + rx * ax, fz * ay + rz * ax];
}

export function nearestTemple(h, g) {
  let best = null, bd = Infinity;
  for (const id of TEMPLE_IDS) {
    if (g.temples[id].burned) continue;
    const t = TEMPLES[id], d = Math.hypot(h.x - t.x, h.z - t.z);
    if (d < bd) { bd = d; best = id; }
  }
  return best && bd <= TEMPLE.burnDist ? best : null;
}

export function cancelBurn(g) {
  const h = g.hero;
  if (h.burnId) { g.temples[h.burnId].progress = 0; h.burnId = null; }
}

function canAct(h) { return !h.dead && !h.doorT && h.f.stun <= 0 && h.pickupT <= 0; }

function tryAttack(g, kind) {
  const h = g.hero;
  if (!canAct(h) || h.burnId || h.atk || rolling(h.f)) return false;
  const def = startAttack(h.f, h.weapon, kind);
  if (!def) return false;
  // Στόχευση: πλησιέστερος εχθρός σε 3.5 μ. και ±60° από joystick ή κάμερα
  const [mx, mz] = stickWorld(g.input.ax, g.input.ay, g.input.camYaw);
  const moving = Math.hypot(g.input.ax, g.input.ay) >= HERO.deadzone;
  const ref = moving ? yawOf(mx, mz) : g.input.camYaw;
  let best = null, bd = HERO.aimDist;
  for (const e of g.enemies()) {
    const d = Math.hypot(e.x - h.x, e.z - h.z);
    if (d < bd && Math.abs(angDiff(yawOf(e.x - h.x, e.z - h.z), ref)) <= HERO.aimArc) { bd = d; best = e; }
  }
  if (best) h.rotY = yawOf(best.x - h.x, best.z - h.z);
  else if (moving) h.rotY = ref;
  h.atk = { def, t: 0, hit: false, kind };
  h.buffer = null;
  cancelBurn(g);
  g.emit({ type: 'sfx', name: kind === 'heavy' ? 'swing_heavy' : (h.weapon === 'torch' ? 'torch_whoosh' : 'swing_light') });
  return true;
}

function strike(g) {
  const h = g.hero, a = h.atk.def;
  const fx = Math.sin(h.rotY), fz = Math.cos(h.rotY);
  let any = false;
  for (const e of g.enemies()) {
    const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz);
    if (d > a.reach + e.r) continue;
    const cos = d > 1e-4 ? (dx * fx + dz * fz) / d : 1;
    if (d > 0.7 && Math.acos(Math.max(-1, Math.min(1, cos))) > a.arc / 2) continue;
    g.hitEnemy(e, a, d > 1e-4 ? dx / d : fx, d > 1e-4 ? dz / d : fz);
    any = true;
  }
  if (any) h.lastCombat = g.time;
}

/** Πάτημα κουμπιού (edge) από τον παίκτη. */
export function heroPress(g, name) {
  const h = g.hero;
  if (h.dead) return;
  if (name === 'attack' || name === 'heavy') {
    if (!tryAttack(g, name === 'attack' ? 'light' : 'heavy')) h.buffer = { kind: name === 'attack' ? 'light' : 'heavy', t: HERO.buffer };
  } else if (name === 'jump') {
    if (h.onGround && canAct(h) && !h.atk && !rolling(h.f) && !h.burnId) {
      h.vy = HERO.jumpV; h.onGround = false; h.airT = 0;
      g.emit({ type: 'sfx', name: 'jump' });
    }
  } else if (name === 'roll') {
    if (!canAct(h) || h.burnId) return;
    if (h.atk && h.atk.t < h.atk.def.windup + h.atk.def.active) return; // το roll ακυρώνει μόνο το recovery
    if (!startRoll(h.f)) return;
    h.atk = null; h.buffer = null;
    const [mx, mz] = stickWorld(g.input.ax, g.input.ay, g.input.camYaw);
    const m = Math.hypot(mx, mz);
    if (Math.hypot(g.input.ax, g.input.ay) >= HERO.deadzone && m > 0) { h.rollX = mx / m; h.rollZ = mz / m; h.rotY = yawOf(mx, mz); } else { h.rollX = Math.sin(h.rotY); h.rollZ = Math.cos(h.rotY); }
    g.emit({ type: 'sfx', name: 'roll' });
  } else if (name === 'weapon') {
    if (h.atk) return;
    const owned = WEAPON_ORDER.filter((w) => g.progress.data.weapons.includes(w));
    const next = owned[(owned.indexOf(h.weapon) + 1) % owned.length];
    if (next !== h.weapon) { h.weapon = next; cancelBurn(g); g.emit({ type: 'sfx', name: 'weapon_switch' }); }
  }
}

/** Ο ήρωας δέχεται χτύπημα. → true αν πέρασε */
export function heroTakeHit(g, { damage, knockback = 0, fromX, fromZ, source = 'guard' }) {
  const h = g.hero;
  if (h.dead || g.flags.god) return false;
  if (g.inVehicle && Math.abs(g.van.speed) >= 2) return false;
  if (invulnerable(h.f)) return false;
  const r = applyHit(h.f, { damage, stun: g.inVehicle ? 0 : HERO.hitStun });
  if (r.ignored) return false;
  h.f.iframes = HERO.hitStun + HERO.hitIFrames;
  h.lastCombat = g.time;
  h.atk = null;
  cancelBurn(g);
  if (knockback && !g.inVehicle) {
    const dx = h.x - fromX, dz = h.z - fromZ, d = Math.hypot(dx, dz) || 1;
    h.vx = (dx / d) * knockback * 4; h.vz = (dz / d) * knockback * 4;
  }
  g.emit({ type: 'heroHit', damage: r.damage, x: h.x, y: h.y + 1.2, z: h.z, source });
  g.emit({ type: 'sfx', name: 'player_hurt' });
  if (h.f.dead) g.heroDied();
  return true;
}

function updateBurn(g, dt, moving) {
  const h = g.hero;
  if (!h.burnId) return;
  const t = TEMPLES[h.burnId], st = g.temples[h.burnId];
  const ok = g.input.held.interact && h.weapon === 'torch' && !st.burned && Math.hypot(h.x - t.x, h.z - t.z) <= TEMPLE.burnDist && !moving && !h.dead;
  if (!ok) { cancelBurn(g); return; }
  h.rotY = yawOf(t.x - h.x, t.z - h.z);
  st.progress = Math.min(1, st.progress + dt / TEMPLE.burnTime);
  if (st.progress >= 1) { const id = h.burnId; h.burnId = null; g.completeTemple(id); }
}

export function heroStartBurn(g, id) {
  const h = g.hero;
  if (h.dead || h.atk || rolling(h.f) || h.weapon !== 'torch' || g.temples[id].burned) return false;
  h.burnId = id; g.temples[id].progress = 0;
  h.vx = 0; h.vz = 0;
  return true;
}

export function groundAt(x, z) { return heightAt(x, z); }

export function heroUpdate(g, dt) {
  const h = g.hero, f = h.f;
  tickFighter(f, dt);
  if (h.dead) { h.deathT += dt; h.speed = 0; h.action = 'dead'; h.vx *= 0.9; h.vz *= 0.9; settle(h, dt); return; }
  if (g.inVehicle) { h.action = 'drive'; return; }
  if (h.doorT > 0) {
    h.doorT -= dt; h.action = 'idle';
    if (h.doorT <= 0) { h.doorT = 0; g.finishEnterVan(); }
    return;
  }
  if (h.pickupT > 0) h.pickupT = Math.max(0, h.pickupT - dt);

  const { ax, ay, camYaw } = g.input;
  const mag = Math.min(1, Math.hypot(ax, ay));
  const moving = mag >= HERO.deadzone;
  if (!moving && h.stickWas) h.sprint = false;
  h.stickWas = moving;
  let [wx, wz] = stickWorld(ax, ay, camYaw);
  const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
  let target = !moving ? 0 : mag <= HERO.runAt ? HERO.walk : (h.sprint ? HERO.sprint : HERO.run);
  if (h.x < WORLD.shallowX) target *= WORLD.shallowMul;

  updateBurn(g, dt, moving);
  if (h.buffer) { h.buffer.t -= dt; if (h.buffer.t <= 0) h.buffer = null; else if (!h.atk && f.cooldown <= 0) tryAttack(g, h.buffer.kind); }

  let tvx = wx * target, tvz = wz * target, turn = moving, accelMul = 1;
  if (rolling(f)) {
    const sp = HERO.rollDist / HERO.rollTime;
    h.vx = h.rollX * sp; h.vz = h.rollZ * sp; tvx = h.vx; tvz = h.vz; turn = false;
  } else if (f.stun > 0) { tvx = 0; tvz = 0; turn = false; }
  else if (h.atk) {
    const a = h.atk, d = a.def;
    a.t += dt;
    if (!a.hit && a.t >= d.windup) { a.hit = true; strike(g); }
    tvx *= HERO.attackMoveMul; tvz *= HERO.attackMoveMul; turn = false;
    if (a.t < d.windup + d.active) {
      const lunge = (a.kind === 'heavy' ? HERO.lungeHeavy : HERO.lungeLight) / (d.windup + d.active);
      tvx += Math.sin(h.rotY) * lunge; tvz += Math.cos(h.rotY) * lunge; accelMul = 4;
    }
    if (a.t >= d.windup + d.active + d.recovery) h.atk = null;
  } else if (h.pickupT > 0 || h.burnId) { tvx = 0; tvz = 0; turn = false; }

  if (!rolling(f)) {
    const ctrl = h.onGround ? 1 : HERO.airControl;
    const dvx = tvx - h.vx, dvz = tvz - h.vz, dl = Math.hypot(dvx, dvz);
    const rate = (Math.hypot(tvx, tvz) > Math.hypot(h.vx, h.vz) ? HERO.accel : HERO.decel) * ctrl * accelMul * dt;
    if (dl <= rate) { h.vx = tvx; h.vz = tvz; } else { h.vx += (dvx / dl) * rate; h.vz += (dvz / dl) * rate; }
  }
  if (turn) {
    const d = angDiff(yawOf(wx, wz), h.rotY), step = HERO.turnRate * dt;
    h.rotY += Math.abs(d) <= step ? d : Math.sign(d) * step;
  }
  h.x += h.vx * dt; h.z += h.vz * dt;
  g.collideHero();
  settle(h, dt, g);
  h.speed = Math.hypot(h.vx, h.vz);

  // βήματα
  if (h.onGround && h.speed > 1 && !rolling(f)) {
    h.stepT -= dt;
    if (h.stepT <= 0) {
      h.stepT = h.speed > 6.5 ? HERO.steps.sprint : h.speed > 3 ? HERO.steps.run : HERO.steps.walk;
      g.emit({ type: 'step', x: h.x, z: h.z });
    }
  } else h.stepT = 0;

  h.action = h.f.stun > 0 ? 'hit' : rolling(f) ? 'roll' : h.atk ? (h.atk.kind === 'heavy' ? 'heavy' : 'attack')
    : h.burnId ? 'burn' : h.pickupT > 0 ? 'pickup' : !h.onGround ? (h.vy > 0 ? 'jump' : 'fall')
    : h.speed < 0.3 ? 'idle' : h.speed > 6.5 ? 'sprint' : h.speed > 3 ? 'run' : 'walk';
}

function settle(h, dt, g) {
  const gy = heightAt(h.x, h.z);
  if (!h.onGround || h.vy > 0) {
    h.vy -= HERO.gravity * dt; h.y += h.vy * dt; h.airT += dt;
    if (h.y <= gy) {
      h.y = gy; const hard = h.vy < -4; h.vy = 0;
      if (!h.onGround) { h.onGround = true; if (g) g.emit({ type: 'sfx', name: 'land', volume: hard ? 1 : 0.5 }); }
    }
  } else if (h.y - gy > 0.6) { h.onGround = false; h.vy = 0; } else h.y = gy;
}
