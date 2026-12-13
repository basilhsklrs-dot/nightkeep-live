// 2D συγκρούσεις στο επίπεδο XZ: κύκλοι και περιστραμμένα ορθογώνια, με spatial grid.
// Καθαρή λογική.
const CELL = 20;
const CAM_TRUNK_PAD = 0.35; // η κάμερα κρατιέται τόσο έξω από κορμούς
const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;

// Μετασχηματισμοί όπως το rotation.y του three.js
export function toLocal(b, x, z) {
  const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export function toWorld(b, lx, lz) {
  const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}

/** Ώθηση κύκλου έξω από ορθογώνιο. → [dx, dz] ή null */
export function circleBoxPush(b, x, z, r) {
  const [lx, lz] = toLocal(b, x, z);
  const cx = Math.max(-b.hw, Math.min(b.hw, lx)), cz = Math.max(-b.hd, Math.min(b.hd, lz));
  let ox = lx - cx, oz = lz - cz;
  const d = Math.hypot(ox, oz);
  let nx, nz;
  if (d >= r) return null;
  if (d > 1e-6) { nx = lx + (ox / d) * (r - d); nz = lz + (oz / d) * (r - d); } else {
    const px = b.hw - Math.abs(lx), pz = b.hd - Math.abs(lz);
    if (px < pz) { nx = Math.sign(lx || 1) * (b.hw + r); nz = lz; } else { nx = lx; nz = Math.sign(lz || 1) * (b.hd + r); }
  }
  const [wx, wz] = toWorld(b, nx, nz);
  return [wx - x, wz - z];
}

export function circleCirclePush(c, x, z, r) {
  const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), R = r + c.r;
  if (d >= R) return null;
  if (d < 1e-6) return [R, 0];
  return [(dx / d) * (R - d), (dz / d) * (R - d)];
}

/** Τομή τμήματος με ορθογώνιο: → t∈[0,1] ή Infinity */
export function segBox(b, ax, az, bx, bz) {
  const [lax, laz] = toLocal(b, ax, az), [lbx, lbz] = toLocal(b, bx, bz);
  const dx = lbx - lax, dz = lbz - laz;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[lax, dx, b.hw], [laz, dz, b.hd]]) {
    if (Math.abs(d) < 1e-9) { if (p < -h || p > h) return Infinity; continue; }
    let ta = (-h - p) / d, tb = (h - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return Infinity;
  }
  return t0;
}
export function segCircle(c, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, fx = ax - c.x, fz = az - c.z;
  const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), cc = fx * fx + fz * fz - c.r * c.r;
  if (cc <= 0) return 0;
  const disc = b * b - 4 * a * cc;
  if (disc < 0 || a < 1e-12) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : Infinity;
}

export function createCollisionWorld() {
  const grid = new Map();
  const all = [];
  let stamp = 0;
  const cellsOf = (minx, minz, maxx, maxz, fn) => {
    for (let cx = Math.floor(minx / CELL); cx <= Math.floor(maxx / CELL); cx++)
      for (let cz = Math.floor(minz / CELL); cz <= Math.floor(maxz / CELL); cz++) fn(key(cx, cz));
  };
  const insert = (s) => {
    const e = s.type === 'circle' ? Math.max(s.r, s.camR || 0) : Math.hypot(s.hw, s.hd);
    cellsOf(s.x - e, s.z - e, s.x + e, s.z + e, (k) => { let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(s); });
    all.push(s);
    return s;
  };
  const query = (minx, minz, maxx, maxz, fn) => {
    stamp++;
    cellsOf(minx, minz, maxx, maxz, (k) => {
      const l = grid.get(k);
      if (l) for (const s of l) if (s._q !== stamp) { s._q = stamp; if (s.enabled !== false) fn(s); }
    });
  };
  const applies = (s, opt) => (s.vehicleOnly ? opt.vehicle : true) && !(s.footOnly && opt.vehicle);

  return {
    addCircle(c) { return insert({ type: 'circle', sight: false, cam: false, ...c }); },
    addBox(b) { return insert({ type: 'box', sight: true, cam: true, rot: 0, ...b }); },
    shapes: all,
    /** Σπρώχνει το pos {x,z} έξω από εμπόδια. → true αν ακούμπησε κάτι */
    resolve(pos, r, opt = {}) {
      let hit = false;
      for (let it = 0; it < 3; it++) {
        let moved = false;
        query(pos.x - r - 1, pos.z - r - 1, pos.x + r + 1, pos.z + r + 1, (s) => {
          if (!applies(s, opt)) return;
          const p = s.type === 'circle' ? circleCirclePush(s, pos.x, pos.z, r) : circleBoxPush(s, pos.x, pos.z, r);
          if (p) { pos.x += p[0]; pos.z += p[1]; moved = true; hit = true; }
        });
        if (!moved) break;
      }
      return hit;
    },
    /** Πρώτη τομή τμήματος με εμπόδια που έχουν τη σημαία `flag` ('sight' ή 'cam'). → t∈[0,1] (1 = ελεύθερο) */
    // opt.soft: undefined = όλα, false = χωρίς τα «μαλακά» (camSoft, π.χ. πεύκα), true = μόνο αυτά
    segment(ax, az, bx, bz, flag, opt = {}) {
      let best = 1;
      query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (s) => {
        if (s.vehicleOnly || !s[flag]) return;
        if (opt.soft !== undefined && !!s.camSoft !== opt.soft) return;
        let t = s.type === 'circle' ? segCircle(flag === 'cam' && s.camR ? { x: s.x, z: s.z, r: s.camR } : s, ax, az, bx, bz) : segBox(s, ax, az, bx, bz);
        // η αρχή μέσα στον κύκλο φυλλώματος: ελέγχεται τουλάχιστον ο κορμός (το φύλλωμα σβήνει η προβολή)
        if (t === 0 && s.type === 'circle' && flag === 'cam' && s.camR) t = segCircle({ x: s.x, z: s.z, r: s.r + CAM_TRUNK_PAD }, ax, az, bx, bz);
        if (t === 0 && s.type === 'circle') return; // η αρχή μέσα στον κύκλο: αγνοείται (π.χ. δίπλα σε κορμό)
        if (t < best) best = t;
      });
      return best;
    },
    blocked(ax, az, bx, bz) { return this.segment(ax, az, bx, bz, 'sight') < 1; },
    /** Ελεύθερο σημείο για κύκλο ακτίνας r; */
    free(x, z, r, opt = {}) {
      let ok = true;
      query(x - r - 1, z - r - 1, x + r + 1, z + r + 1, (s) => {
        if (!ok || !applies(s, opt)) return;
        const p = s.type === 'circle' ? circleCirclePush(s, x, z, r) : circleBoxPush(s, x, z, r);
        if (p) ok = false;
      });
      return ok;
    },
  };
}
