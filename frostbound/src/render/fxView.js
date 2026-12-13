// Εφέ: στάχτη/σπίθες στο χτύπημα, πνεύματα, κύματα κρότου, χιόνι. Λίγα ταυτόχρονα.
import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';

const MAX_ASH = 10;

export function createFxView(art, scene) {
  const live = [];
  const snow = art.fx.snow(1500);
  scene.add(snow.object);

  // Κύμα (κραυγή/πρόσκρουση): ένα δαχτυλίδι που ξαναχρησιμοποιείται
  const waveMat = new THREE.MeshBasicMaterial({ color: 0xc8b0ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), waveMat);
  wave.rotation.x = -Math.PI / 2; wave.visible = false; scene.add(wave);
  let waveT = 0, waveR = 6;

  function add(fx, pos) {
    if (!fx || !fx.object) return;
    if (pos) fx.object.position.copy(pos);
    scene.add(fx.object);
    live.push({ fx, age: 0 });
  }

  return {
    ash(x, y, z, count = 1) {
      for (let i = 0; i < count; i++) {
        if (live.filter((l) => l.kind === 'ash').length >= MAX_ASH) { const old = live.find((l) => l.kind === 'ash'); if (old) { scene.remove(old.fx.object); live.splice(live.indexOf(old), 1); } }
        const p = new THREE.Vector3(x, y, z);
        add(art.fx.ash(p), p);
        live[live.length - 1].kind = 'ash';
      }
    },
    spirit(pos) { add(art.fx.spirit(), pos); live[live.length - 1].kind = 'spirit'; live[live.length - 1].maxAge = 6; },
    wave(x, z, r, color = 0xc8b0ff) {
      wave.position.set(x, heightAt(x, z) + 0.15, z); waveMat.color.set(color); waveT = 0.5; waveR = r; wave.visible = true;
    },
    update(dt, camPos) {
      snow.update(dt, camPos);
      for (let i = live.length - 1; i >= 0; i--) {
        const l = live[i];
        l.age += dt;
        l.fx.update(dt);
        if (l.fx.done || l.age > (l.maxAge || 3)) { scene.remove(l.fx.object); live.splice(i, 1); }
      }
      if (waveT > 0) {
        waveT -= dt;
        const k = 1 - waveT / 0.5;
        wave.scale.setScalar(0.5 + k * waveR);
        waveMat.opacity = 0.8 * (1 - k);
        if (waveT <= 0) wave.visible = false;
      }
    },
    clear() { for (const l of live) scene.remove(l.fx.object); live.length = 0; },
  };
}
