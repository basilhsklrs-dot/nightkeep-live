// Ο Πολεμιστής: μοντέλο, όπλα στο χέρι/πλάτη, πυρσός με φως, κινήσεις από την κατάσταση.
import * as THREE from 'three';
import { CharacterView } from './characterView.js';

const ATTACK = {
  fists: { light: ['AttackFist1', 'AttackFist2', 'AttackFist3'], heavy: 'HeavyFist' },
  sword: { light: ['AttackSword1', 'AttackSword2'], heavy: 'HeavySword' },
  torch: { light: ['AttackTorch'], heavy: 'HeavyTorch' },
};

export function createHeroView(art, scene) {
  const view = new CharacterView(art, 'hero');
  scene.add(view.root);
  const sword = art.prop('sword');
  const torch = art.prop('torch');
  const torchFire = art.fx.fire(0.35);
  torch.getObjectByName('tip').add(torchFire.object);
  for (const p of [sword, torch]) p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // Φως πυρσού: πάντα στη σκηνή (σταθερός αριθμός φώτων), μηδενική ένταση όταν δεν χρειάζεται
  const torchLight = new THREE.PointLight(0xff8a30, 0, 8, 1.4);
  scene.add(torchLight);
  const tipPos = new THREE.Vector3();

  let lastAtk = null, wasGround = true, landT = 0, lastWeapon = null, t = 0;

  function mount(weapon, owned) {
    view.handR.remove(sword, torch); view.back.remove(sword);
    if (weapon === 'sword') view.handR.add(sword);
    else if (owned.includes('sword')) view.back.add(sword);
    if (weapon === 'torch') view.handR.add(torch);
  }

  return {
    view,
    update(dt, g, seat) {
      t += dt;
      const h = g.hero;
      const owned = g.progress.data.weapons;
      const key = `${h.weapon}|${owned.join()}`;
      if (key !== lastWeapon) { mount(h.weapon, owned); lastWeapon = key; }

      if (g.inVehicle && seat) {
        seat.getWorldPosition(view.root.position);
        view.root.rotation.y = g.van.rotY;
        view.play('Drive');
      } else {
        view.root.position.set(h.x, h.y, h.z);
        view.root.rotation.y = h.rotY;
        const a = h.action;
        if (!h.onGround && wasGround) landT = 0;
        if (h.onGround && !wasGround && a !== 'roll') landT = 0.2;
        wasGround = h.onGround;
        landT = Math.max(0, landT - dt);
        if (h.dead) view.play('Death', { loop: false, duration: 1.2, fade: 0.1 });
        else if (h.atk) {
          if (h.atk !== lastAtk) {
            const d = h.atk.def, set = ATTACK[h.weapon] || ATTACK.fists;
            const name = h.atk.kind === 'heavy' ? set.heavy : set.light[Math.min(d.step, set.light.length - 1)];
            view.play(name, { loop: false, duration: d.windup + d.active + d.recovery, fade: 0.06, restart: true });
            lastAtk = h.atk;
          }
        } else if (a === 'roll') view.play('Roll', { loop: false, duration: 0.5, fade: 0.05 });
        else if (a === 'hit') view.play('Hit', { loop: false, duration: 0.25, fade: 0.05, restart: view.currentName !== 'Hit' });
        else if (a === 'pickup') view.play('Pickup', { loop: false, duration: 0.6 });
        else if (a === 'burn') view.play('BurnHold');
        else if (a === 'jump') view.play('Jump', { loop: false, fade: 0.08 });
        else if (a === 'fall') view.play('Fall');
        else if (landT > 0 && a === 'idle') view.play('Land', { loop: false, duration: 0.2, fade: 0.05 });
        else if (a === 'walk') view.play('Walk', { speed: Math.max(0.5, h.speed / 2.2) });
        else if (a === 'run') view.play('Run', { speed: Math.max(0.6, h.speed / 5.5) });
        else if (a === 'sprint') view.play('Sprint', { speed: Math.max(0.6, h.speed / 8) });
        else view.play('Idle');
        if (!h.atk) lastAtk = null;
        if (['Walk', 'Run', 'Sprint'].includes(view.currentName)) {
          const base = view.currentName === 'Walk' ? 2.2 : view.currentName === 'Run' ? 5.5 : 8;
          const a2 = view.action(view.currentName);
          if (a2) a2.timeScale = Math.max(0.5, h.speed / base);
        }
      }
      view.update(dt);

      // πυρσός
      const lit = h.weapon === 'torch' && !g.inVehicle && !h.dead;
      torchFire.object.visible = lit;
      if (lit) {
        torchFire.update(dt);
        torch.getObjectByName('tip').getWorldPosition(tipPos);
        torchLight.position.copy(tipPos);
        torchLight.intensity = 5 + Math.sin(t * 23) * 0.8 + Math.sin(t * 9.1) * 0.7;
      } else torchLight.intensity = 0;
    },
  };
}
