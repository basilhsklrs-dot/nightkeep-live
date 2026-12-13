// Μάχη: όπλα, ζημιές, φωτιά (DoT), cooldowns, roll i-frames. Καθαρή λογική.
import { WEAPON_TABLE, BURN, HERO } from './tuning.js';

export const WEAPONS = Object.fromEntries(Object.entries(WEAPON_TABLE).map(([id, w]) => [id, {
  light: w.light.map((s) => ({ ...s, burns: w.burns })),
  heavy: { ...w.heavy, burns: w.burns },
  burns: w.burns,
}]));

export function createFighter({ maxHp }) {
  return {
    hp: maxHp, maxHp, burn: 0, iframes: 0, cooldown: 0, stun: 0, dead: false, combo: 0,
    clock: 0, roll: -1, rollCd: 0, last: null,
  };
}

export function rolling(f) { return f.roll >= 0 && f.roll < HERO.rollTime; }
export function invulnerable(f) {
  return f.iframes > 0 || (f.roll >= HERO.rollIFrom && f.roll <= HERO.rollITo);
}

export function startAttack(f, weaponId, kind) {
  const w = WEAPONS[weaponId];
  if (!w || f.dead || f.cooldown > 0 || f.stun > 0 || rolling(f)) return null;
  let s;
  if (kind === 'heavy') {
    s = w.heavy; f.combo = 0;
  } else {
    const l = f.last;
    const sinceRec = l ? f.clock - l.recStart : Infinity;
    const chain = l && l.kind === 'light' && l.weapon === weaponId && sinceRec >= 0 && sinceRec <= HERO.comboWindow
      && l.step + 1 < w.light.length;
    f.combo = chain ? l.step + 1 : 0;
    s = w.light[f.combo];
  }
  f.cooldown = s.windup + s.active + s.recovery;
  f.last = { weapon: weaponId, kind, step: f.combo, recStart: f.clock + s.windup + s.active };
  return { ...s, kind, step: f.combo, weapon: weaponId };
}

export function startRoll(f) {
  if (f.dead || f.rollCd > 0 || f.stun > 0) return false;
  f.roll = 0; f.rollCd = HERO.rollCooldown; f.cooldown = 0;
  return true;
}

export function applyDamage(target, n) {
  if (target.dead || n <= 0) return { damage: 0, killed: false };
  const before = target.hp;
  target.hp = Math.max(0, target.hp - n);
  const killed = target.hp <= 0;
  if (killed) { target.dead = true; target.burn = 0; }
  return { damage: before - target.hp, killed };
}

export function applyHit(target, attack) {
  if (target.dead) return { damage: 0, ignited: false, ignored: true, killed: false };
  if (invulnerable(target)) return { damage: 0, ignited: false, ignored: true, killed: false };
  const r = applyDamage(target, attack.damage || 0);
  let ignited = false;
  if (attack.burns && !target.dead) { target.burn = BURN.duration; ignited = true; }
  if (attack.stun) target.stun = Math.max(target.stun, attack.stun);
  return { damage: r.damage, ignited, ignored: false, killed: r.killed };
}

export function tickFighter(f, dt) {
  f.clock += dt;
  f.cooldown = Math.max(0, f.cooldown - dt);
  f.stun = Math.max(0, f.stun - dt);
  f.iframes = Math.max(0, f.iframes - dt);
  f.rollCd = Math.max(0, f.rollCd - dt);
  if (f.roll >= 0) { f.roll += dt; if (f.roll >= HERO.rollTime) f.roll = -1; }
  let dmg = 0;
  if (f.burn > 0 && !f.dead) {
    const t = Math.min(dt, f.burn);
    f.burn = Math.max(0, f.burn - dt);
    if (f.burn < 1e-9) f.burn = 0;
    dmg = applyDamage(f, BURN.dps * t).damage;
  }
  return dmg;
}
