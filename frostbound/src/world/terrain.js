// heightAt(x, z): ντετερμινιστικό ανάγλυφο (value noise, seed 1337). Καθαρή συνάρτηση.
import { LOC, CASTLE, distToPaths, lakeValue } from '../logic/layout.js';

const SEED = 1337;
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(SEED, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1; // -1..1
}
const fade = (t) => t * t * (3 - 2 * t);
function valueNoise(x, z, wl) {
  const fx = x / wl, fz = z / wl;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fade(fx - ix), tz = fade(fz - iz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}
export const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function boxDist(x, z, x0, x1, z0, z1) {
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

export const ICE_Y = -0.3;
export const ISLAND_Y = 0.5;
export const LEDGE_Y = 4;

export function heightAt(x, z) {
  let h = valueNoise(x, z, 60) * 1.6 + valueNoise(x + 500, z - 300, 24) * 0.4;
  // Επίπεδες ζώνες: χωριό, κάστρο/αυλή, μονοπάτια
  let f = smoothstep(35, 50, Math.hypot(x - LOC.village.x, z - LOC.village.z));
  f = Math.min(f, smoothstep(0, 14, boxDist(x, z, CASTLE.x0 - 4, CASTLE.x1 + 4, CASTLE.z0 - 4, CASTLE.z1 + 6)));
  f = Math.min(f, smoothstep(5, 12, distToPaths(x, z)));
  h *= f;
  // Λίμνη (πάγος) και νησίδα
  const e = lakeValue(x, z);
  if (e < 1.35) h = lerp(ICE_Y, h, smoothstep(1, 1.35, e));
  const di = Math.hypot(x - LOC.island.x, z - LOC.island.z);
  if (di < 10) h = lerp(ISLAND_Y, h, smoothstep(8, 10, di));
  // Προεξοχή Τόρνεχ
  const dl = Math.hypot(x - LOC.ledge.x, z - LOC.ledge.z);
  if (dl < 32) h = lerp(LEDGE_Y, h, smoothstep(13, 32, dl));
  // Ακτή του φιόρδ: ρηχά -145…-150, βαθιά πέρα από αυτό
  if (x < -144) h = lerp(h, -2.3, smoothstep(-144, -149, x));
  if (x < -150) h = lerp(-2.3, -6, smoothstep(-150, -156, x));
  return h + 0; // όχι -0
}

/** Κανονικό (για κλίση): κλίση σε μοίρες. */
export function slopeAt(x, z, e = 0.5) {
  const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
  return (Math.atan(Math.hypot(dx, dz) / (2 * e)) * 180) / Math.PI;
}
