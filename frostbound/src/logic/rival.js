// Ο Αντίπαλος, Κάρνβολντ: μονομαχία στην αυλή του Βάλκρυμ. Καθαρή λογική πάνω στο `g`.
import { RIVAL } from './tuning.js';
import { createFighter, tickFighter } from './combat.js';
import { LOC } from './layout.js';
import { heightAt } from '../world/terrain.js';
import { heroTakeHit, yawOf } from './hero.js';
import { createGuard, updateActive } from './guards.js';

export function createRival() {
  const s = LOC.rivalSpawn;
  return {
    x: s.x, z: s.z, y: 0, rotY: s.rotY, f: createFighter({ maxHp: RIVAL.hp }), state: 'idle', t: 0,
    active: false, defeated: false, phase: 1, poise: [], leapCd: 2, screamCd: RIVAL.scream.every * 0.6,
    landX: 0, landZ: 0, fromX: 0, fromZ: 0, hits: 0, summoned: false, defeatT: 0, speed: 0, kbx: 0, kbz: 0,
  };
}

export function resetRival(r) {
  const n = createRival();
  for (const k of Object.keys(n)) r[k] = n[k];
}

const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const telegraph = (r) => (r.phase === 2 ? RIVAL.slash.telegraph2 : RIVAL.slash.telegraph);
const fast = (r, t) => (r.phase === 2 ? t * RIVAL.phase2Speedup : t);

/** Καταγραφή ζημιάς για poise → stagger */
export function rivalDamaged(g, r, dmg) {
  r.poise.push({ t: g.time, d: dmg });
  r.poise = r.poise.filter((p) => g.time - p.t <= RIVAL.poiseWindow);
  const sum = r.poise.reduce((s, p) => s + p.d, 0);
  if (sum >= RIVAL.poise && !r.f.dead) {
    r.poise = []; r.state = 'stagger'; r.t = RIVAL.stagger;
    g.emit({ type: 'sfx', name: 'rival_hurt' });
  }
  if (r.phase === 1 && r.f.hp < RIVAL.hp * RIVAL.phase2At && !r.f.dead) enterPhase2(g, r);
}

function enterPhase2(g, r) {
  r.phase = 2;
  if (r.summoned) return;
  r.summoned = true;
  g.message('Κάρνβολντ: «Ακόλουθοι! Σε μένα!»');
  for (const sx of [-12, 12]) {
    const gd = createGuard({ type: 'acolyte', x: LOC.arena.x + sx, z: LOC.arena.z + 2, group: 'rivalAdd', state: 'chase' });
    gd.lastSeen = { x: g.hero.x, z: g.hero.z };
    g.guards.push(gd);
  }
  updateActive(g);
}

function strikeArc(g, r, dmg, reach, arc) {
  const h = g.hero, dx = h.x - r.x, dz = h.z - r.z, d = Math.hypot(dx, dz);
  if (d > reach + 0.4) return;
  if (d > 0.8 && Math.abs(angDiff(yawOf(dx, dz), r.rotY)) > arc / 2) return;
  heroTakeHit(g, { damage: dmg, knockback: 0.8, fromX: r.x, fromZ: r.z, source: 'rival' });
}

export function rivalUpdate(g, dt) {
  const r = g.rival, h = g.hero;
  if (!r.active) return;
  if (r.f.dead) { r.defeatT += dt; return; }
  tickFighter(r.f, dt);
  if (r.f.dead) { g.rivalKilled(); return; }
  if (r.phase === 1 && r.f.hp < RIVAL.hp * RIVAL.phase2At) enterPhase2(g, r);
  if (r.kbx || r.kbz) { r.x += r.kbx * dt; r.z += r.kbz * dt; const k = Math.exp(-12 * dt); r.kbx *= k; r.kbz *= k; if (Math.hypot(r.kbx, r.kbz) < 0.05) r.kbx = r.kbz = 0; }
  if (g.flags.freeze || h.dead) { r.speed = 0; collide(g, r); return; }
  const dx = h.x - r.x, dz = h.z - r.z, dist = Math.hypot(dx, dz);
  r.leapCd -= dt; r.screamCd -= dt;
  const speed = r.phase === 2 ? RIVAL.speed2 : RIVAL.speed;
  const face = (rate = 6) => { const d = angDiff(yawOf(dx, dz), r.rotY), s = rate * dt; r.rotY += Math.abs(d) <= s ? d : Math.sign(d) * s; };
  r.t -= dt; r.speed = 0;
  switch (r.state) {
    case 'idle': case 'chase':
      r.state = 'chase';
      face();
      if (r.screamCd <= 0) { r.state = 'scream'; r.t = fast(r, RIVAL.scream.telegraph); g.emit({ type: 'sfx', name: 'rival_scream' }); break; }
      if (dist > RIVAL.leap.minDist && r.leapCd <= 0) {
        r.state = 'leapWind'; r.t = fast(r, RIVAL.leap.telegraph); r.landX = h.x; r.landZ = h.z;
        g.emit({ type: 'telegraph', kind: 'leap', x: h.x, z: h.z, r: RIVAL.leap.radius, t: r.t });
        break;
      }
      if (dist < RIVAL.slash.dist) { r.state = 'slash1'; r.t = telegraph(r); break; }
      r.x += (dx / dist) * speed * dt; r.z += (dz / dist) * speed * dt; r.speed = speed;
      break;
    case 'slash1':
      if (r.t > telegraph(r) * 0.4) face(4);
      if (r.t <= 0) {
        strikeArc(g, r, RIVAL.slash.damage, RIVAL.slash.reach, RIVAL.slash.arc);
        g.emit({ type: 'sfx', name: 'swing_heavy' });
        r.state = 'slash2'; r.t = fast(r, RIVAL.slash.gap + 0.2);
      }
      break;
    case 'slash2':
      face(3);
      if (r.t <= 0) {
        strikeArc(g, r, RIVAL.slash.damage, RIVAL.slash.reach, RIVAL.slash.arc);
        g.emit({ type: 'sfx', name: 'swing_heavy' });
        r.state = 'recover'; r.t = fast(r, RIVAL.slash.recovery);
      }
      break;
    case 'leapWind':
      face(3);
      if (r.t <= 0) { r.state = 'leapAir'; r.t = RIVAL.leap.air; r.fromX = r.x; r.fromZ = r.z; g.emit({ type: 'sfx', name: 'rival_leap' }); }
      break;
    case 'leapAir': {
      const k = 1 - Math.max(0, r.t) / RIVAL.leap.air;
      r.x = r.fromX + (r.landX - r.fromX) * k; r.z = r.fromZ + (r.landZ - r.fromZ) * k;
      r.y = heightAt(r.x, r.z) + Math.sin(k * Math.PI) * 3;
      if (r.t <= 0) {
        r.y = heightAt(r.x, r.z);
        if (Math.hypot(h.x - r.landX, h.z - r.landZ) <= RIVAL.leap.radius) heroTakeHit(g, { damage: RIVAL.leap.damage, knockback: 2, fromX: r.x, fromZ: r.z, source: 'rival' });
        g.emit({ type: 'sfx', name: 'rival_slam' }); g.emit({ type: 'shake', t: 0.3, a: 0.25 }); g.emit({ type: 'slam', x: r.x, z: r.z });
        r.state = 'recover'; r.t = fast(r, RIVAL.leap.recovery); r.leapCd = RIVAL.leap.every;
      }
      return void collide(g, r, true);
    }
    case 'scream':
      if (r.t <= 0) {
        if (dist <= RIVAL.scream.radius) heroTakeHit(g, { damage: RIVAL.scream.damage, knockback: RIVAL.scream.knockback, fromX: r.x, fromZ: r.z, source: 'rival' });
        g.emit({ type: 'shake', t: 0.4, a: 0.2 }); g.emit({ type: 'scream', x: r.x, z: r.z });
        r.state = 'recover'; r.t = 0.6;
        r.screamCd = r.phase === 2 ? RIVAL.scream.every2 : RIVAL.scream.every;
      }
      break;
    case 'recover': case 'stagger':
      if (r.t <= 0) r.state = 'chase';
      break;
    default: r.state = 'chase';
  }
  collide(g, r);
}

function collide(g, r, air = false) {
  if (!air) {
    g.world.resolve(r, RIVAL.radius);
    r.y = heightAt(r.x, r.z);
  }
  const h = g.hero;
  if (!h.dead && !air) {
    const dx = r.x - h.x, dz = r.z - h.z, d = Math.hypot(dx, dz), R = RIVAL.radius + 0.4;
    if (d < R && d > 1e-4) { r.x = h.x + (dx / d) * R; r.z = h.z + (dz / d) * R; }
  }
}
