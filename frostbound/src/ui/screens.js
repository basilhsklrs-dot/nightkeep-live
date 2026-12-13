// Οθόνες: φόρτωση, τίτλος, παύση, θάνατος, νίκη, επιβεβαίωση, κατακόρυφη.
import { VERSION } from '../logic/tuning.js';

export const TEXT = {
  title: 'FROSTBOUND', subtitle: 'Ο πάγος θυμάται.', cont: 'Συνέχεια', newGame: 'Νέο παιχνίδι',
  sound: (on) => `Ήχος: ${on ? 'Ναι' : 'Όχι'}`, pause: 'ΠΑΥΣΗ', toTitle: 'Στον τίτλο',
  toTitleConfirm: 'Η πρόοδος των ναών έχει αποθηκευτεί.', newConfirm: 'Σίγουρα; Η πρόοδος θα χαθεί.', cancel: 'Άκυρο',
  dead: 'ΕΠΕΣΕΣ', deadSub: 'Οι στάχτες μένουν. Οι ναοί που έκαψες δεν ξαναχτίζονται.', again: 'Ξανά από το χωριό',
  victory: 'ΝΙΚΗ', victorySub: 'Τα πνεύματα του δάσους είναι ελεύθερα. Το Τάγμα σιωπά.', wander: 'Συνέχισε να περιπλανιέσαι',
  portrait: 'Γύρισε το κινητό οριζόντια', loading: 'Φόρτωση…',
};

export function createScreens(root, on) {
  const make = (cls, html) => {
    const e = document.createElement('div');
    e.className = `screen ${cls} hidden`;
    e.innerHTML = html;
    root.appendChild(e);
    return e;
  };
  const S = {
    loading: make('loading', `<h1>${TEXT.title}</h1><p>${TEXT.loading}</p><div class="loadbar"><i></i></div>`),
    title: make('title', `<h1>${TEXT.title}</h1><p>${TEXT.subtitle}</p><div class="menu">
      <button data-a="continue">${TEXT.cont}</button><button data-a="new">${TEXT.newGame}</button><button data-a="sound"></button></div>
      <div class="ver">v${VERSION}</div>`),
    paused: make('pause', `<h2>${TEXT.pause}</h2><div class="menu">
      <button data-a="resume">${TEXT.cont}</button><button data-a="sound"></button><button data-a="toTitle">${TEXT.toTitle}</button></div>`),
    dead: make('dead', `<h2>${TEXT.dead}</h2><p>${TEXT.deadSub}</p><div class="menu"><button data-a="respawn">${TEXT.again}</button></div>`),
    victory: make('victory', `<h2>${TEXT.victory}</h2><p>${TEXT.victorySub}</p><div class="menu">
      <button data-a="wander">${TEXT.wander}</button><button data-a="victoryTitle">${TEXT.toTitle}</button></div>`),
  };
  const dialog = make('dialog', '<div class="box"><p></p><div class="menu"><button data-a="ok"></button><button data-a="cancel"></button></div></div>');
  const portrait = make('portrait', `<p>${TEXT.portrait}</p>`);
  let dialogOk = null;

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    on.click?.();
    if (a === 'ok') { const f = dialogOk; closeDialog(); f?.(); return; }
    if (a === 'cancel') { closeDialog(); on.back?.(); return; }
    on.action(a);
  });
  // Το πρώτο άγγιγμα οπουδήποτε ξεκλειδώνει τον ήχο
  root.addEventListener('pointerdown', () => on.unlock?.(), { capture: true });

  function closeDialog() { dialog.classList.add('hidden'); dialogOk = null; }

  let current = null;
  return {
    get current() { return current; },
    show(name) {
      if (current === name) return;
      for (const [k, e] of Object.entries(S)) e.classList.toggle('hidden', k !== name);
      current = name;
    },
    setLoading(p) { S.loading.querySelector('.loadbar i').style.width = `${Math.round(p * 100)}%`; },
    setTitle({ hasSave, muted }) {
      S.title.querySelector('[data-a=continue]').classList.toggle('hidden', !hasSave);
      for (const b of root.querySelectorAll('button[data-a=sound]')) b.textContent = TEXT.sound(!muted);
    },
    setMuted(muted) { for (const b of root.querySelectorAll('button[data-a=sound]')) b.textContent = TEXT.sound(!muted); },
    confirm(text, okLabel, ok) {
      dialog.querySelector('p').textContent = text;
      dialog.querySelector('[data-a=ok]').textContent = okLabel;
      dialog.querySelector('[data-a=cancel]').textContent = TEXT.cancel;
      dialogOk = ok;
      dialog.classList.remove('hidden');
    },
    get dialogOpen() { return !dialog.classList.contains('hidden'); },
    closeDialog,
    setPortrait(b) { portrait.classList.toggle('hidden', !b); },
  };
}
