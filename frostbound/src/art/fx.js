// Εφέ με σωματίδια (Points + μικρά shaders): φωτιά, χιόνι, πνεύμα, στάχτη, σφραγίδα.

import * as THREE from 'three';
import { canvas, canvasTexture, PAL } from './util.js';

/** Κοινό uniform: μισό ύψος του drawing buffer σε pixels (το ενημερώνει το sky.update). */
export const SHARED = { uPx: { value: 400 } };

const POINT_VS = /* glsl */`
  attribute float aSize;
  attribute vec4 aColor;
  uniform float uPx;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uPx / max(0.1, -mv.z), 0.0, 256.0);
  }
`;
const POINT_FS = /* glsl */`
  varying vec4 vColor;
  uniform float uSoft;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    float a = smoothstep(1.0, uSoft, r);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  }
`;

function pointMaterial({ additive = true, soft = 0.0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uPx: SHARED.uPx, uSoft: { value: soft } },
    vertexShader: POINT_VS,
    fragmentShader: POINT_FS,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function pointCloud(n, mat) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const col = new Float32Array(n * 4);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return { pts, pos, size, col, g };
}
function flush(pc) {
  pc.g.attributes.position.needsUpdate = true;
  pc.g.attributes.aSize.needsUpdate = true;
  pc.g.attributes.aColor.needsUpdate = true;
}

// χρώματα φωτιάς κατά την ηλικία (0 → 1)
const FIRE_RAMP = [
  [0.0, [1.0, 0.95, 0.7]],
  [0.18, [1.0, 0.72, 0.25]],
  [0.45, [1.0, 0.42, 0.08]],
  [0.75, [0.7, 0.12, 0.03]],
  [1.0, [0.15, 0.03, 0.02]],
];
function ramp(t, out) {
  for (let i = 1; i < FIRE_RAMP.length; i++) {
    if (t <= FIRE_RAMP[i][0]) {
      const [t0, c0] = FIRE_RAMP[i - 1];
      const [t1, c1] = FIRE_RAMP[i];
      const k = (t - t0) / (t1 - t0);
      out[0] = c0[0] + (c1[0] - c0[0]) * k; out[1] = c0[1] + (c1[1] - c0[1]) * k; out[2] = c0[2] + (c1[2] - c0[2]) * k;
      return out;
    }
  }
  out[0] = 0; out[1] = 0; out[2] = 0;
  return out;
}

/** Φωτιά: φλόγες (προσθετικές), σπίθες και καπνός. scale 1 ≈ φωτιά 1 μ. */
export function fire(scale = 1) {
  const s = Math.max(0.1, scale);
  const object = new THREE.Group();
  object.name = 'fx_fire';
  const NF = Math.round(26 + 34 * Math.min(2.5, s));
  const NS = Math.round(8 + 10 * Math.min(2.5, s));
  const flames = pointCloud(NF + NS, pointMaterial({ additive: true, soft: 0.0 }));
  object.add(flames.pts);
  let smoke = null;
  const NK = s >= 0.8 ? Math.round(10 * Math.min(2.5, s)) : 0;
  if (NK) { smoke = pointCloud(NK, pointMaterial({ additive: false, soft: 0.2 })); smoke.pts.renderOrder = -1; object.add(smoke.pts); }
  // πυρήνας: μικρή λάμψη που τρεμοπαίζει
  const glowTex = glowTexture();
  let core = null;
  if (glowTex) {
    core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    core.scale.setScalar(2.4 * s);
    core.position.y = 0.35 * s;
    object.add(core);
  }
  const N = NF + NS;
  const age = new Float32Array(N), life = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N), vz = new Float32Array(N), sz = new Float32Array(N);
  const kAge = new Float32Array(NK), kLife = new Float32Array(NK), kv = new Float32Array(NK * 3);
  let intensity = 1;
  let time = 0;
  const c = [0, 0, 0];
  const spawn = (i) => {
    const spark = i >= NF;
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.35 * s;
    flames.pos[i * 3] = Math.cos(a) * d;
    flames.pos[i * 3 + 1] = Math.random() * 0.1 * s;
    flames.pos[i * 3 + 2] = Math.sin(a) * d;
    vx[i] = (Math.random() - 0.5) * (spark ? 1.2 : 0.3) * s;
    vz[i] = (Math.random() - 0.5) * (spark ? 1.2 : 0.3) * s;
    vy[i] = (spark ? 2.2 + Math.random() * 2.5 : 1.1 + Math.random() * 0.9) * Math.sqrt(s);
    life[i] = spark ? 0.8 + Math.random() * 1.0 : 0.45 + Math.random() * 0.5;
    age[i] = 0;
    sz[i] = spark ? 0.04 + Math.random() * 0.04 : (0.35 + Math.random() * 0.4) * s;
  };
  for (let i = 0; i < N; i++) { spawn(i); age[i] = Math.random() * life[i]; }
  const spawnSmoke = (i) => {
    kAge[i] = 0; kLife[i] = 2.2 + Math.random() * 1.5;
    smoke.pos[i * 3] = (Math.random() - 0.5) * 0.4 * s;
    smoke.pos[i * 3 + 1] = 0.9 * s;
    smoke.pos[i * 3 + 2] = (Math.random() - 0.5) * 0.4 * s;
    kv[i * 3] = (Math.random() - 0.3) * 0.4; kv[i * 3 + 1] = 1.0 + Math.random() * 0.6; kv[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
  };
  for (let i = 0; i < NK; i++) { spawnSmoke(i); kAge[i] = Math.random() * kLife[i]; }
  const api = {
    object,
    flicker: 1,
    setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); },
    update(dt) {
      const d = Math.min(0.1, dt || 0);
      time += d;
      for (let i = 0; i < N; i++) {
        age[i] += d;
        if (age[i] >= life[i]) { if (intensity > 0.02 && Math.random() < 0.3 + intensity) spawn(i); else { age[i] = life[i]; flames.size[i] = 0; continue; } }
        const t = age[i] / life[i];
        const spark = i >= NF;
        // ρεύμα που στενεύει προς τα πάνω + στροβιλισμός
        const sw = Math.sin(time * 7 + i) * 0.4 * s;
        vx[i] += (-flames.pos[i * 3] * (spark ? 0.3 : 2.4) + sw) * d;
        vz[i] += (-flames.pos[i * 3 + 2] * (spark ? 0.3 : 2.4) + Math.cos(time * 6 + i * 1.3) * 0.4 * s) * d;
        flames.pos[i * 3] += vx[i] * d;
        flames.pos[i * 3 + 1] += vy[i] * d;
        flames.pos[i * 3 + 2] += vz[i] * d;
        if (spark) {
          flames.size[i] = sz[i] * (1 - t * 0.5);
          flames.col[i * 4] = 1; flames.col[i * 4 + 1] = 0.75 - t * 0.4; flames.col[i * 4 + 2] = 0.3 - t * 0.25; flames.col[i * 4 + 3] = (1 - t) * intensity;
        } else {
          ramp(t, c);
          flames.size[i] = sz[i] * (0.6 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * 0.8) * (0.5 + intensity * 0.5);
          flames.col[i * 4] = c[0]; flames.col[i * 4 + 1] = c[1]; flames.col[i * 4 + 2] = c[2];
          flames.col[i * 4 + 3] = (t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9) * 0.75 * intensity;
        }
      }
      flush(flames);
      if (smoke) {
        for (let i = 0; i < NK; i++) {
          kAge[i] += d;
          if (kAge[i] >= kLife[i]) spawnSmoke(i);
          const t = kAge[i] / kLife[i];
          smoke.pos[i * 3] += (kv[i * 3] + 0.25) * d;
          smoke.pos[i * 3 + 1] += kv[i * 3 + 1] * d;
          smoke.pos[i * 3 + 2] += kv[i * 3 + 2] * d;
          smoke.size[i] = (0.5 + t * 1.8) * s;
          smoke.col[i * 4] = 0.05; smoke.col[i * 4 + 1] = 0.05; smoke.col[i * 4 + 2] = 0.06;
          smoke.col[i * 4 + 3] = Math.sin(t * Math.PI) * 0.35 * intensity;
        }
        flush(smoke);
      }
      api.flicker = 0.75 + 0.15 * Math.sin(time * 17) + 0.1 * Math.sin(time * 31 + 1.3) + (Math.random() - 0.5) * 0.08;
      if (core) {
        core.material.opacity = 0.45 * intensity * api.flicker;
        core.scale.setScalar(2.4 * s * (0.9 + 0.1 * api.flicker));
      }
    },
  };
  api.update(0.016);
  return api;
}

let GLOW = null;
function glowTexture() {
  if (GLOW !== null) return GLOW;
  const c = canvas(64, 64);
  if (!c) { GLOW = undefined; return GLOW; }
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  GLOW = canvasTexture(c, { repeat: false });
  return GLOW;
}

/** Χιόνι που πέφτει πλάγια γύρω από την κάμερα. Όλη η κίνηση στον shader. */
export function snow(count = 1500) {
  const n = Math.max(1, count | 0);
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const BOX = [70, 34, 70];
  for (let i = 0; i < n; i++) {
    pos[i * 3] = Math.random() * BOX[0];
    pos[i * 3 + 1] = Math.random() * BOX[1];
    pos[i * 3 + 2] = Math.random() * BOX[2];
    seed[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = {
    uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...BOX) },
    uWind: { value: new THREE.Vector3(2.2, -1.6, 0.9) }, uPx: SHARED.uPx,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      attribute float aSeed;
      uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uWind; uniform float uPx;
      varying float vA;
      void main() {
        vec3 p = position + uWind * uTime * (0.7 + aSeed * 0.6);
        p.x += sin(uTime * (0.8 + aSeed) + aSeed * 40.0) * 0.6;
        p.z += cos(uTime * (0.6 + aSeed) + aSeed * 23.0) * 0.6;
        vec3 origin = uCam - uBox * 0.5;
        p = mod(p - origin, uBox) + origin;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        vA = smoothstep(0.3, 2.0, dist) * (1.0 - smoothstep(18.0, 34.0, dist));
        gl_PointSize = clamp((0.05 + aSeed * 0.06) * projectionMatrix[1][1] * uPx / max(0.1, dist), 1.0, 24.0);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.4, 1.0, r)) * vA * 0.9;
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.92, 0.95, 1.0, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const object = new THREE.Points(g, mat);
  object.name = 'fx_snow';
  object.frustumCulled = false;
  object.renderOrder = 10;
  let t = 0;
  return {
    object,
    update(dt, cameraPos) {
      t += Math.min(0.1, dt || 0);
      uniforms.uTime.value = t;
      if (cameraPos) uniforms.uCam.value.copy(cameraPos);
    },
  };
}

/** Πνεύμα: σπείρα από γαλάζια φώτα που ανεβαίνει 12 μ. σε 3 δ. */
export function spirit() {
  const N = 90;
  const pc = pointCloud(N, pointMaterial({ additive: true }));
  const object = new THREE.Group();
  object.name = 'fx_spirit';
  object.add(pc.pts);
  const glowTex = glowTexture();
  let head = null;
  if (glowTex) {
    head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: PAL.spirit, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(2.5);
    object.add(head);
  }
  let t = 0;
  const DUR = 3.0, H = 12;
  const api = {
    object,
    done: false,
    update(dt) {
      if (api.done) return;
      t += Math.min(0.1, dt || 0);
      const k = Math.min(1, t / DUR);
      const headY = H * (1 - Math.pow(1 - k, 2));
      for (let i = 0; i < N; i++) {
        const f = i / N; // 0 = κεφάλι, 1 = ουρά
        const y = Math.max(0, headY - f * 5.5);
        const ang = y * 1.4 + t * 5 + (i % 3) * 2.094;
        const rad = 0.3 + 1.2 * Math.sin(Math.min(1, y / H) * Math.PI) * (1 - f * 0.4);
        pc.pos[i * 3] = Math.cos(ang) * rad;
        pc.pos[i * 3 + 1] = y;
        pc.pos[i * 3 + 2] = Math.sin(ang) * rad;
        pc.size[i] = (0.35 - f * 0.25) * (1 + 0.3 * Math.sin(t * 9 + i));
        const fade = k > 0.85 ? (1 - k) / 0.15 : 1;
        pc.col[i * 4] = 0.62 + 0.38 * (1 - f); pc.col[i * 4 + 1] = 0.91; pc.col[i * 4 + 2] = 1;
        pc.col[i * 4 + 3] = (1 - f) * 0.9 * fade;
      }
      flush(pc);
      if (head) {
        head.position.set(0, headY, 0);
        head.material.opacity = k > 0.85 ? (1 - k) / 0.15 : 1;
      }
      if (t >= DUR) { api.done = true; object.visible = false; }
    },
  };
  api.update(0);
  return api;
}

/** «Αίμα» = μαύρη στάχτη + σπίθες στο χτύπημα. */
export function ash(pos) {
  const object = new THREE.Group();
  object.name = 'fx_ash';
  if (pos) object.position.copy(pos);
  const NA = 18, NS = 14;
  const a = pointCloud(NA, pointMaterial({ additive: false, soft: 0.3 }));
  const s = pointCloud(NS, pointMaterial({ additive: true }));
  object.add(a.pts, s.pts);
  const va = new Float32Array(NA * 3), vs = new Float32Array(NS * 3);
  for (let i = 0; i < NA; i++) { va[i * 3] = (Math.random() - 0.5) * 3; va[i * 3 + 1] = Math.random() * 2.5 + 0.5; va[i * 3 + 2] = (Math.random() - 0.5) * 3; }
  for (let i = 0; i < NS; i++) { vs[i * 3] = (Math.random() - 0.5) * 6; vs[i * 3 + 1] = Math.random() * 4 + 1; vs[i * 3 + 2] = (Math.random() - 0.5) * 6; }
  let t = 0;
  const DUR = 0.8;
  const api = {
    object,
    done: false,
    update(dt) {
      if (api.done) return;
      const d = Math.min(0.1, dt || 0);
      t += d;
      const k = t / DUR;
      for (let i = 0; i < NA; i++) {
        va[i * 3 + 1] -= 4 * d; va[i * 3] *= 0.97; va[i * 3 + 2] *= 0.97;
        for (let j = 0; j < 3; j++) a.pos[i * 3 + j] += va[i * 3 + j] * d;
        a.size[i] = 0.09 + (i % 3) * 0.03;
        a.col[i * 4] = 0.03; a.col[i * 4 + 1] = 0.03; a.col[i * 4 + 2] = 0.035; a.col[i * 4 + 3] = Math.max(0, 1 - k);
      }
      for (let i = 0; i < NS; i++) {
        vs[i * 3 + 1] -= 9 * d;
        for (let j = 0; j < 3; j++) s.pos[i * 3 + j] += vs[i * 3 + j] * d;
        s.size[i] = 0.06 * (1 - k * 0.5);
        s.col[i * 4] = 1; s.col[i * 4 + 1] = 0.6; s.col[i * 4 + 2] = 0.2; s.col[i * 4 + 3] = Math.max(0, 1 - k * 1.4);
      }
      flush(a); flush(s);
      if (t >= DUR) { api.done = true; object.visible = false; }
    },
  };
  api.update(0);
  return api;
}

let RUNES = null;
function runeTexture() {
  if (RUNES !== null) return RUNES;
  const c = canvas(256, 256);
  if (!c) { RUNES = undefined; return RUNES; }
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#fff';
  g.lineCap = 'square';
  let seed = 9;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // επινοημένοι «ρούνοι» του Τάγματος: γωνιώδεις γραμμές σε κάθετες στήλες
  for (let col = 0; col < 6; col++) {
    for (let row = 0; row < 7; row++) {
      const x = 18 + col * 42, y = 12 + row * 36;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x, y + 26);
      const k = Math.floor(r() * 4);
      if (k === 0) { g.moveTo(x, y + 6); g.lineTo(x + 12, y); }
      if (k === 1) { g.moveTo(x, y + 13); g.lineTo(x + 12, y + 6); g.moveTo(x, y + 13); g.lineTo(x + 12, y + 20); }
      if (k === 2) { g.moveTo(x, y); g.lineTo(x + 12, y + 13); g.lineTo(x, y + 26); }
      if (k === 3) { g.moveTo(x - 8, y + 10); g.lineTo(x + 8, y + 18); }
      g.stroke();
    }
  }
  RUNES = canvasTexture(c);
  return RUNES;
}

/** Σφραγίδα της πύλης: ημιδιάφανο ιώδες τείχος 6.4×6 μ. (επίπεδο XY, βάση στο y=0). */
export function sealBarrier() {
  const tex = runeTexture();
  const uniforms = { uTime: { value: 0 }, uOpen: { value: 0 }, uMap: { value: tex || null }, uHasMap: { value: tex ? 1 : 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uOpen; uniform sampler2D uMap; uniform float uHasMap;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 uv = vUv;
        float rune = uHasMap > 0.5 ? texture2D(uMap, vec2(uv.x * 1.5, uv.y * 1.4 - uTime * 0.05)).r : 0.0;
        float edge = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(1.0, 0.85, uv.y);
        float wave = 0.5 + 0.5 * sin(uv.y * 18.0 - uTime * 2.5 + sin(uv.x * 9.0 + uTime) * 1.5);
        // εξάγωνο με κλειστό μάτι στο κέντρο
        vec2 c = (uv - vec2(0.5, 0.52)) * vec2(1.07, 1.0);
        vec2 q = abs(c);
        float hex = max(q.x * 0.866 + q.y * 0.5, q.y);
        float ring = smoothstep(0.012, 0.0, abs(hex - 0.16));
        float eye = smoothstep(0.012, 0.0, abs(c.y + c.x * c.x * 3.0 - 0.01)) * step(abs(c.x), 0.09);
        float dissolve = step(uOpen, hash(floor(uv * 40.0)) * 0.98 + 0.01);
        vec3 col = vec3(0.48, 0.12, 0.32) * (0.35 + wave * 0.35) + vec3(0.85, 0.35, 0.7) * (rune * 0.6 + ring + eye);
        float a = (0.28 + wave * 0.12 + rune * 0.35 + ring + eye) * edge * dissolve * (1.0 - uOpen);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const geo = new THREE.PlaneGeometry(6.4, 6, 1, 1);
  geo.translate(0, 3, 0);
  const object = new THREE.Mesh(geo, mat);
  object.name = 'fx_sealBarrier';
  let open = false;
  let k = 0;
  return {
    object,
    get open() { return open; },
    setOpen(b) { open = !!b; if (!open) object.visible = true; },
    update(dt) {
      const d = Math.min(0.1, dt || 0);
      uniforms.uTime.value += d;
      k += ((open ? 1 : 0) - k) * Math.min(1, d * 2.5);
      if (open && k > 0.985) k = 1;
      uniforms.uOpen.value = k;
      object.visible = k < 1;
    },
  };
}
