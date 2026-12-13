// Στιγμιότυπο της προσομοίωσης για το `__fb.state()` (JSON-serializable, νέο κάθε φορά).
import { HERO, RIVAL } from './tuning.js';
import { TEMPLE_IDS } from './layout.js';
import { rolling, invulnerable } from './combat.js';

const r2 = (n) => Math.round(n * 100) / 100;
const v3 = (x, y, z) => [r2(x), r2(y), r2(z)];

export function snapshot(g) {
  const h = g.hero, v = g.van, r = g.rival;
  const temples = {};
  for (const id of TEMPLE_IDS) temples[id] = { burned: g.temples[id].burned, progress: r2(g.temples[id].progress) };
  const guards = g.guards
    .filter((gd) => !gd.removed && (gd.active || (gd.f.dead && gd.deadT < 10 && Math.hypot(gd.x - h.x, gd.z - h.z) < 70)))
    .map((gd) => ({
      id: gd.id, type: gd.type, pos: v3(gd.x, gd.y, gd.z), hp: r2(gd.f.hp),
      state: gd.f.dead ? 'dead' : gd.state, burning: gd.f.burn > 0, hunter: !!gd.hunter,
    }));
  return {
    time: r2(g.time),
    player: {
      pos: v3(h.x, h.y, h.z), rotY: r2(h.rotY), speed: r2(h.speed), hp: r2(h.f.hp), maxHp: HERO.maxHp,
      action: h.dead ? 'dead' : g.inVehicle ? 'drive' : h.action, onGround: h.onGround, sprint: h.sprint,
      rolling: rolling(h.f), iframes: invulnerable(h.f), burning: h.f.burn > 0, inCombat: g.inCombat(),
    },
    weapon: h.weapon,
    weapons: [...g.progress.data.weapons],
    inVehicle: g.inVehicle,
    van: { pos: v3(v.x, 0, v.z), rotY: r2(v.rotY), speed: r2(v.speed) },
    alarm: { level: g.alarm.level, calm: r2(g.alarm.calm), hidden: g.hidden },
    temples,
    templesBurned: g.progress.burnedCount(),
    gateOpen: g.gateOpen(),
    guards,
    guardsActive: g.guards.filter((gd) => gd.active && !gd.f.dead && !gd.removed).length,
    rival: {
      unlocked: g.progress.rivalUnlocked(), active: r.active && !r.defeated, pos: v3(r.x, r.y, r.z),
      hp: r2(r.f.hp), maxHp: RIVAL.hp, phase: r.phase, state: r.defeated ? 'dead' : r.active ? r.state : 'waiting', defeated: r.defeated,
    },
    prompt: g.prompt,
    message: g.msg ? g.msg.text : null,
    deaths: g.deaths,
    events: [...g.events],
  };
}
