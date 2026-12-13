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
    // σύγκρουση με τοίχους/σπίτια/ναούς (2D). Τρεις ακτίνες (κέντρο και ±0.35 μ. πλάγια) ώστε
    // η κάμερα να μη «γλείφει» τοίχους παράλληλα. Τα πεύκα είναι «μαλακά»: η κάμερα δεν
    // πλησιάζει κάτω από softMinDist, και η κόμη γύρω της κρύβεται (render/foliageFade.js).
    const ex = sx * want, ez = sz * want, L = Math.hypot(ex, ez) || 1, px = (-ez / L) * 0.35, pz = (ex / L) * 0.35;
    let hard = 1;
    for (const o of [0, 1, -1]) {
      const t = world.segment(tx + px * o, tz + pz * o, tx + ex + px * o, tz + ez + pz * o, 'cam', { soft: false });
      if (o === 0 || t > 0) hard = Math.min(hard, t); // πλάγια αρχή μέσα σε τοίχο: αγνοείται
    }
    const soft = world.segment(tx, tz, tx + ex, tz + ez, 'cam', { soft: true });
    let target = want;
    if (soft < 1) target = Math.max(CAMERA.softMinDist, want * soft - 0.3);
    if (hard < 1) target = Math.min(target, Math.max(CAMERA.minDist, want * hard - 0.3));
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
    const r = 40, cx = LOC.village.x + 2, cz = LOC.village.z + 6;
    camera.position.set(cx + Math.sin(rig.orbit) * r, 10, cz + Math.cos(rig.orbit) * r);
    camera.lookAt(cx, 2.2, cz);
    if (Math.abs(camera.fov - 60) > 0.01) { camera.fov = 60; camera.updateProjectionMatrix(); }
  };

  return rig;
}
