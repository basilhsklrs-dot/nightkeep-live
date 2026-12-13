// Ποια πεύκα σβήνουν επειδή κρύβουν τον ήρωα ή «τρώνε» την κάμερα. Καθαρή λογική.
// Πεύκο: {x, y (έδαφος), z, scale, variant}. Οι διαστάσεις ακολουθούν τα πεύκα του art/nature.js.

export const FOLIAGE = {
  radius: [2.4, 2.8, 3.0], // ακτίνα βάσης φυλλώματος ανά παραλλαγή (scale = 1)
  height: [11, 9, 7],      // ύψος ανά παραλλαγή
  nearPad: 1.2,            // κάμερα μέσα ή τόσο κοντά στο φύλλωμα: το πεύκο κρύβεται εντελώς (όχι ημιδιάφανο)
  hidePad: 2.0,            // σβηστό πεύκο τόσο κοντά στην κάμερα: κρύβεται εντελώς (το φάντασμα θα γέμιζε την οθόνη)
  lineK: 1.05,             // κλάσμα της ακτίνας για το «ανάμεσα σε κάμερα και ήρωα»
  hyst: 0.6,               // υστέρηση (μ.) για να μην αναβοσβήνει
  max: 16,                 // το πολύ τόσα σβηστά ταυτόχρονα
  cell: 10,
};

export function createFoliageFader(pines, P = FOLIAGE) {
  const grid = new Map();
  const key = (cx, cz) => `${cx},${cz}`;
  pines.forEach((p, i) => {
    const k = key(Math.floor(p.x / P.cell), Math.floor(p.z / P.cell));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  let faded = new Set();
  let hidden = new Set();

  const rad = (p) => P.radius[p.variant ?? 0] * (p.scale ?? 1);
  const top = (p) => (p.y ?? 0) + P.height[p.variant ?? 0] * (p.scale ?? 1);

  /** → βαθμός (μικρότερο = πιο επείγον) ή null αν δεν χρειάζεται σβήσιμο. */
  function score(p, cam, tgt, pad) {
    const R = rad(p);
    const dc = Math.hypot(cam.x - p.x, cam.z - p.z);
    if (dc < R + P.nearPad + pad && cam.y < top(p) + 0.5) return dc;
    // ανάμεσα: απόσταση από το τμήμα κάμερα → ήρωας (XZ)
    const dx = tgt.x - cam.x, dz = tgt.z - cam.z, L2 = dx * dx + dz * dz;
    if (L2 < 1e-6) return null;
    // t > 1: το πεύκο είναι πίσω από τον ήρωα· μετρά αν το φύλλωμά του σκεπάζει τον ήρωα
    const t = Math.min(1, ((p.x - cam.x) * dx + (p.z - cam.z) * dz) / L2);
    if (t <= 0) return null;
    const px = cam.x + dx * t - p.x, pz = cam.z + dz * t - p.z;
    // ύψος της γραμμής σε εκείνο το σημείο: πάνω από την κορυφή → ελεύθερη
    if (cam.y + (tgt.y - cam.y) * t > top(p)) return null;
    const d = Math.hypot(px, pz);
    return d < R * P.lineK + pad ? dc : null;
  }

  return {
    get faded() { return faded; },
    /** Υποσύνολο του faded: η κάμερα είναι μέσα/πάνω στο φύλλωμα, άρα κρύβονται εντελώς. */
    get hidden() { return hidden; },
    /** cam, tgt: {x,y,z}. → Set δεικτών πεύκων που πρέπει να σβήσουν. */
    update(cam, tgt) {
      const reach = Math.max(...P.radius) * 1.4 + P.nearPad + P.hyst;
      const minx = Math.min(cam.x, tgt.x) - reach, maxx = Math.max(cam.x, tgt.x) + reach;
      const minz = Math.min(cam.z, tgt.z) - reach, maxz = Math.max(cam.z, tgt.z) + reach;
      const found = [];
      for (let cx = Math.floor(minx / P.cell); cx <= Math.floor(maxx / P.cell); cx++) {
        for (let cz = Math.floor(minz / P.cell); cz <= Math.floor(maxz / P.cell); cz++) {
          const l = grid.get(key(cx, cz));
          if (!l) continue;
          for (const i of l) {
            const s = score(pines[i], cam, tgt, faded.has(i) ? P.hyst : 0);
            if (s !== null) found.push([s, i]);
          }
        }
      }
      found.sort((a, b) => a[0] - b[0]);
      faded = new Set(found.slice(0, P.max).map((f) => f[1]));
      const next = new Set();
      for (const i of faded) {
        const p = pines[i];
        const pad = Math.max(P.nearPad, P.hidePad) + (hidden.has(i) ? P.hyst : 0);
        if (Math.hypot(cam.x - p.x, cam.z - p.z) < rad(p) + pad && cam.y < top(p) + 0.5) next.add(i);
      }
      hidden = next;
      return faded;
    },
  };
}
