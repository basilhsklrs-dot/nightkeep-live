// Χαρακτήρες του Frostbound, φτιαγμένοι εξ ολοκλήρου με κώδικα:
// low-poly «στρογγυλεμένα» σώματα (lathe/κάψουλες 8-12 πλευρών, κωνικοί κορμοί,
// μανδύες με πτυχώσεις, μαλλιά σε τούφες) με «άκαμπτο» skinning (κάθε κορυφή σε ένα
// οστό). Ένα SkinnedMesh ανά χαρακτήρα (+1 για τα φωτεινά μέρη) και όλες οι κινήσεις
// ως keyframes σε οστά.
//
// Υλικό: ένα MeshPhong με ανά-κορυφή «κλάση υλικού» (attribute aMat = γυαλάδα,
// σκληρότητα, αυτοφωτισμός), ώστε δέρμα, μέταλλο, ύφασμα, μαλλιά και το λευκό
// corpse paint να διαφέρουν μέσα στο ίδιο draw call. Ψυχρό rim (fresnel) για το
// περίγραμμα στο σούρουπο.
//
// Σύμβαση: κοιτάζει +z, πόδια στο y=0, ύψος σε μέτρα (ήρωας 1.85).

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { PAL, mat4, orderSigil, Kit, rng } from './util.js';

// ---------------------------------------------------------------- σκελετός
const HIPS_Y = 0.98;
const BONES = [
  ['hips', null, [0, HIPS_Y, 0]],
  ['spine', 'hips', [0, 0.1, 0]],
  ['chest', 'spine', [0, 0.22, 0]],
  ['neck', 'chest', [0, 0.3, 0]],
  ['head', 'neck', [0, 0.08, 0]],
  ['hair', 'head', [0, 0.2, -0.02]],
  ['upperArmL', 'chest', [0.22, 0.26, 0]],
  ['lowerArmL', 'upperArmL', [0, -0.3, 0]],
  ['handL', 'lowerArmL', [0, -0.27, 0]],
  ['upperArmR', 'chest', [-0.22, 0.26, 0]],
  ['lowerArmR', 'upperArmR', [0, -0.3, 0]],
  ['handR', 'lowerArmR', [0, -0.27, 0]],
  ['upperLegL', 'hips', [0.11, -0.05, 0]],
  ['lowerLegL', 'upperLegL', [0, -0.45, 0]],
  ['footL', 'lowerLegL', [0, -0.45, 0]],
  ['upperLegR', 'hips', [-0.11, -0.05, 0]],
  ['lowerLegR', 'upperLegR', [0, -0.45, 0]],
  ['footR', 'lowerLegR', [0, -0.45, 0]],
];
const BONE_NAMES = BONES.map((b) => b[0]);

function makeSkeleton() {
  const bones = {};
  const list = [];
  for (const [name, parent, pos] of BONES) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...pos);
    bones[name] = b;
    list.push(b);
    if (parent) bones[parent].add(b);
  }
  return { bones, list };
}

// ---------------------------------------------------------------- υλικό χαρακτήρων
// κλάσεις υλικού: [γυαλάδα (specular strength), σκληρότητα (shininess), αυτοφωτισμός]
const MAT = {
  cloth: [0.06, 8, 0],
  cloth2: [0.12, 10, 0.04],
  leather: [0.75, 26, 0],
  leatherDull: [0.35, 14, 0],
  metal: [2.2, 70, 0.08],
  silver: [2.6, 90, 0.18],
  hair: [0.14, 30, 0],
  fur: [0.05, 6, 0.03],
  face: [0.15, 12, 0.7],
  neck: [0.12, 10, 0.5],
  paint: [0.12, 40, 0],
  void: [0, 4, 0],
};

// κοινό ψυχρό rim για όλους τους χαρακτήρες (το art.sky μπορεί να το αλλάξει)
export const CHAR_RIM = { value: new THREE.Color(0x5a7aa8) };
let CHAR_MAT = null;
let GLOW_MAT = null;
function charMaterial() {
  if (CHAR_MAT) return CHAR_MAT;
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xdde8ff, shininess: 30 });
  m.name = 'fb_character';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = CHAR_RIM;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMat;\nvarying vec3 vMat;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvMat = aMat;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMat;\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vMat.z;
        {
          float fr = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += uRim * pow(fr, 2.5) * (0.45 + min(vMat.x, 1.0) * 0.55) * (1.0 - vMat.z);
        }`)
      .replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
        material.specularStrength = vMat.x;
        material.specularShininess = vMat.y;`);
  };
  m.customProgramCacheKey = () => 'fbChar2';
  CHAR_MAT = m;
  return m;
}
function glowMaterial() {
  if (!GLOW_MAT) { GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true }); GLOW_MAT.name = 'fb_characterGlow'; }
  return GLOW_MAT;
}

// ---------------------------------------------------------------- γεωμετρία
const _c = new THREE.Color();
const V2 = (x, y) => new THREE.Vector2(x, y);

/**
 * Έτοιμη για merge γεωμετρία: μη-indexed, position/normal/color/aMat.
 * smooth: λείες normals (κάψουλες, κεφάλι)· αλλιώς επίπεδες (low-poly όψεις).
 */
function prepC(geo, color, matrix, mat = MAT.leather, smooth = true) {
  let g = geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  if (smooth) {
    g = mergeVertices(g, 1e-4);
    g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    g = g.index ? g.toNonIndexed() : g;
  } else {
    if (matrix) g.applyMatrix4(matrix);
    g = g.index ? g.toNonIndexed() : g;
    g.computeVertexNormals();
  }
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    if (typeof color === 'function') _c.set(color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)));
    else _c.set(color);
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const am = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { am[i * 3] = mat[0]; am[i * 3 + 1] = mat[1]; am[i * 3 + 2] = mat[2]; }
  g.setAttribute('aMat', new THREE.BufferAttribute(am, 3));
  return g;
}

/** Αντίγραφο με ανάποδη φορά και normals προς τα μέσα (για μανδύες/ποδιές). */
function backface(g, inset = 0.006) {
  const b = g.clone();
  const n = b.attributes.position.count;
  for (const k of Object.keys(b.attributes)) {
    const a = b.attributes[k];
    const s = a.itemSize;
    for (let t = 0; t < n; t += 3) {
      for (let j = 0; j < s; j++) {
        const v1 = a.array[(t + 1) * s + j];
        a.array[(t + 1) * s + j] = a.array[(t + 2) * s + j];
        a.array[(t + 2) * s + j] = v1;
      }
    }
  }
  const p = b.attributes.position, nr = b.attributes.normal;
  for (let i = 0; i < n; i++) {
    const nx = nr.getX(i), ny = nr.getY(i), nz = nr.getZ(i);
    p.setXYZ(i, p.getX(i) - nx * inset, p.getY(i) - ny * inset, p.getZ(i) - nz * inset);
    nr.setXYZ(i, -nx, -ny, -nz);
  }
  // το εσωτερικό λίγο πιο σκούρο
  const c = b.attributes.color;
  for (let i = 0; i < n; i++) c.setXYZ(i, c.getX(i) * 0.7, c.getY(i) * 0.7, c.getZ(i) * 0.75);
  return b;
}

/** Περιστροφή (lathe) γύρω από τον y: prof = [[r, y], ...] από κάτω προς τα πάνω. */
function lathe(prof, segs = 8, { sx = 1, sz = 1, phiStart = 0, phiLength = Math.PI * 2 } = {}) {
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => V2(Math.max(1e-4, r), y)), segs, phiStart, phiLength);
  g.scale(sx, 1, sz);
  return g;
}

/** Κωνική κάψουλα κατά μήκος του -y: από y=0 (ακτίνα r0) ως y=-len (ακτίνα r1). */
function capsule(len, r0, r1, segs = 8, { sx = 1, sz = 1 } = {}) {
  return lathe([
    [0, -len - r1 * 0.55], [r1 * 0.72, -len - r1 * 0.38], [r1, -len],
    [(r0 + r1) * 0.52, -len * 0.5], [r0, 0], [r0 * 0.72, r0 * 0.4], [0, r0 * 0.55],
  ], segs, { sx, sz });
}

function ellipsoid(rx, ry, rz, w = 8, h = 6) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}

function displace(g, fn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = fn(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, r[0], r[1], r[2]);
  }
  return g;
}

/** Αιχμή-κώνος από το p προς την κατεύθυνση dir. */
function coneTo(r, h, p, dir, segs = 4) {
  const g = new THREE.ConeGeometry(r, h, segs);
  g.translate(0, h / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
  g.applyQuaternion(q);
  g.translate(...p);
  return g;
}

/**
 * Ύφασμα που κρέμεται γύρω από τον y (μανδύας, ποδιά): στήλες σε τόξο, σειρές από
 * yTop ως yBot. rFn(phi, t) ακτίνα (t: 0 πάνω, 1 κάτω), hem(i) επιπλέον κόψιμο στο κάτω άκρο.
 */
function drape({ phi0, phi1, cols, rows, yTop, yBot, rFn, sx = 1, sz = 1, hem = () => 0 }) {
  const pos = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i <= cols; i++) {
      const phi = phi0 + (phi1 - phi0) * (i / cols);
      const r = rFn(phi, t);
      const y = yTop + (yBot - yTop) * t + (j === rows ? hem(i) : 0);
      pos.push(Math.sin(phi) * r * sx, y, Math.cos(phi) * r * sz);
    }
  }
  const W = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      // φορά ώστε οι normals να κοιτάζουν προς τα έξω
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Τούφα μαλλιών: πεπλατυσμένος κώνος που πέφτει και «ξεχειλώνει» προς out. */
function strand({ root, len, w, t, out, push, rotY }) {
  const g = lathe([[0, -len], [0.55, -len * 0.72], [1, -len * 0.25], [0.8, 0.02], [0, 0.05]], 4);
  g.scale(w / 2, 1, t / 2);
  g.rotateY(rotY);
  g.translate(root[0], root[1], root[2]);
  const o = new THREE.Vector3(...out).normalize();
  displace(g, (x, y, z) => {
    const k = Math.min(1, Math.max(0, (root[1] - y) / 0.3)) ** 0.65;
    return [x + o.x * push * k, y, z + o.z * push * k];
  });
  return g;
}

// ---------------------------------------------------------------- σώματα
class Body {
  constructor() { this.parts = []; }
  /** geo σε συντεταγμένες οστού. opt: { pos, rot, scale, matrix, mat, smooth, bucket, twoSided } */
  add(bone, geo, color, opt = {}) {
    const m = opt.matrix || (opt.pos || opt.rot || opt.scale ? mat4(opt.pos || [0, 0, 0], opt.rot || [0, 0, 0], opt.scale ?? 1) : null);
    const g = prepC(geo, color, m, opt.mat || MAT.leather, opt.smooth ?? true);
    const bucket = opt.bucket || 'solid';
    this.parts.push({ bone, g, bucket });
    if (opt.twoSided) this.parts.push({ bone, g: backface(g), bucket });
    return g;
  }
  box(bone, w, h, d, color, pos, opt = {}) {
    return this.add(bone, new THREE.BoxGeometry(w, h, d), color, { ...opt, pos, smooth: false });
  }
  spike(bone, r, h, p, dir, color = PAL.steel, mat = MAT.metal) {
    return this.add(bone, coneTo(r, h, p, dir), color, { mat, smooth: false });
  }
  /** Μέρη από Kit (π.χ. σύμβολο του Τάγματος) πάνω σε οστό. */
  kit(bone, kit) {
    for (const bucket of Object.keys(kit.b)) for (const g of kit.b[bucket]) this.parts.push({ bone, g, bucket, raw: true });
    return this;
  }
}

/**
 * Corpse paint ως «χαλκομανίες» προβαλλόμενες πάνω στο κεφάλι (raycast από μπροστά).
 * Τα σχήματα είναι πολύγωνα στο επίπεδο xy του οστού head.
 */
function decal(body, headGeo, pts, color, mat, { off = 0.0025, bucket = 'solid', mirror = false } = {}) {
  const tgt = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial());
  const rc = new THREE.Raycaster();
  const o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, -1);
  const sides = mirror ? [1, -1] : [1];
  for (const s of sides) {
    const shape = new THREE.Shape(pts.map(([x, y]) => V2(x * s, y)));
    let g = new THREE.ShapeGeometry(shape);
    g = new TessellateModifier(0.02, 4).modify(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      o.set(p.getX(i), p.getY(i), 0.5);
      rc.set(o, d);
      const hit = rc.intersectObject(tgt, false)[0];
      p.setZ(i, hit ? hit.point.z + off : 0.06);
    }
    body.add('head', g, color, { mat, smooth: false, bucket });
  }
}

const CY = 0.1; // κέντρο κεφαλιού (y, στο οστό head)
const HEAD_R = [0.088, 0.112, 0.1];

/** Στρογγυλό κεφάλι με σαγόνι. Επιστρέφει τη γεωμετρία (για προβολή του corpse paint). */
function head(body, color, mat) {
  const g = new THREE.SphereGeometry(1, 12, 9);
  displace(g, (x, y, z) => {
    let X = x, Z = z;
    if (y < 0) { X *= 1 - 0.3 * Math.pow(-y, 1.3); if (z > 0) Z *= 1 + 0.1 * -y; }
    if (z > 0.55) Z -= (z - 0.55) * 0.25; // πιο επίπεδο πρόσωπο
    if (y > 0.2 && z < 0) Z *= 1.06; // πίσω μέρος του κρανίου
    return [X * HEAD_R[0], y * HEAD_R[1] + CY, Z * HEAD_R[2] + 0.008];
  });
  return body.add('head', g, color, { mat });
}

function corpseFace(body, { cracks = false, eyes = null } = {}) {
  const skin = 0xf6f6f2;
  const hg = head(body, skin, MAT.face);
  // μύτη (η άκρη της μαύρη)
  const nose = coneTo(0.017, 0.042, [0, CY - 0.002, 0.096], [0, -0.42, 1], 4);
  body.add('head', nose, (x, y, z) => (z > 0.128 ? 0x050505 : skin), { mat: MAT.face, smooth: false });
  const K = 0x030304;
  // κόγχες: αγκάθι προς το μέτωπο, γωνία προς τα έξω, στάλα στο μάγουλο
  const eye = [
    [0.011, CY + 0.03], [0.019, CY + 0.064], [0.03, CY + 0.042], [0.046, CY + 0.075], [0.056, CY + 0.036],
    [0.074, CY + 0.012], [0.054, CY + 0.0], [0.047, CY - 0.05], [0.037, CY - 0.008], [0.022, CY - 0.026], [0.014, CY + 0.004],
  ];
  decal(body, hg, eye, K, MAT.paint, { mirror: true });
  // γραμμή στη μέση του μετώπου
  decal(body, hg, [[-0.005, CY + 0.07], [0.005, CY + 0.07], [0.0025, CY + 0.028], [-0.0025, CY + 0.028]], K, MAT.paint);
  // στόμα: μαύρα χείλη, «ραφές» προς το πηγούνι και γωνίες προς τα ζυγωματικά
  const mouth = [
    [-0.034, CY - 0.058], [-0.016, CY - 0.052], [0, CY - 0.055], [0.016, CY - 0.052], [0.034, CY - 0.058],
    [0.052, CY - 0.038], [0.04, CY - 0.066], [0.022, CY - 0.074], [0.008, CY - 0.076], [0, CY - 0.104],
    [-0.008, CY - 0.076], [-0.022, CY - 0.074], [-0.04, CY - 0.066], [-0.052, CY - 0.038],
  ];
  decal(body, hg, mouth, K, MAT.paint);
  if (eyes) decal(body, hg, [[0.028, CY + 0.018], [0.044, CY + 0.02], [0.046, CY + 0.012], [0.03, CY + 0.01]], eyes, MAT.void, { mirror: true, off: 0.004, bucket: 'glow' });
  if (cracks) {
    const g = 'glow', c = PAL.orderGlow;
    decal(body, hg, [[-0.02, CY + 0.07], [-0.014, CY + 0.071], [-0.03, CY + 0.03], [-0.008, CY + 0.0], [-0.013, CY - 0.001], [-0.036, CY + 0.03]], c, MAT.void, { off: 0.004, bucket: g });
    decal(body, hg, [[0.058, CY - 0.02], [0.063, CY - 0.018], [0.05, CY - 0.06], [0.062, CY - 0.085], [0.057, CY - 0.087], [0.045, CY - 0.06]], c, MAT.void, { off: 0.004, bucket: g });
    decal(body, hg, [[-0.06, CY - 0.03], [-0.055, CY - 0.032], [-0.065, CY - 0.07], [-0.07, CY - 0.068]], c, MAT.void, { off: 0.004, bucket: g });
  }
  // λαιμός
  body.add('neck', lathe([[0.056, -0.03], [0.05, 0.05], [0.052, 0.11]], 8), skin, { mat: MAT.neck });
}

/** Μακριά μαλλιά: θόλος στο κρανίο + ~20 τούφες. */
function longHair(body, color, seed = 3) {
  const r = rng(seed);
  const H = 'hair';
  const c2 = new THREE.Color(color).multiplyScalar(1.5).getHex();
  const hc = [0, CY - 0.2, 0.028]; // κέντρο κεφαλιού στο οστό hair
  const cap = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  cap.scale(HEAD_R[0] * 1.1, HEAD_R[1] * 1.06, HEAD_R[2] * 1.12);
  cap.rotateX(-0.8);
  cap.translate(hc[0], hc[1] + 0.004, hc[2]);
  body.add(H, cap, (x, y) => (y > hc[1] + 0.09 ? c2 : color), { mat: MAT.hair });
  // μπροστινή χωρίστρα: δύο τούφες που πέφτουν δίπλα στο πρόσωπο
  for (const s of [-1, 1]) {
    body.add(H, strand({ root: [s * 0.088, hc[1] + 0.045, hc[2] + 0.02], len: 0.48, w: 0.04, t: 0.03, out: [s, 0, 0.2], push: 0.08, rotY: s * 1.5 }), color, { mat: MAT.hair, smooth: false });
    body.add(H, strand({ root: [s * 0.09, hc[1] + 0.03, hc[2] - 0.01], len: 0.44, w: 0.045, t: 0.026, out: [s, 0, -0.1], push: 0.11, rotY: s * 1.5 }), c2, { mat: MAT.hair, smooth: false });
  }
  // πλάγια και πίσω: φ = 0 πίσω, ±π/2 στα πλάγια
  const N = 14;
  for (let i = 0; i < N; i++) {
    const f = (i / (N - 1)) * 2 - 1; // -1..1
    const phi = f * 1.6 + (r() - 0.5) * 0.08;
    const rx = Math.sin(phi), rz = -Math.cos(phi);
    const back = 1 - Math.abs(f);
    const root = [rx * 0.085, hc[1] + 0.035 - back * 0.03 + r() * 0.01, hc[2] + rz * 0.09];
    const len = 0.42 + back * 0.26 + r() * 0.08;
    const outer = (i % 2) === 0;
    body.add(H, strand({ root, len, w: 0.055 + r() * 0.02, t: 0.024, out: [rx, 0, rz], push: 0.09 + back * 0.05 + (outer ? 0.015 : 0), rotY: phi }), outer ? color : c2, { mat: MAT.hair, smooth: false });
  }
}

function spikedBracer(body, bone, metal = PAL.steel) {
  body.add(bone, capsule(0.25, 0.05, 0.041, 8), 0x1a1b1f, { mat: MAT.leatherDull });
  body.add(bone, lathe([[0.05, -0.24], [0.057, -0.22], [0.06, -0.06], [0.055, -0.035]], 8), 0x34373f, { mat: MAT.leather });
  for (const y of [-0.226, -0.05]) body.add(bone, lathe([[0.058, y - 0.009], [0.063, y], [0.058, y + 0.009]], 6), 0xc4ccd6, { mat: MAT.silver });
  for (const [k, y] of [[0, -0.105], [1, -0.17]]) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + k * Math.PI / 4;
      const dx = Math.sin(a), dz = Math.cos(a);
      body.spike(bone, 0.012, 0.048, [dx * 0.056, y, dz * 0.056], [dx, 0.15, dz], metal);
    }
  }
}

function gloveFist(body, bone, color = 0x1f2025, studs = true) {
  body.add(bone, ellipsoid(0.043, 0.054, 0.047, 7, 5), color, { pos: [0, -0.05, 0.008], mat: MAT.leather });
  body.add(bone, capsule(0.04, 0.016, 0.014, 4), color, { pos: [0, -0.035, 0.04], rot: [0.9, 0, 0], mat: MAT.leather });
  if (studs) for (let i = -1; i <= 1; i++) body.spike(bone, 0.007, 0.016, [i * 0.022, -0.075, 0.035], [0, -0.4, 1], 0xd0d6de, MAT.silver);
}

function legs(body, { pants = 0x1d1e23, boot = 0x101114, strap = 0xa8b2be, wide = 1 } = {}) {
  for (const S of ['L', 'R']) {
    body.add(`upperLeg${S}`, capsule(0.45, 0.096 * wide, 0.066 * wide, 8, { sz: 1.08 }), pants, { mat: MAT.leather });
    body.add(`lowerLeg${S}`, capsule(0.16, 0.062 * wide, 0.058 * wide, 6), pants, { mat: MAT.leather });
    // μπότα: κύλινδρος με γυρισμένο πάνω χείλος, δύο αγκράφες
    body.add(`lowerLeg${S}`, lathe([[0.061, -0.45], [0.066, -0.3], [0.07, -0.17], [0.082, -0.1], [0.078, -0.085]], 8, { sx: wide, sz: wide }), boot, { mat: MAT.leather });
    for (const y of [-0.21, -0.32]) {
      body.add(`lowerLeg${S}`, lathe([[0.071, y - 0.012], [0.075, y], [0.071, y + 0.012]], 6, { sx: wide, sz: wide }), 0x2a2c31, { mat: MAT.leather });
      body.box(`lowerLeg${S}`, 0.028, 0.03, 0.012, strap, [0.0, y, 0.075 * wide], { mat: MAT.silver });
    }
    // πόδι: θόλος + σόλα + μεταλλική μύτη
    const dome = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(0.068 * wide, 0.085, 0.155);
    body.add(`foot${S}`, dome, boot, { pos: [0, 0.005, 0.055], mat: MAT.leather });
    body.box(`foot${S}`, 0.142 * wide, 0.042, 0.31, 0x34363c, [0, -0.016, 0.055], { mat: MAT.leatherDull });
    body.box(`foot${S}`, 0.1 * wide, 0.03, 0.04, strap, [0, 0.012, 0.19], { mat: MAT.metal });
  }
}

/** Μανδύας στην πλάτη με πτυχώσεις και σκισμένο κάτω άκρο. */
function cape(body, { color, color2, yTop = 0.27, yBot = -0.45, arc = 1.05, rTop = 0.19, rBot = 0.27, sx = 1.08, sz = 0.8, seed = 9 }) {
  const r = rng(seed);
  const tears = Array.from({ length: 20 }, () => r());
  const g = drape({
    phi0: Math.PI - arc, phi1: Math.PI + arc, cols: 12, rows: 4, yTop, yBot, sx, sz,
    rFn: (phi, t) => (rTop + (rBot - rTop) * t) * (1 + 0.07 * t * Math.sin(phi * 11)),
    hem: (i) => (i % 2 ? 0.07 + tears[i] * 0.06 : tears[i] * 0.03),
  });
  const span = yTop - yBot;
  return body.add('chest', g, (x, y) => ((yTop - y) / span > 0.8 ? color2 : color), { mat: MAT.cloth2, smooth: true, twoSided: true });
}

/** Γούνα στους ώμους: δαχτυλίδι από τούφες με ανοιχτόχρωμες άκρες. */
function furMantle(body, { dark = 0x45464c, light = 0x8a8c93, seed = 5, scale = 1 } = {}) {
  const r = rng(seed);
  const jag = Array.from({ length: 64 }, () => r());
  const sz0 = 0.76 * scale;
  const g = lathe([[0.262, 0.13], [0.245, 0.2], [0.19, 0.28], [0.11, 0.325], [0.072, 0.345]], 16, { sx: 1.06 * scale, sz: sz0 });
  displace(g, (x, y, z) => {
    const a = Math.atan2(x, z);
    const k = jag[Math.floor(((a + Math.PI) / (Math.PI * 2)) * 32) % 32];
    const front = Math.max(0, z / (0.25 * sz0)); // 0 πίσω/πλάγια, 1 μπροστά
    if (y < 0.16) return [x * (1 + k * 0.1), y - k * 0.07 + front * 0.1, z * (1 + k * 0.1) * (1 - front * 0.18)];
    if (y < 0.25) return [x * (1 + k * 0.04), y + front * 0.04, z * (1 + k * 0.04) * (1 - front * 0.12)];
    return [x * (1 + k * 0.04), y, z * (1 + k * 0.04)];
  });
  body.add('chest', g, (x, y) => (y < 0.17 ? light : y < 0.24 ? 0x67686f : dark), { mat: MAT.fur, smooth: false });
}

function torso(body, { jacket, pants, belt = 0x34363d, wide = 1 }) {
  body.add('hips', lathe([[0, -0.14], [0.1, -0.13], [0.145, -0.07], [0.155, 0.02], [0.15, 0.1], [0, 0.12]], 10, { sx: wide, sz: 0.7 }), pants, { mat: MAT.leather });
  body.add('hips', lathe([[0.162, 0.03], [0.171, 0.045], [0.171, 0.095], [0.162, 0.11]], 12, { sx: wide, sz: 0.73 }), belt, { mat: MAT.leather });
  body.add('spine', lathe([[0.148, -0.04], [0.152, 0.06], [0.168, 0.16], [0.178, 0.24]], 10, { sx: wide, sz: 0.66 }), jacket, { mat: MAT.leather });
  body.add('chest', lathe([[0.172, -0.06], [0.19, 0.05], [0.205, 0.15], [0.2, 0.22], [0.175, 0.27], [0.12, 0.305], [0.06, 0.32], [0, 0.322]], 10, { sx: 1.1 * wide, sz: 0.62 }), jacket, { mat: MAT.leather });
}

function heroBody() {
  const b = new Body();
  const jacket = 0x33363e, pants = 0x24262c;
  torso(b, { jacket, pants });
  // ζώνη: αγκράφα και καρφιά
  b.box('hips', 0.075, 0.058, 0.014, 0xd0d6de, [0, 0.07, 0.124], { mat: MAT.silver });
  b.box('hips', 0.04, 0.03, 0.016, 0x0a0a0c, [0, 0.07, 0.126], { mat: MAT.paint });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    if (Math.abs(Math.sin(a)) < 0.3 && Math.cos(a) > 0) continue;
    const dx = Math.sin(a) * 0.171, dz = Math.cos(a) * 0.171 * 0.73;
    b.spike('hips', 0.01, 0.03, [dx, 0.07, dz], [dx, 0, dz / 0.73], PAL.steel);
  }
  // ποδιά δέρματος στην πλάτη (σπάει τη σιλουέτα)
  b.add('hips', drape({ phi0: Math.PI - 0.7, phi1: Math.PI + 0.7, cols: 6, rows: 2, yTop: 0.04, yBot: -0.3, sx: 1, sz: 0.78,
    rFn: (phi, t) => 0.165 + t * 0.06, hem: (i) => (i % 2 ? 0.05 : 0) }), 0x30323a, { mat: MAT.leather, twoSided: true });
  // σταυρωτό λουρί με ασημένια καρφιά, μπρος και πίσω
  for (const s of [1, -1]) {
    b.box('chest', 0.045, 0.4, 0.012, 0x0f1012, [0, 0.1, s * 0.128], { rot: [0, 0, 0.62 * s], mat: MAT.leather });
    for (let i = -2; i <= 2; i++) b.add('chest', ellipsoid(0.009, 0.009, 0.006, 4, 2), 0xd8dee6, { pos: [i * -0.034 * s, 0.1 + i * 0.048, s * 0.135], mat: MAT.silver });
  }
  // κούμπωμα σακακιού: ασημένιοι κρίκοι
  for (let i = 0; i < 4; i++) b.add('chest', ellipsoid(0.008, 0.008, 0.005, 4, 2), 0xc8ced6, { pos: [0.045, 0.0 + i * 0.06, 0.128], mat: MAT.silver });
  furMantle(b);
  cape(b, { color: 0x363c47, color2: 0x4e5560 });
  // περιλαίμιο με καρφιά
  b.add('neck', lathe([[0.058, 0.0], [0.061, 0.012], [0.061, 0.032], [0.058, 0.042]], 8), 0x15161a, { mat: MAT.leather });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    b.spike('neck', 0.008, 0.026, [Math.sin(a) * 0.06, 0.021, Math.cos(a) * 0.06], [Math.sin(a), 0, Math.cos(a)], PAL.steel);
  }
  corpseFace(b);
  longHair(b, 0x0d0e12);
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    b.add(`upperArm${S}`, ellipsoid(0.074, 0.07, 0.074, 8, 6), jacket, { pos: [0, -0.01, 0], mat: MAT.leather });
    b.spike(`upperArm${S}`, 0.014, 0.05, [s * 0.06, 0.02, 0.0], [s, 0.6, 0], PAL.steel);
    b.spike(`upperArm${S}`, 0.014, 0.05, [s * 0.05, 0.03, 0.035], [s, 0.6, 0.6], PAL.steel);
    b.add(`upperArm${S}`, capsule(0.27, 0.064, 0.05, 8), jacket, { pos: [0, -0.03, 0], mat: MAT.leather });
    spikedBracer(b, `lowerArm${S}`);
    gloveFist(b, `hand${S}`);
  }
  legs(b, { pants });
  return b;
}

/** Κουκούλα: θόλος με άνοιγμα, σκοτεινό πρόσωπο (ή μάσκα), μυτερή άκρη πίσω. */
function hood(b, { hoodCol, faceCol, mask, eyes }) {
  const shell = new THREE.SphereGeometry(1, 12, 8);
  displace(shell, (x, y, z) => {
    // μυτερή προς τα πίσω-πάνω, φαρδαίνει κάτω πάνω στους ώμους
    const up = Math.max(0, y);
    const low = Math.max(0, -y);
    const X = x * (1 - up * up * 0.25) * (1 + low * 0.35);
    const Z = z * (1 + low * 0.2) - up * up * 0.45;
    return [X * 0.128, y * 0.15 + 0.11 + up ** 3 * 0.035, Z * 0.138 - 0.012];
  });
  b.add('head', shell, hoodCol, { mat: MAT.cloth, smooth: false });
  // άνοιγμα: σκοτεινό πρόσωπο, λίγο μπροστά από το κέλυφος
  b.add('head', ellipsoid(0.085, 0.1, 0.03, 10, 6), faceCol, { pos: [0, 0.095, 0.112], mat: MAT.void });
  // γείσο πάνω από το άνοιγμα
  const brim = new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.5);
  brim.scale(0.1, 0.05, 0.06);
  b.add('head', brim, hoodCol, { pos: [0, 0.165, 0.09], rot: [0.5, 0, 0], mat: MAT.cloth, smooth: false });
  b.add('head', coneTo(0.06, 0.22, [0, 0.17, -0.12], [0, 0.25, -1], 5), hoodCol, { mat: MAT.cloth, smooth: false });
  if (mask) {
    b.add('head', ellipsoid(0.07, 0.09, 0.03, 10, 6), 0x9aa6b6, { pos: [0, 0.092, 0.128], mat: MAT.metal });
    b.box('head', 0.1, 0.013, 0.02, 0x050608, [0, 0.11, 0.152], { mat: MAT.void });
    b.box('head', 0.012, 0.07, 0.02, 0x6a7686, [0, 0.07, 0.152], { mat: MAT.metal });
  }
  if (eyes) for (const s of [-1, 1]) b.box('head', 0.022, 0.01, 0.01, eyes, [s * 0.03, 0.11, 0.143], { bucket: 'glow', mat: MAT.void });
}

function robedBody({ robe, robeShade, hoodCol, faceCol, wide = 1, mask = false, eyes = null, glove = 0x2e3034 }) {
  const b = new Body();
  const W = wide;
  torso(b, { jacket: robe, pants: robeShade, belt: robeShade, wide: W });
  // ράσο: φούστα με πτυχώσεις ως τη γάμπα
  const skirt = drape({ phi0: 0, phi1: Math.PI * 2, cols: 16, rows: 3, yTop: 0.1, yBot: -0.74, sx: W, sz: 0.82,
    rFn: (phi, t) => (0.165 + t * 0.13) * (1 + 0.06 * t * Math.sin(phi * 8)), hem: (i) => (i % 2 ? 0.03 : 0) });
  b.add('hips', skirt, (x, y) => (y < -0.62 ? robeShade : robe), { mat: MAT.cloth, twoSided: true });
  // ζώνη-σχοινί
  b.add('hips', lathe([[0.17, 0.05], [0.178, 0.065], [0.17, 0.08]], 12, { sx: W, sz: 0.8 }), robeShade, { mat: MAT.cloth2 });
  // κάπα στους ώμους με πτυχώσεις
  const capelet = drape({ phi0: 0, phi1: Math.PI * 2, cols: 16, rows: 2, yTop: 0.33, yBot: 0.1, sx: 1.06 * W, sz: 0.8,
    rFn: (phi, t) => (0.08 + t * 0.2) * (1 + 0.08 * t * Math.sin(phi * 8)), hem: (i) => (i % 2 ? 0.035 : 0) });
  b.add('chest', capelet, robeShade, { mat: MAT.cloth, twoSided: true });
  cape(b, { color: robeShade, color2: new THREE.Color(robeShade).multiplyScalar(0.8).getHex(), yTop: 0.2, yBot: -0.5, rTop: 0.2, rBot: 0.25, sx: 1.08 * W, seed: 13 });
  hood(b, { hoodCol, faceCol, mask, eyes });
  b.add('neck', lathe([[0.06, -0.03], [0.055, 0.05], [0.06, 0.11]], 8), hoodCol, { mat: MAT.cloth });
  // σύμβολο του Τάγματος στο στήθος (επινοημένο: εξάγωνο με κλειστό μάτι)
  const k = new Kit();
  orderSigil(k, 0.07, [0, 0.17, 0.205 * 0.62 + 0.012], 0, PAL.orderGlow, 'glow');
  b.kit('chest', k);
  for (const S of ['L', 'R']) {
    b.add(`upperArm${S}`, ellipsoid(0.075 * W, 0.07, 0.075, 8, 6), robe, { pos: [0, -0.01, 0], mat: MAT.cloth });
    b.add(`upperArm${S}`, capsule(0.28, 0.062 * W, 0.058 * W, 8), robe, { pos: [0, -0.02, 0], mat: MAT.cloth });
    // φαρδύ μανίκι
    b.add(`lowerArm${S}`, lathe([[0.085 * W, -0.25], [0.075 * W, -0.15], [0.058 * W, -0.02], [0.05, 0.03]], 8), robe, { mat: MAT.cloth, twoSided: true });
    b.add(`lowerArm${S}`, capsule(0.24, 0.045, 0.038, 6), glove, { mat: MAT.leatherDull });
    gloveFist(b, `hand${S}`, glove, false);
  }
  legs(b, { pants: robeShade, boot: 0x1a1b1e, wide: Math.min(1.1, W) });
  return b;
}

function wardenBody() {
  const b = robedBody({ robe: 0x2f343d, robeShade: 0x1d2128, hoodCol: 0x262a31, faceCol: 0x040506, wide: 1.15, mask: true });
  // μεταλλικοί ώμοι με καρφιά και ζώνη
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    const p = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    p.scale(0.1, 0.08, 0.1);
    b.add(`upperArm${S}`, p, 0x7a8696, { pos: [s * 0.01, -0.01, 0], mat: MAT.metal, smooth: false });
    b.spike(`upperArm${S}`, 0.016, 0.06, [s * 0.04, 0.06, 0], [s * 0.5, 1, 0], 0xb8c2ce);
  }
  b.add('hips', lathe([[0.185, 0.04], [0.19, 0.06], [0.19, 0.09], [0.185, 0.1]], 12, { sx: 1.15, sz: 0.82 }), 0x4a5260, { mat: MAT.metal });
  return b;
}

function acolyteBody() {
  return robedBody({ robe: 0xb9bec6, robeShade: 0x8d939c, hoodCol: 0xa8aeb7, faceCol: 0x040506, eyes: 0xb0a0ff });
}

function rivalBody() {
  const b = new Body();
  const jacket = 0x2a2c33, pants = 0x1d1e23;
  torso(b, { jacket, pants });
  b.box('hips', 0.075, 0.058, 0.014, 0x8a6aa0, [0, 0.07, 0.124], { mat: MAT.metal });
  // ποδιές του Τάγματος μπρος-πίσω
  for (const [a, c] of [[Math.PI, 0x4a515c], [0, 0x3c424c]]) {
    b.add('hips', drape({ phi0: a - 0.6, phi1: a + 0.6, cols: 6, rows: 2, yTop: 0.04, yBot: -0.42, sx: 1, sz: 0.8,
      rFn: (phi, t) => 0.168 + t * 0.07, hem: (i) => (i % 2 ? 0.06 : 0) }), c, { mat: MAT.cloth2, twoSided: true });
  }
  // μανδύας του Τάγματος ως τα γόνατα, με το σύμβολο στην πλάτη
  cape(b, { color: 0x5a626e, color2: 0x7a828e, yTop: 0.28, yBot: -0.72, arc: 1.15, rTop: 0.2, rBot: 0.3, sz: 0.85, seed: 21 });
  const k = new Kit();
  orderSigil(k, 0.12, [0, -0.02, -0.215], Math.PI, PAL.orderGlow, 'glow');
  b.kit('chest', k);
  furMantle(b, { dark: 0x50555e, light: 0x9aa0a8, seed: 8, scale: 1.04 });
  // ώμοι: ατσάλινοι θόλοι με αγκάθια
  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    const p = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    p.scale(0.095, 0.075, 0.1);
    b.add(`upperArm${S}`, p, 0x5c6470, { pos: [s * 0.01, -0.005, 0], mat: MAT.metal, smooth: false });
    for (const z of [-0.04, 0.0, 0.04]) b.spike(`upperArm${S}`, 0.014, 0.07, [s * 0.04, 0.05, z], [s * 0.6, 1, z * 4], 0xb8c2ce);
    b.add(`upperArm${S}`, capsule(0.27, 0.058, 0.048, 8), jacket, { pos: [0, -0.03, 0], mat: MAT.leather });
    spikedBracer(b, `lowerArm${S}`, 0xc8b0e0);
    gloveFist(b, `hand${S}`, 0x1c1c22);
  }
  b.add('neck', lathe([[0.058, 0.0], [0.061, 0.012], [0.061, 0.032], [0.058, 0.042]], 8), 0x15161a, { mat: MAT.leather });
  corpseFace(b, { cracks: true, eyes: 0xd060ff });
  longHair(b, 0xb8bec8, 17);
  legs(b, { pants });
  return b;
}

// ---------------------------------------------------------------- SkinnedMesh
const KEEP = ['position', 'normal', 'color', 'aMat'];
function skinBody(body, { bones, list }) {
  const root = new THREE.Group();
  root.add(bones.hips);
  root.updateMatrixWorld(true);
  const byBucket = {};
  for (const p of body.parts) {
    const bi = BONE_NAMES.indexOf(p.bone);
    let g = p.g.clone();
    g.applyMatrix4(bones[p.bone].matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (!g.attributes.aMat) g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    (byBucket[p.bucket] ||= []).push(g);
  }
  const skeleton = new THREE.Skeleton(list);
  for (const k of Object.keys(byBucket)) {
    const geo = mergeGeometries(byBucket[k], false);
    if (k === 'glow') { geo.deleteAttribute('aMat'); geo.deleteAttribute('normal'); }
    geo.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(geo, k === 'glow' ? glowMaterial() : charMaterial());
    mesh.name = `body_${k}`;
    mesh.castShadow = k !== 'glow';
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.bind(skeleton);
  }
  return root;
}

// ---------------------------------------------------------------- κινήσεις
const BASE = {
  upperArmL: [0.05, 0, 0.12], upperArmR: [0.05, 0, -0.12],
  lowerArmL: [-0.15, 0, 0], lowerArmR: [-0.15, 0, 0], handR: [0.3, 0, 0],
};
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Καθρέφτισμα στάσης αριστερά↔δεξιά. */
function mirror(p) {
  const o = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'y' || k === 'z' || k === 'x') { o[k] = k === 'x' ? -v : v; continue; }
    const nk = k.endsWith('L') ? `${k.slice(0, -1)}R` : k.endsWith('R') ? `${k.slice(0, -1)}L` : k;
    o[nk] = [v[0], -v[1], -v[2]];
  }
  return o;
}

/**
 * Φτιάχνει AnimationClip. frames: [[t (0..1), pose]], pose = { bone: [x,y,z], y: Δύψος λεκάνης, z: Δz λεκάνης }.
 * Κάθε στάση ξεκινά από τη BASE. Όλα τα οστά έχουν track σε κάθε clip.
 */
function makeClip(name, dur, frames) {
  const times = frames.map((f) => f[0] * dur);
  const tracks = [];
  for (const bone of BONE_NAMES) {
    const vals = [];
    let prev = null;
    for (const [, pose] of frames) {
      const r = pose[bone] || BASE[bone] || [0, 0, 0];
      _e.set(r[0], r[1], r[2]);
      _q.setFromEuler(_e);
      if (prev && prev.dot(_q) < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      prev = _q.clone();
      vals.push(_q.x, _q.y, _q.z, _q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, vals));
  }
  const pv = [];
  for (const [, pose] of frames) pv.push(pose.x || 0, HIPS_Y + (pose.y || 0), pose.z || 0);
  tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, pv));
  return new THREE.AnimationClip(name, dur, tracks);
}

const P = (o) => ({ ...BASE, ...o });

function gait({ leg, knee, arm, elbow, lean, bounce, kick = 0.3 }) {
  // t=0: αριστερό πόδι μπροστά (επαφή), t=.25 πέρασμα, t=.5 δεξί μπροστά
  const contact = P({
    upperLegL: [-leg, 0, 0], lowerLegL: [kick * 0.4, 0, 0], footL: [leg * 0.4, 0, 0],
    upperLegR: [leg * 0.8, 0, 0], lowerLegR: [knee * 0.6, 0, 0], footR: [0.2, 0, 0],
    upperArmL: [arm, 0, 0.12], upperArmR: [-arm, 0, -0.12], lowerArmL: [-elbow, 0, 0], lowerArmR: [-elbow * 1.2, 0, 0],
    spine: [lean, 0.06, 0], chest: [lean * 0.4, -0.1, 0], y: 0,
  });
  const pass = P({
    upperLegL: [0.15, 0, 0], lowerLegL: [0.1, 0, 0], footL: [-0.1, 0, 0],
    upperLegR: [-leg * 0.4, 0, 0], lowerLegR: [knee, 0, 0], footR: [0.1, 0, 0],
    upperArmL: [0, 0, 0.12], upperArmR: [0, 0, -0.12], lowerArmL: [-elbow, 0, 0], lowerArmR: [-elbow, 0, 0],
    spine: [lean, 0, 0], chest: [lean * 0.4, 0, 0], y: bounce,
  });
  return [[0, contact], [0.25, pass], [0.5, mirror(contact)], [0.75, mirror(pass)], [1, contact]];
}

const GUARD = P({
  upperArmL: [-0.55, 0, 0.3], lowerArmL: [-1.9, 0, 0], upperArmR: [-0.55, 0, -0.3], lowerArmR: [-1.9, 0, 0],
  spine: [0.1, 0, 0], upperLegL: [-0.25, 0, 0], lowerLegL: [0.3, 0, 0], upperLegR: [0.15, 0, 0], lowerLegR: [0.25, 0, 0], y: -0.04,
});
const STANCE = { upperLegL: [-0.25, 0, 0], lowerLegL: [0.3, 0, 0], footL: [-0.05, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.25, 0, 0], footR: [-0.4, 0, 0], y: -0.05 };

function heroClips() {
  const c = {};
  // «μεταφορά»: δεξί χέρι λυγισμένο μπροστά, ώστε ο πυρσός να στέκει όρθιος (φλόγα
  // στο ύψος του ώμου) και το σπαθί να κρατιέται σε χαμηλή ετοιμότητα.
  const CARRY = { upperArmR: [-0.15, 0, -0.15], lowerArmR: [-0.7, 0, 0], handR: [0.3, 0, 0] };
  const carry = (frames, swing = 0) => frames.map(([t, p], i) => [t, { ...p, ...CARRY,
    upperArmR: [CARRY.upperArmR[0] + swing * Math.sin((t * 2 + 0.5) * Math.PI), 0, -0.15],
    lowerArmR: [CARRY.lowerArmR[0] - Math.abs(swing) * 0.6 * (i % 2), 0, 0] }]);
  c.Idle = makeClip('Idle', 2.6, carry([
    [0, P({ chest: [0.02, 0, 0], head: [0.03, 0, 0], hair: [0.02, 0, 0] })],
    [0.5, P({ chest: [-0.03, 0, 0], head: [-0.02, 0.05, 0], hair: [0.1, 0, 0.03], upperArmL: [0.05, 0, 0.16], y: -0.012 })],
    [1, P({ chest: [0.02, 0, 0], head: [0.03, 0, 0], hair: [0.02, 0, 0] })],
  ]));
  c.Walk = makeClip('Walk', 1.0, carry(gait({ leg: 0.45, knee: 0.8, arm: 0.35, elbow: 0.2, lean: 0.04, bounce: 0.03 }), 0.08));
  c.Run = makeClip('Run', 0.7, carry(gait({ leg: 0.85, knee: 1.6, arm: 0.85, elbow: 1.3, lean: 0.22, bounce: 0.06, kick: 0.6 }).map(([t, p]) => [t, { ...p, hair: [0.35, 0, 0] }]), 0.18));
  c.Sprint = makeClip('Sprint', 0.52, carry(gait({ leg: 1.05, knee: 1.9, arm: 1.1, elbow: 1.5, lean: 0.38, bounce: 0.08, kick: 0.8 }).map(([t, p]) => [t, { ...p, hair: [0.6, 0, 0] }]), 0.25));
  const crouch = P({ upperLegL: [-0.7, 0, 0], lowerLegL: [1.2, 0, 0], footL: [-0.5, 0, 0], upperLegR: [-0.7, 0, 0], lowerLegR: [1.2, 0, 0], footR: [-0.5, 0, 0], spine: [0.3, 0, 0], upperArmL: [0.5, 0, 0.2], upperArmR: [0.5, 0, -0.2], y: -0.2 });
  const air = P({ upperLegL: [-0.6, 0, 0], lowerLegL: [0.9, 0, 0], upperLegR: [0.1, 0, 0], lowerLegR: [0.6, 0, 0], upperArmL: [-0.4, 0, 0.9], upperArmR: [-0.4, 0, -0.9], lowerArmL: [-0.5, 0, 0], lowerArmR: [-0.5, 0, 0], hair: [0.4, 0, 0] });
  c.Jump = makeClip('Jump', 0.4, [[0, crouch], [0.45, P({ upperArmL: [-2.4, 0, 0.3], upperArmR: [-2.4, 0, -0.3], spine: [-0.1, 0, 0], footL: [0.6, 0, 0], footR: [0.6, 0, 0], y: 0.04 })], [1, air]]);
  c.Fall = makeClip('Fall', 0.8, [[0, air], [0.5, { ...air, upperArmL: [-0.6, 0, 1.1], upperArmR: [-0.2, 0, -0.8], hair: [-0.5, 0, 0] }], [1, air]]);
  c.Land = makeClip('Land', 0.2, [[0, air], [0.35, crouch], [1, P({ y: 0 })]]);
  const tuck = { upperLegL: [-2.0, 0, 0], lowerLegL: [2.2, 0, 0], upperLegR: [-2.0, 0, 0], lowerLegR: [2.2, 0, 0], upperArmL: [-1.0, 0, 0.3], upperArmR: [-1.0, 0, -0.3], lowerArmL: [-1.6, 0, 0], lowerArmR: [-1.6, 0, 0], spine: [0.6, 0, 0], chest: [0.4, 0, 0], head: [0.5, 0, 0] };
  c.Roll = makeClip('Roll', 0.5, [
    [0, P({ ...crouch })],
    [0.25, P({ ...tuck, hips: [Math.PI * 0.5, 0, 0], y: -0.45, z: 0.3 })],
    [0.5, P({ ...tuck, hips: [Math.PI, 0, 0], y: -0.55, z: 0.1 })],
    [0.75, P({ ...tuck, hips: [Math.PI * 1.5, 0, 0], y: -0.45, z: -0.1 })],
    [1, P({ ...crouch, hips: [Math.PI * 2, 0, 0], y: -0.1 })],
  ]);
  // γροθιές: κορύφωση στο 0.3
  const jab = (S, sign) => P({ ...GUARD, ...(S === 'R'
    ? { upperArmR: [-1.55, 0, 0.05], lowerArmR: [-0.1, 0, 0], chest: [0.05, 0.45, 0], spine: [0.1, 0.2, 0] }
    : { upperArmL: [-1.55, 0, -0.05], lowerArmL: [-0.1, 0, 0], chest: [0.05, -0.45, 0], spine: [0.1, -0.2, 0] }) });
  const wind = (S) => P({ ...GUARD, chest: [0, S === 'R' ? -0.25 : 0.25, 0] });
  c.AttackFist1 = makeClip('AttackFist1', 0.5, [[0, GUARD], [0.15, wind('R')], [0.3, jab('R')], [0.55, jab('R')], [1, GUARD]]);
  c.AttackFist2 = makeClip('AttackFist2', 0.5, [[0, GUARD], [0.15, wind('L')], [0.3, { ...jab('L'), upperArmL: [-1.4, 0.0, -0.9], lowerArmL: [-1.0, 0, 0] }], [0.55, jab('L')], [1, GUARD]]);
  c.AttackFist3 = makeClip('AttackFist3', 0.55, [[0, GUARD], [0.15, { ...GUARD, spine: [0.3, -0.2, 0], y: -0.12, upperArmR: [0.4, 0, -0.2], lowerArmR: [-1.8, 0, 0] }],
    [0.3, { ...GUARD, spine: [-0.15, 0.3, 0], upperArmR: [-2.4, 0, -0.1], lowerArmR: [-1.2, 0, 0], y: 0.03 }], [0.6, GUARD], [1, GUARD]]);
  c.HeavyFist = makeClip('HeavyFist', 0.9, [[0, GUARD],
    [0.35, { ...GUARD, chest: [-0.1, -0.7, 0], spine: [0, -0.3, 0], upperArmR: [0.6, 0, -0.5], lowerArmR: [-2.0, 0, 0], y: -0.1 }],
    [0.5, { ...GUARD, chest: [0.15, 0.7, 0], spine: [0.25, 0.3, 0], upperArmR: [-1.6, 0, 0.1], lowerArmR: [0, 0, 0], upperLegL: [-0.6, 0, 0], lowerLegL: [0.6, 0, 0], y: -0.1, z: 0.15 }],
    [0.7, { ...GUARD, chest: [0.15, 0.6, 0], upperArmR: [-1.5, 0, 0.1], lowerArmR: [-0.1, 0, 0], y: -0.08, z: 0.15 }], [1, GUARD]]);
  // σπαθί (δεξί χέρι)
  const swordReady = P({ ...STANCE, upperArmR: [-0.6, 0, -0.35], lowerArmR: [-0.8, 0, 0], handR: [0.6, 0, 0], upperArmL: [-0.3, 0, 0.3], lowerArmL: [-1.2, 0, 0] });
  c.AttackSword1 = makeClip('AttackSword1', 0.6, [[0, swordReady],
    [0.15, { ...swordReady, chest: [0, -0.6, 0], spine: [0, -0.25, 0], upperArmR: [-1.3, 0, -1.2], lowerArmR: [-0.5, 0, 0], handR: [1.2, 0, 0] }],
    [0.3, { ...swordReady, chest: [0.1, 0.6, 0], spine: [0.1, 0.3, 0], upperArmR: [-1.4, 0, 0.6], lowerArmR: [-0.2, 0, 0], handR: [1.4, 0, 0] }],
    [0.5, { ...swordReady, chest: [0.1, 0.7, 0], upperArmR: [-1.0, 0, 0.9], lowerArmR: [-0.4, 0, 0], handR: [1.2, 0, 0] }], [1, swordReady]]);
  c.AttackSword2 = makeClip('AttackSword2', 0.6, [[0, swordReady],
    [0.15, { ...swordReady, chest: [0, 0.6, 0], spine: [0, 0.25, 0], upperArmR: [-1.2, 0, 0.7], lowerArmR: [-1.3, 0, 0], handR: [1.3, 0, 0] }],
    [0.3, { ...swordReady, chest: [0.1, -0.55, 0], spine: [0.1, -0.3, 0], upperArmR: [-1.5, 0, -1.1], lowerArmR: [-0.1, 0, 0], handR: [1.4, 0, 0] }],
    [0.5, { ...swordReady, chest: [0.1, -0.6, 0], upperArmR: [-1.0, 0, -1.3], lowerArmR: [-0.3, 0, 0], handR: [1.1, 0, 0] }], [1, swordReady]]);
  c.HeavySword = makeClip('HeavySword', 1.0, [[0, swordReady],
    [0.35, { ...swordReady, spine: [-0.15, 0, 0], chest: [-0.2, 0, 0], upperArmR: [-2.9, 0, 0.15], lowerArmR: [-0.6, 0, 0], handR: [1.0, 0, 0], upperArmL: [-2.9, 0, -0.25], lowerArmL: [-0.6, 0, 0], hair: [-0.2, 0, 0] }],
    [0.5, { ...swordReady, spine: [0.35, 0, 0], chest: [0.3, 0, 0], upperArmR: [-1.1, 0, 0.2], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-1.1, 0, -0.3], lowerArmL: [-0.2, 0, 0], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.16, z: 0.15, hair: [0.5, 0, 0] }],
    [0.7, { ...swordReady, spine: [0.35, 0, 0], chest: [0.3, 0, 0], upperArmR: [-0.9, 0, 0.2], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-0.9, 0, -0.3], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.16, z: 0.15 }],
    [1, swordReady]]);
  // πυρσός
  const torchReady = P({ ...STANCE, upperArmR: [-0.7, 0, -0.25], lowerArmR: [-1.1, 0, 0], handR: [0.35, 0, 0], upperArmL: [-0.2, 0, 0.3], lowerArmL: [-0.9, 0, 0] });
  c.AttackTorch = makeClip('AttackTorch', 0.6, [[0, torchReady],
    [0.15, { ...torchReady, chest: [-0.1, -0.4, 0], upperArmR: [-2.6, 0, -0.3], lowerArmR: [-0.9, 0, 0], handR: [1.05, 0, 0] }],
    [0.3, { ...torchReady, chest: [0.2, 0.35, 0], spine: [0.15, 0.2, 0], upperArmR: [-1.0, 0, 0.3], lowerArmR: [-0.2, 0, 0], handR: [1.75, 0, 0] }],
    [0.5, { ...torchReady, chest: [0.2, 0.4, 0], upperArmR: [-0.8, 0, 0.4], lowerArmR: [-0.3, 0, 0], handR: [1.55, 0, 0] }], [1, torchReady]]);
  c.HeavyTorch = makeClip('HeavyTorch', 1.0, [[0, torchReady],
    [0.35, { ...torchReady, chest: [-0.2, -0.9, 0], spine: [0, -0.4, 0], upperArmR: [-1.4, 0, -1.4], lowerArmR: [-0.3, 0, 0], handR: [1.45, 0, 0], y: -0.08, hair: [0.2, 0, 0.3] }],
    [0.5, { ...torchReady, chest: [0.2, 0.9, 0], spine: [0.2, 0.45, 0], upperArmR: [-1.5, 0, 0.9], lowerArmR: [0, 0, 0], handR: [1.85, 0, 0], upperLegL: [-0.6, 0, 0], lowerLegL: [0.7, 0, 0], y: -0.14, z: 0.15, hair: [0.3, 0, -0.4] }],
    [0.7, { ...torchReady, chest: [0.2, 1.0, 0], spine: [0.2, 0.45, 0], upperArmR: [-1.2, 0, 1.1], lowerArmR: [-0.2, 0, 0], handR: [1.65, 0, 0], y: -0.12, z: 0.15 }], [1, torchReady]]);
  const burn = P({ ...STANCE, upperArmR: [-1.35, 0, -0.05], lowerArmR: [-0.3, 0, 0], handR: [1.1, 0, 0], upperArmL: [-1.7, 0, 0.5], lowerArmL: [-1.9, 0, 0], head: [0.1, -0.15, 0], spine: [0.15, 0, 0] });
  c.BurnHold = makeClip('BurnHold', 1.2, [[0, burn], [0.5, { ...burn, upperArmR: [-1.25, 0.08, -0.12], handR: [1.2, 0, 0], head: [0.05, -0.25, 0], hair: [0.1, 0, 0.1] }], [1, burn]]);
  c.Pickup = makeClip('Pickup', 0.6, [[0, P({})],
    [0.45, P({ spine: [0.6, 0, 0], chest: [0.35, 0, 0], upperLegL: [-1.1, 0, 0], lowerLegL: [1.7, 0, 0], footL: [-0.6, 0, 0], upperLegR: [-0.4, 0, 0], lowerLegR: [1.6, 0, 0], footR: [-0.5, 0, 0], upperArmR: [-1.2, 0, -0.1], lowerArmR: [-0.2, 0, 0], y: -0.38, hair: [0.4, 0, 0] })],
    [0.6, P({ spine: [0.55, 0, 0], chest: [0.3, 0, 0], upperLegL: [-1.0, 0, 0], lowerLegL: [1.6, 0, 0], upperLegR: [-0.4, 0, 0], lowerLegR: [1.5, 0, 0], upperArmR: [-1.0, 0, -0.1], lowerArmR: [-1.0, 0, 0], y: -0.35 })],
    [1, P({})]]);
  c.Hit = makeClip('Hit', 0.25, [[0, P({})], [0.3, P({ spine: [-0.3, 0.15, 0], chest: [-0.2, 0, 0], head: [-0.4, 0.2, 0], upperArmL: [-0.6, 0, 0.7], upperArmR: [-0.4, 0, -0.8], hair: [-0.4, 0, 0], y: -0.05, z: -0.08 })], [1, P({})]]);
  const deadPose = P({ hips: [-Math.PI / 2, 0, 0.1], spine: [0.1, 0, 0], head: [-0.2, 0.6, 0], upperArmL: [-0.3, 0, 1.4], upperArmR: [-0.2, 0, -1.2], lowerArmL: [-0.4, 0, 0], upperLegL: [-0.1, 0, 0.15], upperLegR: [0.0, 0, -0.1], lowerLegR: [0.3, 0, 0], hair: [0.6, 0, 0.3], y: -0.82, z: -0.3 });
  c.Death = makeClip('Death', 1.2, [[0, P({})],
    [0.25, P({ spine: [0.3, 0, 0], head: [0.4, 0, 0], upperLegL: [-0.8, 0, 0], lowerLegL: [1.6, 0, 0], upperLegR: [-0.5, 0, 0], lowerLegR: [1.8, 0, 0], upperArmL: [0.2, 0, 0.3], upperArmR: [0.2, 0, -0.3], y: -0.35 })],
    [0.55, P({ hips: [-0.9, 0, 0], spine: [0.2, 0, 0], head: [0.3, 0, 0], upperLegL: [-0.9, 0, 0], lowerLegL: [1.4, 0, 0], upperLegR: [-0.6, 0, 0], lowerLegR: [1.4, 0, 0], upperArmL: [-0.5, 0, 0.9], upperArmR: [-0.5, 0, -0.9], y: -0.5, z: -0.15 })],
    [0.8, { ...deadPose, head: [-0.5, 0.6, 0], y: -0.78 }], [1, deadPose]]);
  const seat = P({ upperLegL: [-1.5, 0, 0.05], lowerLegL: [1.45, 0, 0], upperLegR: [-1.5, 0, -0.05], lowerLegR: [1.45, 0, 0], upperArmL: [-1.0, 0, 0.15], lowerArmL: [-0.9, 0, 0], upperArmR: [-1.0, 0, -0.15], lowerArmR: [-0.9, 0, 0], spine: [-0.08, 0, 0], y: -HIPS_Y + 0.12 });
  c.Drive = makeClip('Drive', 2.0, [[0, seat], [0.5, { ...seat, head: [0.05, 0.1, 0], hair: [0.1, 0, 0] }], [1, seat]]);
  return c;
}

function guardClips() {
  const c = {};
  const ready = P({ upperArmR: [-0.5, 0, -0.2], lowerArmR: [-0.7, 0, 0], handR: [-0.3, 0, 0], upperArmL: [0.05, 0, 0.18] });
  c.Idle = makeClip('Idle', 3.0, [[0, ready], [0.5, { ...ready, chest: [-0.03, 0, 0], head: [0, 0.25, 0], y: -0.01 }], [1, ready]]);
  c.Walk = makeClip('Walk', 1.2, gait({ leg: 0.38, knee: 0.7, arm: 0.25, elbow: 0.2, lean: 0.04, bounce: 0.025 }).map(([t, p]) => [t, { ...p, upperArmR: [-0.5, 0, -0.2], lowerArmR: [-0.7, 0, 0], handR: [-0.3, 0, 0] }]));
  c.Run = makeClip('Run', 0.75, gait({ leg: 0.8, knee: 1.5, arm: 0.7, elbow: 1.2, lean: 0.25, bounce: 0.06, kick: 0.5 }).map(([t, p]) => [t, { ...p, upperArmR: [-0.9, 0, -0.25], lowerArmR: [-1.0, 0, 0], handR: [-0.3, 0, 0] }]));
  const alert = P({ ...STANCE, upperArmR: [-1.2, 0, -0.3], lowerArmR: [-0.9, 0, 0], handR: [-0.2, 0, 0], upperArmL: [-0.9, 0, 0.6], lowerArmL: [-0.6, 0, 0], head: [-0.15, 0, 0], spine: [0.1, 0, 0] });
  c.Alert = makeClip('Alert', 0.8, [[0, ready], [0.3, { ...alert, head: [-0.2, 0.3, 0] }], [0.6, { ...alert, head: [-0.2, -0.2, 0] }], [1, alert]]);
  c.Attack = makeClip('Attack', 1.0, [[0, alert],
    [0.3, { ...alert, chest: [-0.2, -0.4, 0], upperArmR: [-2.8, 0, -0.2], lowerArmR: [-0.8, 0, 0], handR: [0.4, 0, 0] }],
    [0.45, { ...alert, chest: [0.3, 0.4, 0], spine: [0.25, 0.2, 0], upperArmR: [-0.9, 0, 0.3], lowerArmR: [-0.1, 0, 0], handR: [1.2, 0, 0], y: -0.08, z: 0.12 }],
    [0.65, { ...alert, chest: [0.3, 0.4, 0], spine: [0.25, 0.2, 0], upperArmR: [-0.7, 0, 0.3], lowerArmR: [-0.2, 0, 0], handR: [1.1, 0, 0], y: -0.08, z: 0.12 }], [1, alert]]);
  c.Hit = makeClip('Hit', 0.3, [[0, alert], [0.3, { ...alert, spine: [-0.35, -0.2, 0], chest: [-0.2, 0, 0], head: [-0.4, -0.2, 0], upperArmL: [-0.6, 0, 0.9], y: -0.05, z: -0.1 }], [1, alert]]);
  const face = P({ hips: [Math.PI / 2, 0, 0], spine: [0.05, 0, 0], head: [-0.6, 0.7, 0], upperArmL: [-2.6, 0, 0.5], upperArmR: [-1.0, 0, -1.1], upperLegL: [0.1, 0, 0.1], upperLegR: [0.05, 0, -0.1], lowerLegL: [0.4, 0, 0], y: -0.83, z: 0.4 });
  c.Death = makeClip('Death', 1.3, [[0, alert],
    [0.2, P({ spine: [-0.3, 0, 0], head: [-0.5, 0, 0], upperArmL: [-0.4, 0, 0.8], upperArmR: [-0.4, 0, -0.8], y: -0.04 })],
    [0.5, P({ spine: [0.4, 0, 0], head: [0.3, 0, 0], upperLegL: [-1.2, 0, 0], lowerLegL: [1.9, 0, 0], upperLegR: [-0.2, 0, 0], lowerLegR: [2.0, 0, 0], footR: [0.4, 0, 0], y: -0.42 })],
    [0.8, { ...face, hips: [1.0, 0, 0], y: -0.6, z: 0.2, upperLegL: [-0.8, 0, 0], lowerLegL: [1.2, 0, 0] }], [1, face]]);
  return c;
}

function rivalClips() {
  const c = {};
  const ready = P({ ...STANCE, upperArmR: [-0.75, 0, -0.2], lowerArmR: [-0.6, 0, 0], handR: [0.9, 0, 0], upperArmL: [-0.75, 0, -0.35], lowerArmL: [-0.7, 0, 0], spine: [0.12, 0, 0], head: [-0.05, 0, 0] });
  c.Idle = makeClip('Idle', 2.4, [[0, ready], [0.5, { ...ready, chest: [-0.05, 0, 0], head: [-0.1, 0.1, 0], hair: [0.15, 0, 0.05], y: -0.06 }], [1, ready]]);
  const hold = { upperArmR: [-0.75, 0, -0.2], lowerArmR: [-0.6, 0, 0], handR: [0.9, 0, 0], upperArmL: [-0.75, 0, -0.35], lowerArmL: [-0.7, 0, 0] };
  c.Walk = makeClip('Walk', 1.1, gait({ leg: 0.42, knee: 0.75, arm: 0, elbow: 0, lean: 0.08, bounce: 0.03 }).map(([t, p]) => [t, { ...p, ...hold }]));
  c.Run = makeClip('Run', 0.7, gait({ leg: 0.85, knee: 1.6, arm: 0, elbow: 0, lean: 0.3, bounce: 0.06, kick: 0.6 }).map(([t, p]) => [t, { ...p, ...hold, hair: [0.4, 0, 0] }]));
  const high = { ...ready, chest: [-0.2, -0.5, 0], spine: [-0.05, -0.3, 0], upperArmR: [-2.7, 0, -0.6], lowerArmR: [-0.5, 0, 0], handR: [0.8, 0, 0], upperArmL: [-2.7, 0, -0.1], lowerArmL: [-0.6, 0, 0], hair: [-0.2, 0, 0] };
  const low = { ...ready, chest: [0.3, 0.6, 0], spine: [0.3, 0.3, 0], upperArmR: [-0.6, 0, 0.6], lowerArmR: [-0.1, 0, 0], handR: [1.5, 0, 0], upperArmL: [-0.6, 0, 0.2], lowerArmL: [-0.2, 0, 0], upperLegL: [-0.7, 0, 0], lowerLegL: [0.8, 0, 0], y: -0.18, z: 0.2, hair: [0.5, 0, 0] };
  c.Slash1 = makeClip('Slash1', 1.0, [[0, ready], [0.4, high], [0.5, low], [0.7, { ...low, upperArmR: [-0.4, 0, 0.7] }], [1, ready]]);
  const lowL = { ...ready, chest: [0.25, 0.7, 0], spine: [0.2, 0.3, 0], upperArmR: [-0.5, 0, 0.9], lowerArmR: [-0.2, 0, 0], handR: [1.4, 0, 0], upperArmL: [-0.5, 0, 0.5], y: -0.15 };
  const highR = { ...ready, chest: [-0.15, -0.7, 0], spine: [-0.05, -0.35, 0], upperArmR: [-2.4, 0, -1.2], lowerArmR: [-0.3, 0, 0], handR: [1.2, 0, 0], upperArmL: [-2.2, 0, -0.7], lowerArmL: [-0.4, 0, 0], y: 0.02, z: 0.15 };
  c.Slash2 = makeClip('Slash2', 1.0, [[0, low], [0.4, lowL], [0.5, highR], [0.7, highR], [1, ready]]);
  const crouch = { ...ready, upperLegL: [-1.1, 0, 0], lowerLegL: [1.8, 0, 0], footL: [-0.7, 0, 0], upperLegR: [-0.8, 0, 0], lowerLegR: [1.9, 0, 0], footR: [-0.9, 0, 0], spine: [0.5, 0, 0], y: -0.4 };
  c.LeapStart = makeClip('LeapStart', 0.8, [[0, ready], [0.6, crouch], [1, { ...high, upperLegL: [-0.9, 0, 0], lowerLegL: [1.5, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.9, 0, 0], y: 0.1, hair: [-0.6, 0, 0] }]]);
  c.LeapLand = makeClip('LeapLand', 0.8, [[0, { ...high, y: 0.05 }], [0.25, { ...low, ...crouch, upperArmR: [-0.4, 0, 0.1], lowerArmR: [0, 0, 0], handR: [1.6, 0, 0], upperArmL: [-0.4, 0, -0.1], spine: [0.7, 0, 0], y: -0.45 }],
    [0.6, { ...crouch, upperArmR: [-0.4, 0, 0.1], handR: [1.6, 0, 0], spine: [0.6, 0, 0], y: -0.42 }], [1, ready]]);
  const scream = P({ ...STANCE, head: [-0.7, 0, 0], neck: [-0.35, 0, 0], chest: [-0.35, 0, 0], spine: [-0.1, 0, 0], upperArmL: [-0.4, 0, 1.3], lowerArmL: [-0.8, 0, 0], upperArmR: [-0.4, 0, -1.3], lowerArmR: [-0.8, 0, 0], handR: [0.9, 0, 0], hair: [-0.6, 0, 0] });
  c.Scream = makeClip('Scream', 1.2, [[0, ready], [0.3, { ...scream, head: [-0.5, 0, 0] }], [0.55, scream], [0.75, { ...scream, head: [-0.75, 0.1, 0], hair: [-0.4, 0, 0.1] }], [0.9, scream], [1, ready]]);
  c.Hit = makeClip('Hit', 0.3, [[0, ready], [0.3, { ...ready, spine: [-0.3, 0.2, 0], head: [-0.4, 0.2, 0], hair: [-0.4, 0, 0], z: -0.1 }], [1, ready]]);
  const hunch = { ...ready, spine: [0.6, 0.1, 0], chest: [0.3, 0, 0], head: [0.4, 0, 0], upperArmR: [0.1, 0, -0.3], lowerArmR: [-0.3, 0, 0], handR: [0.5, 0, 0], upperArmL: [0.2, 0, 0.4], upperLegL: [-0.5, 0, 0], lowerLegL: [0.9, 0, 0], upperLegR: [0.2, 0, 0], lowerLegR: [0.8, 0, 0], y: -0.2, hair: [0.6, 0, 0] };
  c.Stagger = makeClip('Stagger', 1.2, [[0, ready], [0.15, { ...hunch, spine: [-0.3, 0, 0], head: [-0.5, 0, 0], z: -0.2, y: -0.05 }], [0.4, { ...hunch, z: -0.3 }], [0.7, { ...hunch, spine: [0.5, -0.2, 0], z: -0.3 }], [1, ready]]);
  const kneel = { ...ready, upperLegL: [-1.4, 0, 0], lowerLegL: [1.5, 0, 0], footL: [0, 0, 0], upperLegR: [0.1, 0, 0], lowerLegR: [1.6, 0, 0], footR: [0.2, 0, 0], spine: [0.3, 0, 0], head: [0.4, 0, 0], upperArmR: [0.2, 0, -0.2], handR: [1.4, 0, 0], upperArmL: [0.3, 0, 0.3], y: -0.5 };
  const down = P({ hips: [Math.PI / 2, 0.3, 0], head: [-0.4, 0.8, 0], upperArmL: [-2.8, 0, 0.3], upperArmR: [-0.6, 0, -1.3], upperLegL: [0.05, 0, 0.1], lowerLegL: [0.3, 0, 0], upperLegR: [0.1, 0, -0.1], hair: [1.0, 0, 0.3], y: -0.83, z: 0.5 });
  c.Death = makeClip('Death', 2.0, [[0, ready], [0.15, { ...scream, head: [-0.8, 0, 0] }], [0.45, kneel], [0.6, kneel], [0.85, { ...down, hips: [1.0, 0.2, 0], y: -0.55, z: 0.3 }], [1, down]]);
  return c;
}

// ---------------------------------------------------------------- πρότυπα
const KINDS = {
  hero: { height: 1.85, body: heroBody, clips: heroClips },
  acolyte: { height: 1.8, body: acolyteBody, clips: guardClips },
  warden: { height: 1.9, body: wardenBody, clips: guardClips },
  rival: { height: 2.05, body: rivalBody, clips: rivalClips },
};
export const CLIP_NAMES = {
  hero: ['Idle', 'Walk', 'Run', 'Sprint', 'Jump', 'Fall', 'Land', 'Roll', 'AttackFist1', 'AttackFist2', 'AttackFist3', 'HeavyFist', 'AttackSword1', 'AttackSword2', 'HeavySword', 'AttackTorch', 'HeavyTorch', 'BurnHold', 'Pickup', 'Hit', 'Death', 'Drive'],
  acolyte: ['Idle', 'Walk', 'Run', 'Alert', 'Attack', 'Hit', 'Death'],
  warden: ['Idle', 'Walk', 'Run', 'Alert', 'Attack', 'Hit', 'Death'],
  rival: ['Idle', 'Walk', 'Run', 'Slash1', 'Slash2', 'LeapStart', 'LeapLand', 'Scream', 'Hit', 'Stagger', 'Death'],
};

/** Φτιάχνει το πρότυπο (root, clips) ενός τύπου. Το root είναι έτοιμο για SkeletonUtils.clone. */
export function buildCharacterTemplate(kind) {
  const def = KINDS[kind] || KINDS.hero;
  const sk = makeSkeleton();
  const armature = skinBody(def.body(), sk);
  armature.name = 'Armature';
  const s = def.height / 1.85;
  armature.scale.setScalar(s);
  // sockets
  const handR = new THREE.Object3D();
  handR.name = 'socket_handR';
  handR.position.set(0, -0.06, 0.01);
  handR.rotation.x = Math.PI / 2;
  sk.bones.handR.add(handR);
  const back = new THREE.Object3D();
  back.name = 'socket_back';
  back.position.set(0.12, 0.34, -0.17);
  back.rotation.set(Math.PI, 0, 0.5);
  sk.bones.chest.add(back);
  const root = new THREE.Group();
  root.name = `char_${kind}`;
  root.add(armature);
  return { root, clips: def.clips(), height: def.height };
}
