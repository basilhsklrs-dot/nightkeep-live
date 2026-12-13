// Placeholder με την τελική υπογραφή του 0.4. Θα αντικατασταθεί.
import * as THREE from 'three';
const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
const box = (w, h, d, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.y = h / 2; const g = new THREE.Group(); g.add(m); return g; };
const fxStub = () => ({ object: new THREE.Group(), update() {}, setIntensity() {}, setOpen() {}, done: false });
export async function loadArt({ onProgress } = {}) {
  onProgress?.(1);
  const H = { hero: 1.85, acolyte: 1.8, warden: 1.9, rival: 2.05 };
  return {
    character(kind) {
      const h = H[kind] ?? 1.8; const root = box(0.6, h, 0.4, 0x222222);
      const handR = new THREE.Object3D(); handR.position.set(-0.35, h * 0.55, 0); root.add(handR);
      const back = new THREE.Object3D(); back.position.set(0, h * 0.7, -0.25); root.add(back);
      const names = ['Idle','Walk','Run','Sprint','Jump','Fall','Land','Roll','AttackFist1','AttackFist2','AttackFist3','HeavyFist','AttackSword1','AttackSword2','HeavySword','AttackTorch','HeavyTorch','BurnHold','Pickup','Hit','Death','Drive','Alert','Attack','Slash1','Slash2','LeapStart','LeapLand','Scream','Stagger'];
      const clips = {}; for (const n of names) clips[n] = new THREE.AnimationClip(n, 1, []);
      return { root, clips, sockets: { handR, back }, height: h };
    },
    prop(name) { const g = box(0.06, 1, 0.06, 0x888888); if (name === 'torch') { const t = new THREE.Object3D(); t.name = 'tip'; t.position.y = 0.7; g.add(t); } return g; },
    build(name) {
      const g = box(2, 2, 2, 0x333333);
      if (name === 'van') { for (const n of ['wheelFL','wheelFR','wheelRL','wheelRR','seat','doorL','headlights']) { const o = new THREE.Object3D(); o.name = n; g.add(o); } }
      if (name === 'templePrison') { const s = new THREE.Object3D(); s.name = 'spiritAnchor'; s.position.y = 2; g.add(s); const f = new THREE.Group(); f.name = 'fireAnchors'; for (let i = 0; i < 4; i++) f.add(new THREE.Object3D()); g.add(f); }
      return g;
    },
    instanced(name, transforms) { const g = new THREE.Group(); const im = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 6, 5), mat(0x223322), Math.max(1, transforms.length)); im.count = transforms.length; g.add(im); return g; },
    fx: { fire: fxStub, snow: fxStub, spirit: fxStub, ash: fxStub, sealBarrier: fxStub },
    materials: { snow: mat(0xe6ecf2), ice: mat(0x9fc0d8), water: mat(0x0a1420), road: mat(0xb8c2cc), rockCliff: mat(0x3a4656) },
    sky(scene) { scene.add(new THREE.HemisphereLight(0x8899bb, 0x111122, 1)); return { update() {} }; },
  };
}
