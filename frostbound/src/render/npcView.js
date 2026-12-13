// Φρουροί (pool ανά τύπο) και ο Αντίπαλος: μοντέλα, όπλα, telegraph, «!», φωτιά πάνω τους.
import * as THREE from 'three';
import { CharacterView } from './characterView.js';
import { GUARD, RIVAL } from '../logic/tuning.js';
import { heightAt } from '../world/terrain.js';

const ORDER_GLOW = new THREE.Color(0x7a2050);

function alertSprite() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ff3a5a'; x.strokeStyle = '#05070a'; x.lineWidth = 8;
  x.font = 'bold 110px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.strokeText('!', 32, 66); x.fillText('!', 32, 66);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false });
}

/** Κλωνοποιεί τα υλικά του όπλου ώστε το telegraph να ανάβει μόνο αυτό. */
function glowable(prop) {
  const mats = [];
  prop.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of [].concat(o.material)) if (m.emissive) mats.push({ m, base: m.emissive.clone() });
  });
  return (k) => { for (const e of mats) e.m.emissive.copy(e.base).lerp(ORDER_GLOW, k); };
}

export function createGuardsView(art, scene) {
  const pools = { acolyte: [], warden: [] };
  const live = new Map();
  const alertMat = alertSprite();

  function make(type) {
    const v = new CharacterView(art, type);
    const prop = art.prop(GUARD[type].prop);
    v.handR.add(prop);
    v.glow = glowable(prop);
    v.alert = new THREE.Sprite(alertMat);
    v.alert.scale.set(0.35, 0.7, 1);
    v.alert.position.y = v.height + 0.6;
    v.alert.renderOrder = 10;
    v.root.add(v.alert);
    v.fire = art.fx.fire(0.6);
    v.fire.object.position.y = 0.9;
    v.root.add(v.fire.object);
    return v;
  }

  return {
    update(dt, g) {
      const seen = new Set();
      for (const gd of g.guards) {
        if (gd.removed || (!gd.active && !gd.f.dead) || (gd.f.dead && gd.deadT > GUARD.deadTime)) continue;
        seen.add(gd.id);
        let v = live.get(gd.id);
        if (!v) {
          v = pools[gd.type].pop() || make(gd.type);
          v.root.visible = true; v.currentName = null; v.lastAtk = null; v.sink = 0;
          scene.add(v.root); live.set(gd.id, v);
        }
        const T = GUARD[gd.type];
        if (gd.f.dead) { v.sink = gd.deadT > GUARD.deadTime - 2 ? (gd.deadT - (GUARD.deadTime - 2)) * 0.6 : 0; }
        v.root.position.set(gd.x, gd.y - (v.sink || 0), gd.z);
        v.root.rotation.y = gd.rotY;
        const st = gd.f.dead ? 'dead' : gd.state;
        if (st === 'dead') v.play('Death', { loop: false, duration: 1.1, fade: 0.1 });
        else if (st === 'attack') {
          if (v.lastAtk !== gd.atk) { v.play('Attack', { loop: false, duration: T.windup + T.active + T.recovery, restart: true, fade: 0.08 }); v.lastAtk = gd.atk; }
        } else if (st === 'stagger') v.play('Hit', { loop: false, duration: 0.3, fade: 0.05 });
        else if (st === 'alert') v.play('Alert', { loop: false, duration: 0.5 });
        else if (gd.speed > 2.5) v.play('Run', { speed: gd.speed / 4.8 });
        else if (gd.speed > 0.1) v.play('Walk', { speed: gd.speed / 1.6 });
        else v.play('Idle');
        if (st !== 'attack') v.lastAtk = null;
        const wind = st === 'attack' && gd.atk && gd.atk.t < T.windup ? Math.min(1, gd.atk.t / T.windup) : 0;
        v.glow(wind * 0.9);
        v.alert.visible = st === 'alert';
        const burning = gd.f.burn > 0 && !gd.f.dead;
        v.fire.object.visible = burning;
        if (burning) { v.fire.setIntensity(Math.min(1, gd.f.burn / 2)); v.fire.update(dt); }
        v.update(dt);
      }
      for (const [id, v] of live) {
        if (seen.has(id)) continue;
        scene.remove(v.root); live.delete(id); pools[v.kind].push(v);
      }
    },
  };
}

export function createRivalView(art, scene) {
  const v = new CharacterView(art, 'rival');
  const blade = art.prop('rivalBlade');
  v.handR.add(blade);
  const glow = glowable(blade);
  const fire = art.fx.fire(0.7); fire.object.position.y = 1; v.root.add(fire.object);
  scene.add(v.root);
  // Κόκκινος κύκλος προσγείωσης (telegraph του άλματος)
  const ring = new THREE.Mesh(new THREE.RingGeometry(RIVAL.leap.radius - 0.25, RIVAL.leap.radius, 40),
    new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.7, depthWrite: false, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
  let t = 0;
  return {
    update(dt, g) {
      const r = g.rival;
      const show = r.active || (r.defeated && r.defeatT < 30 && g.rival.active);
      v.root.visible = show || (!r.defeated && g.progress.rivalUnlocked());
      ring.visible = false;
      if (!v.root.visible) return;
      v.root.position.set(r.x, r.y, r.z);
      v.root.rotation.y = r.rotY;
      const s = r.defeated ? 'dead' : r.active ? r.state : 'idle';
      const tele = r.phase === 2 ? RIVAL.slash.telegraph2 : RIVAL.slash.telegraph;
      switch (s) {
        case 'dead': v.play('Death', { loop: false, duration: 2.0, fade: 0.1 }); break;
        case 'slash1': v.play('Slash1', { loop: false, duration: tele + 0.3, fade: 0.08 }); break;
        case 'slash2': v.play('Slash2', { loop: false, duration: 0.8, fade: 0.05 }); break;
        case 'leapWind': v.play('LeapStart', { loop: false, duration: RIVAL.leap.telegraph + RIVAL.leap.air }); break;
        case 'leapAir': break;
        case 'scream': v.play('Scream', { loop: false, duration: RIVAL.scream.telegraph + 0.4 }); break;
        case 'stagger': v.play('Stagger', { loop: false, duration: RIVAL.stagger }); break;
        case 'recover': if (v.currentName === 'LeapStart') v.play('LeapLand', { loop: false, duration: 0.6 }); else if (!['Slash2', 'LeapLand', 'Scream'].includes(v.currentName)) v.play('Idle'); break;
        default: v.play(r.speed > 2 ? 'Run' : 'Idle', { speed: r.speed > 2 ? r.speed / 4.8 : 1 });
      }
      t += dt;
      const winding = s === 'slash1' || s === 'leapWind' || s === 'scream';
      glow(winding ? 0.6 + Math.sin(t * 20) * 0.3 : 0.15);
      if (s === 'leapWind' || s === 'leapAir') {
        ring.visible = true;
        ring.position.set(r.landX, heightAt(r.landX, r.landZ) + 0.08, r.landZ);
        ring.material.opacity = 0.45 + Math.sin(t * 18) * 0.25;
      }
      const burning = r.f.burn > 0 && !r.f.dead;
      fire.object.visible = burning;
      if (burning) fire.update(dt);
      v.update(dt);
    },
  };
}
