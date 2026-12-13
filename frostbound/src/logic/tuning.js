// Όλα τα νούμερα ισορροπίας του v0.1.0 σε ένα σημείο (σχέδιο έκδοσης, ενότητες 2-3).
// Καθαρά δεδομένα: χωρίς three.js, χωρίς DOM.

export const VERSION = '0.1.0';

export const WORLD = {
  min: { x: -150, z: -188 }, max: { x: 190, z: 185 },
  shallowX: -145, shallowMul: 0.5, waterY: -2,
};

export const SIM = { maxDt: 0.1, subStep: 1 / 30 };

export const HERO = {
  maxHp: 100, radius: 0.4, height: 1.85,
  walk: 2.2, run: 5.5, sprint: 8.0, deadzone: 0.15, runAt: 0.6,
  accel: 30, decel: 40, turnRate: 12,
  jumpV: 5.5, gravity: 18, airControl: 0.4,
  rollDist: 3.5, rollTime: 0.5, rollIFrom: 0.05, rollITo: 0.40, rollCooldown: 0.8,
  steps: { walk: 0.55, run: 0.33, sprint: 0.26 },
  hitStun: 0.25, hitIFrames: 0.4,
  heal: 4, combatWindow: 6, combatChaseDist: 15,
  attackMoveMul: 0.2, lungeLight: 0.6, lungeHeavy: 1.0,
  aimDist: 3.5, aimArc: Math.PI / 3, buffer: 0.25, comboWindow: 0.35,
  pickupRadius: 1.5, pickupTime: 0.6,
  deathScreenAt: 1.5, respawnAt: 4.0,
};

const step = (damage, reach, arcDeg, windup, active, recovery, knockback, stun) =>
  ({ damage, reach, arc: (arcDeg * Math.PI) / 180, windup, active, recovery, knockback, stun });

export const WEAPON_TABLE = {
  fists: {
    light: [step(8, 1.4, 90, 0.12, 0.10, 0.20, 0.5, 0.3), step(8, 1.4, 90, 0.12, 0.10, 0.20, 0.5, 0.3), step(12, 1.4, 90, 0.12, 0.10, 0.20, 0.5, 0.3)],
    heavy: step(18, 1.6, 100, 0.45, 0.12, 0.40, 2.5, 0.7), burns: false,
  },
  sword: {
    light: [step(18, 2.2, 120, 0.18, 0.12, 0.30, 0.6, 0.3), step(22, 2.2, 120, 0.18, 0.12, 0.30, 0.6, 0.3)],
    heavy: step(40, 2.4, 140, 0.60, 0.15, 0.50, 3.0, 0.7), burns: false,
  },
  torch: {
    light: [step(10, 1.8, 100, 0.16, 0.10, 0.28, 0.5, 0.3)],
    heavy: step(16, 2.0, 120, 0.50, 0.12, 0.45, 2.0, 0.7), burns: true,
  },
};
export const WEAPON_ORDER = ['fists', 'sword', 'torch'];
export const BURN = { dps: 6, duration: 4 };

export const CAMERA = {
  foot: { dist: 4.5, height: 1.5, pitchMin: -10, pitchMax: 55, pitch0: 15, fov: 60 },
  van: { dist: 7.5, height: 1.8, pitchMin: -5, pitchMax: 40, pitch0: 12, fov: 65, fovBoost: 8 },
  yawPerPx: 0.006, pitchPerPx: 0.004,
  recenterDelay: 1.5, recenterRate: 1.5, vanRecenterRate: 2.5,
  minAboveGround: 0.5, minDist: 1.5, softMinDist: 2.5,
  shake: { dealt: [0.08, 0.05], dealtHeavy: [0.15, 0.12], taken: [0.2, 0.15] },
  hitStop: { light: 0.06, heavy: 0.08 },
};

export const TEMPLE = { radius: 3.8, half: 3.5, burnDist: 6, burnTime: 3.0, burnedFireTime: 20 };

export const ALARM = {
  max: 3, hitsPerLevel: 4, calmTime: 20, nearDist: 15,
  levels: [
    { sight: 18, fov: 110, react: 0.8, hunters: 0, music: 'explore' },
    { sight: 24, fov: 120, react: 0.5, hunters: 0, music: 'explore' },
    { sight: 28, fov: 130, react: 0.4, hunters: 2, music: 'alarm' },
    { sight: 32, fov: 140, react: 0.3, hunters: 4, music: 'alarm' },
  ],
  forestSightMul: 0.6, investigateDist: 60,
  hunterMin: 35, hunterMax: 45, hunterJitter: 15, hunterRetarget: 4, hunterLeaveDist: 50,
};

export const GUARD = {
  acolyte: { hp: 50, prop: 'club', damage: 10, reach: 1.8, windup: 0.60, active: 0.15, recovery: 0.60, between: 1.6 },
  warden: { hp: 80, prop: 'guardSword', damage: 15, reach: 2.1, windup: 0.70, active: 0.15, recovery: 0.70, between: 2.0 },
  radius: 0.45, patrolSpeed: 1.6, chaseSpeed: 4.8, hunterSpeed: 5.2,
  loseSight: 6, searchTime: 6, deadTime: 10, attackTokens: 2, circleDist: 3.5,
  maxActive: 8, activeDist: 70, respawnTime: 180, respawnFar: 80, attackArc: Math.PI / 2,
};

export const VAN = {
  enterDist: 3.5, doorTime: 0.4, exitMaxSpeed: 3,
  maxFwd: 22, maxRev: 6, accel: 7, brake: 14, coast: 3,
  reverseDelay: 0.3, reverseBelow: 0.5,
  maxSteer: 0.6, highSpeed: 15, highSpeedSteerMul: 0.5, wheelBase: 3.0,
  iceAccelMul: 0.5, iceGrip: 0.3, grip: 8,
  impactBounce: -0.2, ramMinSpeed: 6, ramDamage: 40, ramKnockback: 4, ramSlow: 0.7,
  driverHitMaxSpeed: 2, hornRadius: 30,
  length: 5.0, width: 2.0, height: 2.4,
};

export const RIVAL = {
  hp: 400, speed: 4.2, speed2: 4.8, radius: 0.6, poise: 60, poiseWindow: 4, stagger: 1.2,
  arenaR: 18,
  slash: { dist: 3, telegraph: 0.7, telegraph2: 0.55, damage: 20, reach: 2.6, arc: (140 * Math.PI) / 180, gap: 0.35, recovery: 0.8 },
  leap: { minDist: 8, every: 5, telegraph: 1.0, air: 0.5, damage: 30, radius: 2.5, recovery: 1.2 },
  scream: { every: 15, every2: 10, telegraph: 1.2, damage: 15, radius: 6, knockback: 4 },
  phase2At: 0.5, phase2Speedup: 0.75, defeatSlowmo: 3, slowmoScale: 0.4,
};

export const MESSAGE_TIME = 3.5;
/** Σε κίνηση: μετά από `after` δ. μένουν το πολύ `rest` δ. */
export const MESSAGE_MOVE = { after: 1.6, rest: 0.4 };
