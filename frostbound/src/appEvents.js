// Γεγονότα της προσομοίωσης → ήχος, σωματίδια, κούνημα κάμερας, hit-stop, HUD.
import { CAMERA } from './logic/tuning.js';

export function wireGameEvents(app) {
  const { game, audio, fx, rig, hud, worldView } = app;
  const near = (ev) => {
    if (ev.x == null) return 1;
    const h = game.hero;
    return Math.max(0, 1 - Math.hypot(ev.x - h.x, ev.z - h.z) / 45);
  };
  game.on((ev) => {
    switch (ev.type) {
      case 'sfx': {
        const v = (ev.volume ?? 1) * near(ev);
        if (v > 0.02) audio.sfx(ev.name, { volume: v, pitch: ev.pitch ?? 0.94 + Math.random() * 0.12 });
        break;
      }
      case 'step':
        audio.sfx('step_snow', { volume: 0.45, pitch: 0.85 + Math.random() * 0.3 });
        break;
      case 'hit': {
        fx.ash(ev.x, ev.y, ev.z, ev.heavy || ev.killed ? 2 : 1);
        const [d, a] = ev.heavy ? CAMERA.shake.dealtHeavy : CAMERA.shake.dealt;
        rig.shake(d, a);
        app.hitStop = Math.max(app.hitStop, ev.heavy ? CAMERA.hitStop.heavy : CAMERA.hitStop.light);
        break;
      }
      case 'heroHit': {
        fx.ash(ev.x, ev.y, ev.z, 1);
        rig.shake(...CAMERA.shake.taken);
        hud.flashHit();
        app.hitStop = Math.max(app.hitStop, CAMERA.hitStop.light);
        break;
      }
      case 'guardDeath':
        fx.ash(ev.x, ev.y + 0.8, ev.z, 2);
        break;
      case 'templeBurned': {
        const t = worldView.temples[ev.id];
        if (t) fx.spirit(t.spiritPos);
        rig.shake(0.5, 0.12);
        break;
      }
      case 'shake': rig.shake(ev.t, ev.a); break;
      case 'scream': fx.wave(ev.x, ev.z, 6, 0xc8a0ff); break;
      case 'slam': fx.wave(ev.x, ev.z, 2.8, 0xff5030); break;
      case 'camReset': rig.reset(ev.yaw); break;
      case 'rivalDefeated': app.slowmoT = 3; break;
      case 'reset': case 'respawn': fx.clear(); app.hitStop = 0; break;
      default: break;
    }
  });
}
