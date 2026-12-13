// Κάμερα τρίτου προσώπου: σύρσιμο, αυτόματη επαναφορά, σύγκρουση, κούνημα (σχέδιο 3.2).
import { CAMERA } from '../logic/tuning.js';
import { heightAt } from '../world/terrain.js';
import { LOC } from '../logic/layout.js';

const deg = (d) => (d * Math.PI) / 180;
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function createCameraRig(camera, world) {
  const rig = {
    yaw: Math.PI, pitch: deg(CAMERA.foot.pitch0), dist: CAMERA.foot.dist, mode: 'foot',
    lookIdle: 99, shakeT: 0, shakeDur: 0, shakeAmp: 0, orbit: 0,
    fov: CAMERA.foot.fov,
  };

  rig.look = (dx, dy) => {
    const C = rig.mode === 'van' ? CAMERA.van : CAMERA.foot;
    rig.yaw -= dx * CAMERA.yawPerPx;
    rig.pitch = Math.max(deg(C.pitchMin), Math.min(deg(C.pitchMax), rig.pitch + dy * CAMERA.pitchPerPx));
    rig.lookIdle = 0;
  };
  rig.reset = (yaw) => { rig.yaw = yaw; rig.pitch = deg((rig.mode === 'van' ? CAMERA.van : CAMERA.foot).pitch0); rig.lookIdle = 99; };
  rig.shake = (dur, amp) => { if (amp >= rig.shakeAmp * (rig.shakeT / Math.max(rig.shakeDur, 1e-3))) { rig.shakeT = dur; rig.shakeDur = dur; rig.shakeAmp = amp; } };

  /** Κάμερα παιχνιδιού. focus: {x,y,z,rotY,moving,speed}, inVan */
  rig.update = (dt, focus, inVan) => {
    const mode = inVan ? 'van' : 'foot';
    if (mode !== rig.mode) { rig.mode = mode; rig.pitch = deg((inVan ? CAMERA.van : CAMERA.foot).pitch0); }
    const C = inVan ? CAMERA.van : CAMERA.foot;
    rig.lookIdle += dt;
    // αυτόματη επαναφορά πίσω από τον ήρωα / το βαν
    if (inVan) {
      if (Math.abs(focus.speed) > 1 && rig.lookIdle > 0.6) {
        const behind = focus.speed < 0 ? focus.rotY + Math.PI : focus.rotY;
        const d = angDiff(behind, rig.yaw), s = CAMERA.vanRecenterRate * dt;
        rig.yaw += Math.abs(d) <= s ? d : Math.sign(d) * s;
      }
    } else if (focus.moving && rig.lookIdle > CAMERA.recenterDelay) {
      const d = angDiff(focus.rotY, rig.yaw), s = CAMERA.recenterRate * dt;
      if (Math.abs(d) < 2.6) rig.yaw += Math.abs(d) <= s ? d : Math.sign(d) * s;
    }
    rig.pitch = Math.max(deg(C.pitchMin), Math.min(deg(C.pitchMax), rig.pitch));
    const fov = C.fov + (inVan ? CAMERA.van.fovBoost * Math.min(1, Math.abs(focus.speed) / 22) : 0);
    rig.fov += (fov - rig.fov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - rig.fov) > 0.01) { camera.fov = rig.fov; camera.updateProjectionMatrix(); }

    const tx = focus.x, ty = focus.y + C.height, tz = focus.z;
    const want = C.dist;
    const cp = Math.cos(rig.pitch), sx = -Math.sin(rig.yaw) * cp, sz = -Math.cos(rig.yaw) * cp;
    // σύγκρουση με τοίχους/σπίτια (2D)
    const t = world.segment(tx, tz, tx + sx * want, tz + sz * want, 'cam');
    const target = t < 1 ? Math.max(CAMERA.minDist, want * t - 0.3) : want;
    rig.dist += (target - rig.dist) * Math.min(1, dt * (target < rig.dist ? 20 : 4));
    let cx = tx + sx * rig.dist, cy = ty + Math.sin(rig.pitch) * rig.dist, cz = tz + sz * rig.dist;
    cy = Math.max(cy, heightAt(cx, cz) + CAMERA.minAboveGround);
    if (rig.shakeT > 0) {
      rig.shakeT = Math.max(0, rig.shakeT - dt);
      const a = rig.shakeAmp * (rig.shakeT / rig.shakeDur);
      cx += (Math.random() - 0.5) * 2 * a; cy += (Math.random() - 0.5) * 2 * a; cz += (Math.random() - 0.5) * 2 * a;
    }
    camera.position.set(cx, cy, cz);
    camera.lookAt(tx, ty, tz);
  };

  /** Οθόνη τίτλου: αργή περιστροφή γύρω από το χωριό. */
  rig.orbitVillage = (dt) => {
    rig.orbit += dt * 0.05;
    const r = 26, cx = LOC.village.x + 2, cz = LOC.village.z + 6;
    camera.position.set(cx + Math.sin(rig.orbit) * r, 7.5, cz + Math.cos(rig.orbit) * r);
    camera.lookAt(cx, 2.2, cz);
    if (Math.abs(camera.fov - 60) > 0.01) { camera.fov = 60; camera.updateProjectionMatrix(); }
  };

  return rig;
}
