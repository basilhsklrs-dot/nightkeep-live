// HUD: ζωή, όπλο, πυξίδα, συναγερμός, ναοί, μπάρα Αντιπάλου, μηνύματα, βινιέτα ζημιάς.
// Αγγίζει το DOM μόνο όταν αλλάζει κάτι.
import { ICON } from './icons.js';
import { TEMPLES, TEMPLE_IDS, LOC } from '../logic/layout.js';
import { ALARM } from '../logic/tuning.js';

const WEAPON_NAME = { fists: 'Γροθιές', sword: 'Σπαθί', torch: 'Πυρσός' };
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function createHud(root) {
  const el = document.createElement('div');
  el.id = 'hud';
  el.innerHTML = `
    <div class="hp"><div class="lbl">ΖΩΗ</div><div class="bar"><i></i></div></div>
    <div class="weapon"></div>
    <div class="compass"></div>
    <div class="alarm"><b>ᛟ</b><b>ᛟ</b><b>ᛟ</b><span>Συναγερμός</span><span class="calm"></span></div>
    <div class="temples"></div>
    <div class="rival hidden"><div class="lbl">ΚΑΡΝΒΟΛΝΤ, Ο ΠΡΟΔΟΤΗΣ ΤΗΣ ΜΠΑΝΤΑΣ</div><div class="bar"><i></i></div></div>
    <div class="msg"></div>
    <div class="lowhp"></div>
    <div class="vignette"></div>`;
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const hpBar = $('.hp .bar'), hpFill = $('.hp .bar i'), weapon = $('.weapon'), compass = $('.compass');
  const runes = [...el.querySelectorAll('.alarm b')], calm = $('.alarm .calm'), temples = $('.temples');
  const rival = $('.rival'), rivalFill = $('.rival .bar i'), msg = $('.msg'), vignette = $('.vignette'), lowhp = $('.lowhp');

  // Πυξίδα: σταθερά στοιχεία, μόνο η θέση αλλάζει
  const marks = [];
  const mark = (cls, text, get) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; compass.appendChild(s); marks.push({ s, get, shown: true, x: null }); };
  for (const [t, yaw] of [['Β', Math.PI], ['Α', Math.PI / 2], ['Ν', 0], ['Δ', -Math.PI / 2]]) mark('card', t, () => ({ yaw }));
  for (const id of TEMPLE_IDS) mark('temple', '◆', (g) => (g.temples[id].burned ? null : { x: TEMPLES[id].x, z: TEMPLES[id].z }));
  mark('van', '▣', (g) => (g.inVehicle ? null : { x: g.van.x, z: g.van.z }));
  mark('castle', '✦', (g) => (g.progress.rivalUnlocked() && !g.rival.defeated ? { x: LOC.castle.x, z: LOC.castle.z } : null));

  const cache = {};
  const set = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };
  let msgT = 0;

  return {
    el,
    setVisible(b) { set('vis', b, (v) => el.classList.toggle('hidden', !v)); },
    flashHit() { vignette.classList.remove('hit'); void vignette.offsetWidth; vignette.classList.add('hit'); },
    update(dt, g, camYaw) {
      const h = g.hero;
      const hp = Math.max(0, h.f.hp / h.f.maxHp);
      set('hp', Math.round(hp * 200), () => { hpFill.style.width = `${hp * 100}%`; hpBar.classList.toggle('low', hp < 0.3); lowhp.classList.toggle('on', hp < 0.3 && hp > 0); });
      set('weapon', h.weapon, (w) => { weapon.innerHTML = `${ICON[w]}<span>${WEAPON_NAME[w]}</span>`; });
      set('temples', g.progress.burnedCount(), (n) => { temples.textContent = `Ναοί ${n}/3`; });
      set('alarm', g.alarm.level, (l) => runes.forEach((r, i) => r.classList.toggle('on', i < l)));
      set('calm', Math.round((g.alarm.calm / ALARM.calmTime) * 40), (c) => calm.style.setProperty('--c', String(c / 40)));
      const rv = g.rival.active && !g.rival.defeated;
      set('rivalOn', rv, (v) => rival.classList.toggle('hidden', !v));
      if (rv) set('rivalHp', Math.round(g.rival.f.hp), (n) => { rivalFill.style.width = `${(n / g.rival.f.maxHp) * 100}%`; });
      // μήνυμα
      const text = g.msg ? g.msg.text : null;
      if (text) { msgT = 0.3; set('msg', text, (t) => { msg.textContent = t; }); }
      set('msgOn', !!text, (on) => msg.classList.toggle('show', on));
      // πυξίδα
      for (const m of marks) {
        const p = m.get(g);
        if (!p) { if (m.shown) { m.s.style.display = 'none'; m.shown = false; } continue; }
        const yaw = p.yaw ?? Math.atan2(p.x - h.x, p.z - h.z);
        const d = angDiff(yaw, camYaw);
        const x = Math.round(130 - (d / (Math.PI / 2)) * 130); // yaw που μικραίνει = δεξιά
        const vis = Math.abs(d) < Math.PI / 2;
        if (vis !== m.shown) { m.s.style.display = vis ? '' : 'none'; m.shown = vis; }
        if (vis && x !== m.x) { m.s.style.left = `${x}px`; m.x = x; }
      }
      msgT = Math.max(0, msgT - dt);
    },
  };
}
