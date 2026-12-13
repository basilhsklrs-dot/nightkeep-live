// Το βαν της μπάντας: θέση, κλίση στο έδαφος, ρόδες που κυλούν και στρίβουν.
import { heightAt } from '../world/terrain.js';

export function createVanView(art, scene) {
  const root = art.build('van');
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  scene.add(root);
  const wheels = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'].map((n) => root.getObjectByName(n));
  for (const w of wheels) if (w) w.rotation.order = 'YXZ'; // τιμόνι έξω, κύλιση μέσα
  const base = wheels.map((w) => (w ? { x: w.rotation.x, y: w.rotation.y } : null));
  const seat = root.getObjectByName('seat');
  return {
    root, seat,
    update(dt, g) {
      const v = g.van;
      const fx = Math.sin(v.rotY), fz = Math.cos(v.rotY);
      const hf = heightAt(v.x + fx * 1.8, v.z + fz * 1.8), hb = heightAt(v.x - fx * 1.8, v.z - fz * 1.8);
      root.position.set(v.x, (hf + hb) / 2, v.z);
      root.rotation.set(0, v.rotY, 0);
      root.rotateX(-Math.atan2(hf - hb, 3.6));
      wheels.forEach((w, i) => {
        if (!w) return;
        w.rotation.x = base[i].x + v.wheelSpin;
        if (i < 2) w.rotation.y = base[i].y - v.steer;
      });
      root.updateMatrixWorld(true);
    },
  };
}
