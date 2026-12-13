// Χειρισμός αφής (πολλά δάχτυλα μέσω touchRouter) και πληκτρολόγιο/ποντίκι για έλεγχο.
// Όλα καταλήγουν στα ίδια app.input / app.axis / app.look με το __fb.
import { createTouchRouter } from '../logic/touchRouter.js';
import { ICON } from './icons.js';

// Θέσεις από κάτω-δεξιά (κέντρο) και μέγεθος, σχέδιο ενότητα 4
const BUTTONS = [
  { id: 'attack', right: 40, bottom: 40, size: 76, icon: 'attack' },
  { id: 'heavy', right: 130, bottom: 30, size: 58, icon: 'heavy' },
  { id: 'jump', right: 40, bottom: 135, size: 58, icon: 'jump' },
  { id: 'roll', right: 125, bottom: 105, size: 58, icon: 'roll' },
  { id: 'weapon', right: 200, bottom: 120, size: 50, icon: 'fists' },
  { id: 'interact', right: 120, bottom: 190, size: 64, text: 'E', cls: 'e' },
  { id: 'sprint', left: 180, bottom: 40, size: 50, icon: 'sprint' },
  { id: 'pause', right: 12 + 22, top: 12 + 22, size: 44, text: 'II', cls: 'pause' },
];
const HIDE_IN_VAN = new Set(['heavy', 'jump', 'roll', 'weapon', 'sprint']);
const KEYS = { KeyJ: 'attack', KeyK: 'heavy', Space: 'jump', KeyL: 'roll', KeyQ: 'weapon', KeyE: 'interact', Escape: 'pause', KeyP: 'pause' };

export function createControls(root, app) {
  const layer = document.createElement('div');
  layer.id = 'touch';
  root.appendChild(layer);
  const stick = document.createElement('div');
  stick.className = 'stick idle';
  stick.innerHTML = '<i></i>';
  layer.appendChild(stick);
  const knob = stick.firstChild;

  const els = {};
  for (const b of BUTTONS) {
    const e = document.createElement('div');
    e.className = `btn ${b.cls || ''} ${b.id}`;
    e.style.width = e.style.height = `${b.size}px`;
    const half = b.size / 2;
    if (b.right != null) e.style.right = `calc(${b.right - half}px + var(--sar))`;
    if (b.left != null) e.style.left = `calc(${b.left - half}px + var(--sal))`;
    if (b.bottom != null) e.style.bottom = `calc(${b.bottom - half}px + var(--sab))`;
    if (b.top != null) e.style.top = `calc(${b.top - half}px + var(--sat))`;
    e.innerHTML = (b.icon ? ICON[b.icon] : `<span>${b.text}</span>`) + (b.id === 'interact' ? '<div class="ring"></div><div class="tag"></div>' : '');
    layer.appendChild(e);
    els[b.id] = e;
  }
  const tag = els.interact.querySelector('.tag');

  let rects = [];
  const measure = () => {
    rects = BUTTONS.map((b) => {
      const r = els[b.id].getBoundingClientRect();
      return { id: b.id, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, hidden: r.width === 0 };
    });
  };

  const router = createTouchRouter({
    width: window.innerWidth, height: window.innerHeight,
    buttons: () => rects,
    onAxis: (x, y) => app.axis(x, y, 'touch'),
    onLook: (dx, dy) => app.look(dx, dy),
    onButton: (id, down) => {
      els[id]?.classList.toggle('down', down);
      if (id === 'sprint') { if (down) app.input('sprint', !app.sprintOn()); return; }
      app.input(id, down);
    },
  });

  const pos = (e) => [e.clientX, e.clientY];
  layer.addEventListener('pointerdown', (e) => {
    app.unlockAudio();
    measure();
    router.down(e.pointerId, ...pos(e));
    try { layer.setPointerCapture(e.pointerId); } catch { /* */ }
    e.preventDefault();
  });
  layer.addEventListener('pointermove', (e) => { router.move(e.pointerId, ...pos(e)); e.preventDefault(); });
  layer.addEventListener('pointerup', (e) => { router.up(e.pointerId); });
  layer.addEventListener('pointercancel', (e) => { router.cancel(e.pointerId); });
  layer.addEventListener('lostpointercapture', (e) => { if (router.owner(e.pointerId)) router.cancel(e.pointerId); });
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  // Πληκτρολόγιο
  const held = new Set();
  const keyAxis = () => {
    const x = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
    const y = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y) || 1;
    app.axis(x / l, y / l, 'keys');
  };
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    app.unlockAudio();
    held.add(e.code);
    if (/^(Key[WASD]|Arrow)/.test(e.code)) keyAxis();
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') app.input('sprint', !app.sprintOn());
    else if (KEYS[e.code]) app.input(KEYS[e.code], true);
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.code);
    if (/^(Key[WASD]|Arrow)/.test(e.code)) keyAxis();
    else if (KEYS[e.code]) app.input(KEYS[e.code], false);
  });
  window.addEventListener('blur', () => { held.clear(); });

  const cache = {};
  const set = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };

  return {
    layer, router,
    resize() { router.resize(window.innerWidth, window.innerHeight); measure(); delete cache.stick; },
    releaseAll() { router.releaseAll(); held.clear(); },
    setEnabled(b) { set('en', b, (v) => { layer.classList.toggle('off', !v); if (!v) router.releaseAll(); }); },
    update(g, burnProgress) {
      const inVan = g.inVehicle;
      set('van', inVan, (v) => {
        for (const id of HIDE_IN_VAN) els[id].classList.toggle('hidden', v);
        els.attack.innerHTML = v ? ICON.horn + '<div class="tag">Κόρνα</div>' : ICON.attack;
        measure();
      });
      set('weapon', g.hero.weapon, (w) => { els.weapon.innerHTML = ICON[w]; });
      set('sprint', g.hero.sprint, (s) => els.sprint.classList.toggle('on', s));
      set('prompt', g.prompt || '', (p) => { els.interact.classList.toggle('hidden', !p); tag.textContent = p; measure(); });
      set('burn', Math.round(burnProgress * 50), (p) => els.interact.style.setProperty('--p', String(p / 50)));
      const sb = router.stickBase();
      set('stick', sb ? `${Math.round(sb.x)},${Math.round(sb.y)},${Math.round(sb.kx)},${Math.round(sb.ky)}` : 'idle', () => {
        if (sb) {
          stick.classList.remove('idle');
          stick.style.left = `${sb.x}px`; stick.style.top = `${sb.y}px`;
          knob.style.transform = `translate(${sb.kx - sb.x}px, ${sb.ky - sb.y}px)`;
        } else {
          stick.classList.add('idle');
          stick.style.left = `calc(100px + var(--sal))`; stick.style.top = `${window.innerHeight - 100}px`;
          knob.style.transform = '';
        }
      });
    },
  };
}
