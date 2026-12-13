// Δρομολόγηση πολλών δαχτύλων: κάθε pointerId δεσμεύεται στο στοιχείο όπου ξεκίνησε
// (κουμπί, joystick ή κάμερα) μέχρι να σηκωθεί. Καθαρή λογική, χωρίς DOM.
export const STICK_RADIUS = 55;
// Η νεκρή ζώνη (0.15) εφαρμόζεται στη λογική κίνησης· εδώ στέλνεται η ακατέργαστη τιμή.

export function createTouchRouter({ width, height, buttons, onAxis, onLook, onButton, stickZone = 0.4 }) {
  const owners = new Map(); // pointerId → { kind: 'button'|'stick'|'look', id?, x, y }
  let W = width, H = height;
  let stick = null; // { pid, x, y, kx, ky }

  const hitButton = (x, y) => {
    for (const b of buttons()) {
      if (b.hidden) continue;
      const slack = b.r * 0.25 + 6;
      if (Math.hypot(x - b.x, y - b.y) <= b.r + slack) return b.id;
    }
    return null;
  };

  const stickUpdate = (x, y) => {
    let dx = x - stick.x, dy = y - stick.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) { dx *= STICK_RADIUS / len; dy *= STICK_RADIUS / len; }
    stick.kx = stick.x + dx; stick.ky = stick.y + dy;
    onAxis(dx / STICK_RADIUS + 0, -dy / STICK_RADIUS + 0);
  };

  const release = (pid) => {
    const o = owners.get(pid);
    if (!o) return;
    owners.delete(pid);
    if (o.kind === 'button') onButton(o.id, false);
    else if (o.kind === 'stick') { stick = null; onAxis(0, 0); }
  };

  return {
    resize(w, h) { W = w; H = h; },
    down(pid, x, y) {
      if (owners.has(pid)) release(pid);
      const b = hitButton(x, y);
      if (b) { owners.set(pid, { kind: 'button', id: b }); onButton(b, true); return 'button'; }
      if (x < W * stickZone && !stick) {
        stick = { pid, x, y, kx: x, ky: y };
        owners.set(pid, { kind: 'stick' });
        onAxis(0, 0);
        return 'stick';
      }
      owners.set(pid, { kind: 'look', x, y });
      return 'look';
    },
    move(pid, x, y) {
      const o = owners.get(pid);
      if (!o) return;
      if (o.kind === 'stick' && stick) stickUpdate(x, y);
      else if (o.kind === 'look') { const dx = x - o.x, dy = y - o.y; o.x = x; o.y = y; if (dx || dy) onLook(dx, dy); }
    },
    up(pid) { release(pid); },
    cancel(pid) { release(pid); },
    releaseAll() { for (const pid of [...owners.keys()]) release(pid); },
    owner(pid) { return owners.get(pid)?.kind ?? null; },
    stickBase() { return stick ? { x: stick.x, y: stick.y, kx: stick.kx, ky: stick.ky } : null; },
    get size() { return [W, H]; },
  };
}
