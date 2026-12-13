// Συναγερμός του Τάγματος: κλίμακα 0-3. Καθαρή λογική.
import { ALARM } from './tuning.js';

export function createAlarm() {
  let level = 0, calm = 0, hits = 0;
  const raise = () => { if (level >= ALARM.max) return null; level++; hits = 0; calm = 0; return 'up'; };
  return {
    get level() { return level; },
    get calm() { return calm; },
    onTempleBurned() { return raise(); },
    onGuardHit() {
      if (level === 0) return raise();
      hits++;
      if (hits >= ALARM.hitsPerLevel) { hits = 0; return raise(); }
      return null;
    },
    /** → 'down' όταν πέφτει επίπεδο, αλλιώς null */
    tick(dt, hidden) {
      if (!hidden || level === 0) { calm = 0; return null; }
      calm += dt;
      if (calm >= ALARM.calmTime) { calm = 0; level--; hits = 0; return 'down'; }
      return null;
    },
    set(n) { level = Math.max(0, Math.min(ALARM.max, Math.round(n) || 0)); calm = 0; hits = 0; },
    reset() { level = 0; calm = 0; hits = 0; },
  };
}
