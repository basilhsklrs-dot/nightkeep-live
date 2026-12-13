import * as THREE from 'three';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1018);
scene.fog = new THREE.Fog(0x0b1018, 20, 120);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 4, 10);
camera.lookAt(0, 1, 0);

scene.add(new THREE.HemisphereLight(0x8899bb, 0x111122, 0.8));
const sun = new THREE.DirectionalLight(0xffccaa, 1.2);
sun.position.set(-30, 12, -20);
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0xdfe6ef }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const box = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshLambertMaterial({ color: 0x222222 }));
box.position.y = 1;
scene.add(box);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Test hook για τον Ελεγκτή
const fb = { ready: false, fps: 0, state: () => ({ scene: 'skeleton' }), input() {}, axis() {} };
window.__fb = fb;

let last = performance.now(), frames = 0, acc = 0;
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000; last = now;
  frames++; acc += dt;
  if (acc >= 1) { fb.fps = frames / acc; frames = 0; acc = 0; }
  box.rotation.y += dt;
  renderer.render(scene, camera);
  fb.ready = true;
});
