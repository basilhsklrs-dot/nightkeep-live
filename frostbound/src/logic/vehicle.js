// Φυσική του βαν (μοντέλο ποδηλάτου). Καθαρή λογική, χωρίς συγκρούσεις (αυτές στο game).
import { VAN } from './tuning.js';

export function createVan({ x, z, rotY }) {
  return { x, z, rotY, speed: 0, steer: 0, rev: 0, vx: 0, vz: 0, wheelSpin: 0 };
}

export function resetVan(v, { x, z, rotY }) {
  Object.assign(v, { x, z, rotY, speed: 0, steer: 0, rev: 0, vx: 0, vz: 0 });
}

const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** input: { throttle: -1..1 (joystick y), steer: -1..1 (joystick x), ice: boolean } */
export function updateVan(v, dt, { throttle = 0, steer = 0, ice = false } = {}) {
  const acc = VAN.accel * (ice ? VAN.iceAccelMul : 1);
  if (throttle > 0.1) {
    v.rev = 0;
    if (v.speed < -VAN.reverseBelow) v.speed = approach(v.speed, 0, VAN.brake * dt);
    else v.speed = Math.min(VAN.maxFwd * Math.min(1, throttle / 0.9), Math.max(v.speed, v.speed + acc * throttle * dt));
  } else if (throttle < -0.1) {
    const amt = Math.min(1, -throttle / 0.9);
    if (v.speed > VAN.reverseBelow) { v.rev = 0; v.speed = approach(v.speed, 0, VAN.brake * amt * dt); } else {
      v.rev += dt;
      if (v.rev >= VAN.reverseDelay) v.speed = Math.max(-VAN.maxRev * amt, v.speed - acc * amt * dt);
      else v.speed = approach(v.speed, 0, VAN.brake * dt);
    }
  } else {
    v.rev = 0;
    v.speed = approach(v.speed, 0, VAN.coast * dt);
  }
  const maxSteer = VAN.maxSteer * (Math.abs(v.speed) > VAN.highSpeed ? VAN.highSpeedSteerMul : 1);
  v.steer = approach(v.steer, Math.max(-1, Math.min(1, steer)) * maxSteer, 3.5 * dt);
  const yawRate = (v.speed * Math.tan(v.steer)) / VAN.wheelBase;
  v.rotY -= yawRate * dt;
  const fx = Math.sin(v.rotY), fz = Math.cos(v.rotY);
  const tx = fx * v.speed, tz = fz * v.speed;
  const k = 1 - Math.exp(-(ice ? VAN.grip * VAN.iceGrip : VAN.grip * 4) * dt);
  v.vx += (tx - v.vx) * k; v.vz += (tz - v.vz) * k;
  v.x += v.vx * dt; v.z += v.vz * dt;
  v.wheelSpin += (v.speed * dt) / 0.42;
}

/** Ταχύτητα κατά μήκος του βαν μετά από σύγκρουση. */
export function bounceVan(v) {
  v.speed *= VAN.impactBounce;
  v.vx = Math.sin(v.rotY) * v.speed; v.vz = Math.cos(v.rotY) * v.speed;
}

/** Κύκλοι σύγκρουσης του βαν (κέντρα σε τοπικό z). */
export const VAN_CIRCLES = [-1.5, 0, 1.5];
export const VAN_CIRCLE_R = 1.0;
