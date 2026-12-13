// Renderer, σκηνή, κάμερα, φως με σκιά, δυναμική ανάλυση (σχέδιο 3.12).
import * as THREE from 'three';

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const maxPR = Math.min(window.devicePixelRatio || 1, 1.5);
  let pixelRatio = maxPR;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = true;
  renderer.domElement.id = 'game-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 220);

  // Δυναμική ανάλυση: < 28 fps για 3 δ → -0.25, > 50 για 5 δ → +0.25
  let low = 0, high = 0;
  function adapt(dt, fps) {
    if (!fps) return;
    if (fps < 28) { low += dt; high = 0; } else if (fps > 50) { high += dt; low = 0; } else { low = 0; high = 0; }
    if (low > 3 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); low = 0; }
    if (high > 5 && pixelRatio < maxPR) { pixelRatio = Math.min(maxPR, pixelRatio + 0.25); renderer.setPixelRatio(pixelRatio); high = 0; }
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  return { renderer, scene, camera, adapt, resize, get pixelRatio() { return pixelRatio; } };
}

/** Βρίσκει τον ήλιο του `art.sky` (ή φτιάχνει δικό του) και ρυθμίζει τη μία σκιά. */
export function setupSun(scene) {
  let sun = null;
  scene.traverse((o) => { if (!sun && o.isDirectionalLight) sun = o; });
  if (!sun) {
    sun = new THREE.DirectionalLight(0xffc89a, 1.6);
    sun.position.set(-60, 22, 40); // χαμηλός ήλιος από νοτιοδυτικά
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0x8a97a8, 0x1a2230, 0.9));
  }
  if (!scene.fog) scene.fog = new THREE.FogExp2(0x3a4656, 0.012);
  if (!scene.background) scene.background = new THREE.Color(0x3a4656);
  if (!sun.target.parent) scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = -20; c.right = 20; c.top = 20; c.bottom = -20; c.near = 1; c.far = 120;
  c.updateProjectionMatrix();
  sun.shadow.bias = -0.0008;
  const offset = sun.position.clone().sub(sun.target.position).normalize().multiplyScalar(50);
  return {
    sun,
    follow(x, y, z) {
      sun.target.position.set(x, y, z);
      sun.position.set(x + offset.x, y + offset.y, z + offset.z);
      sun.target.updateMatrixWorld();
    },
  };
}

/** Ψυχρό γέμισμα από τη μεριά της κάμερας (χωρίς σκιά): ο ήρωας διαβάζεται και από πίσω. */
export function createFillLight(scene) {
  const fill = new THREE.DirectionalLight(0xa9c2e8, 0.85);
  fill.castShadow = false;
  fill.name = 'cameraFill';
  scene.add(fill, fill.target);
  return {
    light: fill,
    follow(cam, focus) {
      // από την κάμερα, λίγο ψηλότερα, προς τον ήρωα
      fill.position.set(cam.x, cam.y + 2.5, cam.z);
      fill.target.position.set(focus.x, focus.y + 1, focus.z);
      fill.target.updateMatrixWorld();
    },
  };
}
