// Ουρανός σούρουπου, χαμηλός ήλιος από τα νοτιοδυτικά, ομίχλη και φώτα.

import * as THREE from 'three';
import { SHARED } from './fx.js';
import { CHAR_RIM } from './characters.js';

export const FOG_COLOR = 0x2e3e50;
// ήλιος 12° πάνω από τον ορίζοντα, από τα νοτιοδυτικά (-x, +z)
const EL = (12 * Math.PI) / 180;
export const SUN_DIR = new THREE.Vector3(-Math.cos(EL) * Math.SQRT1_2, Math.sin(EL), Math.cos(EL) * Math.SQRT1_2).normalize();

export function createSky(scene, renderer) {
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.012);
  scene.background = new THREE.Color(FOG_COLOR);

  const uniforms = {
    uSun: { value: SUN_DIR.clone() },
    uTop: { value: new THREE.Color(0x070b14) },
    uMid: { value: new THREE.Color(0x1c2636) },
    uHorizon: { value: new THREE.Color(FOG_COLOR) },
    uGlow: { value: new THREE.Color(0xff7a1a) },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // πάντα στο βάθος του far plane
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun, uTop, uMid, uHorizon, uGlow; uniform float uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.2, 0.75, h));
        // πορτοκαλί λωρίδα στον ορίζοντα, πιο έντονη προς τον ήλιο
        float toward = max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))));
        float band = exp(-abs(h - 0.03) * 14.0);
        col += uGlow * band * (0.12 + 0.55 * pow(toward, 3.0));
        // δίσκος και λάμψη του ήλιου
        float sd = max(0.0, dot(d, normalize(uSun)));
        col += vec3(1.0, 0.62, 0.32) * pow(sd, 900.0) * 2.5;
        col += vec3(1.0, 0.45, 0.2) * pow(sd, 18.0) * 0.35;
        // λίγα αχνά αστέρια ψηλά, στην αντίθετη πλευρά
        vec3 g = floor(d * 220.0);
        float st = step(0.9965, hash(g)) * smoothstep(0.25, 0.7, h) * (1.0 - toward * 0.8);
        col += vec3(0.75, 0.82, 1.0) * st * (0.5 + 0.5 * sin(uTime * 2.0 + hash(g + 3.0) * 30.0));
        // κάτω από τον ορίζοντα: ομίχλη
        col = mix(col, uHorizon, smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), mat);
  dome.name = 'skyDome';
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(0xb2c8e2, 0x26303e, 1.5);
  hemi.name = 'skyHemi';
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd2b4, 1.35);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 140;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);
  // ψυχρό αντίφως από βορειοανατολικά για να μη χάνονται οι σιλουέτες, και
  // ψυχρό fresnel-περίγραμμα στους χαρακτήρες (ανεξάρτητο από τη γωνία της κάμερας)
  const rim = new THREE.DirectionalLight(0x9ab8f0, 1.25);
  CHAR_RIM.value.set(0x6f92c8);
  rim.name = 'rim';
  rim.position.set(40, 30, -40);
  scene.add(rim);

  const _v = new THREE.Vector2();
  const center = new THREE.Vector3();
  let t = 0;
  return {
    sun, hemi, rim, dome,
    update(dt, cameraPos) {
      t += Math.min(0.1, dt || 0);
      uniforms.uTime.value = t;
      if (cameraPos) {
        dome.position.copy(cameraPos);
        // το κουτί σκιάς (40 μ.) ακολουθεί την κάμερα, κουμπωμένο σε texels για να μη «τρέμει»
        const step = 40 / 1024;
        center.set(Math.round(cameraPos.x / step) * step, 0, Math.round(cameraPos.z / step) * step);
        sun.target.position.copy(center);
        sun.position.copy(center).addScaledVector(SUN_DIR, 70);
        sun.target.updateMatrixWorld();
      }
      if (renderer && renderer.getDrawingBufferSize) {
        renderer.getDrawingBufferSize(_v);
        SHARED.uPx.value = _v.y * 0.5;
      }
    },
  };
}
