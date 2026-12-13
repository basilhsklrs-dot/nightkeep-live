// Χαρακτήρας από το art.character(kind) με AnimationMixer και ομαλές μεταβάσεις.
import * as THREE from 'three';

export class CharacterView {
  constructor(art, kind) {
    this.kind = kind;
    this.c = art.character(kind);
    this.root = new THREE.Group();
    this.root.add(this.c.root);
    this.mixer = new THREE.AnimationMixer(this.c.root);
    this.actions = new Map();
    this.currentName = null;
    this.current = null;
    this.c.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = !o.isSkinnedMesh; } });
  }

  get height() { return this.c.height; }
  get handR() { return this.c.sockets.handR; }
  get back() { return this.c.sockets.back; }

  action(name) {
    let a = this.actions.get(name);
    if (a === undefined) {
      const clip = this.c.clips[name];
      a = clip ? this.mixer.clipAction(clip) : null;
      this.actions.set(name, a);
    }
    return a;
  }

  /** Παίζει clip. duration: κλιμακώνει το timeScale ώστε να διαρκεί τόσο. */
  play(name, { loop = true, duration = 0, fade = 0.15, restart = false, speed = 1 } = {}) {
    const a = this.action(name);
    if (!a) return;
    const clipDur = a.getClip().duration || 1;
    a.timeScale = duration > 0 ? clipDur / duration : speed;
    if (this.currentName === name && !restart) return;
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = !loop;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    a.play();
    this.current = a;
    this.currentName = name;
  }

  setSpeed(speed) { if (this.current) this.current.timeScale = speed; }

  update(dt) { this.mixer.update(dt); }
}
