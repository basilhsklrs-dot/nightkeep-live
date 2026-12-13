// Υλικά εδάφους: χιόνι, πάγος, νερό, μονοπάτι, βράχος γκρεμού.
// Οι υφές είναι canvas noise (256²) και εφαρμόζονται σε συντεταγμένες κόσμου (xz),
// άρα δουλεύουν σε οποιαδήποτε γεωμετρία εδάφους, με ή χωρίς UV.

import * as THREE from 'three';
import { canvas, canvasTexture, rng } from './util.js';

function noiseCanvas(size, seed, paint) {
  const c = canvas(size, size);
  if (!c) return null;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const r = rng(seed);
  // value noise σε 3 οκτάβες, tileable
  const grids = [8, 16, 48].map((n) => ({ n, v: Array.from({ length: n * n }, () => r()) }));
  const sample = ({ n, v }, x, y) => {
    const fx = (x / size) * n, fy = (y / size) * n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => v[((j % n + n) % n) * n + ((i % n + n) % n)];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = sample(grids[0], x, y) * 0.55 + sample(grids[1], x, y) * 0.3 + sample(grids[2], x, y) * 0.15;
      const [R, G, B] = paint(n, r(), x, y);
      const i = (y * size + x) * 4;
      img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { c, g, r };
}

const lerp = (a, b, t) => a + (b - a) * t;
const mixc = (c0, c1, t) => [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];

/** Προσθέτει world-space UV (xz / tile) σε υλικό με map. */
function worldUV(mat, tile) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTile = { value: 1 / tile };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTile;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_MAP\n  vMapUv = (modelMatrix * vec4(transformed, 1.0)).xz * uTile;\n#endif');
  };
  mat.customProgramCacheKey = () => `worldUV${tile}`;
  return mat;
}

export function makeMaterials() {
  // χιόνι: λευκό με γαλάζιες σκιές και λίγες λάμψεις
  const sn = noiseCanvas(256, 11, (n, rr) => {
    const c = mixc([196, 212, 230], [240, 244, 250], Math.min(1, n * 1.4));
    if (rr > 0.997) return [255, 255, 255];
    return c;
  });
  const snow = new THREE.MeshLambertMaterial({ color: 0xffffff });
  if (sn) { snow.map = canvasTexture(sn.c); worldUV(snow, 9); } else snow.color.set(0xe6ecf2);
  snow.name = 'snow';

  // πάγος: μπλε-γκρι, ρωγμές
  const ic = noiseCanvas(256, 23, (n) => mixc([92, 128, 156], [150, 186, 208], n));
  const ice = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 90, specular: 0x9fb8d0 });
  if (ic) {
    const g = ic.g; const r = ic.r;
    g.strokeStyle = 'rgba(230,242,255,0.7)';
    for (let i = 0; i < 26; i++) {
      g.lineWidth = 0.6 + r() * 1.2;
      let x = r() * 256, y = r() * 256;
      g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 6; j++) { x += (r() - 0.5) * 70; y += (r() - 0.5) * 70; g.lineTo(x, y); }
      g.stroke();
    }
    ice.map = canvasTexture(ic.c); worldUV(ice, 14);
  } else ice.color.set(0x8fb3c9);
  ice.name = 'ice';

  // σκοτεινό νερό του φιόρδ
  const water = new THREE.MeshPhongMaterial({ color: 0x0a1622, shininess: 120, specular: 0x50627a, transparent: true, opacity: 0.94 });
  water.name = 'water';

  // πατημένο χιόνι μονοπατιού με σκούρα ίχνη
  const rd = noiseCanvas(256, 37, (n, rr, x) => {
    let c = mixc([150, 160, 172], [196, 205, 214], n);
    const track = Math.abs(((x / 256) * 4) % 1 - 0.5);
    if (track < 0.08) c = mixc(c, [110, 116, 126], 0.5);
    if (rr > 0.985) c = [90, 92, 98];
    return c;
  });
  const road = new THREE.MeshLambertMaterial({ color: 0xffffff });
  if (rd) { road.map = canvasTexture(rd.c); worldUV(road, 6); } else road.color.set(0xb8c2cc);
  road.name = 'road';

  // βράχος γκρεμού
  const rk = noiseCanvas(256, 41, (n, rr) => {
    const c = mixc([34, 40, 50], [80, 92, 108], n);
    return rr > 0.99 ? [140, 150, 165] : c;
  });
  const rockCliff = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  if (rk) { rockCliff.map = canvasTexture(rk.c); worldUV(rockCliff, 7); } else rockCliff.color.set(0x3a4656);
  rockCliff.name = 'rockCliff';

  return { snow, ice, water, road, rockCliff };
}
