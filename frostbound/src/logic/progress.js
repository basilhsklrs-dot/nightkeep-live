// Πρόοδος και αποθήκευση με ασφαλή αποτυχία. Καθαρή λογική (το storage δίνεται απ' έξω).
export const SAVE_KEY = 'frostbound.save.v1';
const TEMPLE_IDS = ['forest', 'lake', 'fjord'];
const WEAPON_IDS = ['fists', 'sword', 'torch'];

const defaults = (muted = false) => ({
  v: 1, temples: { forest: false, lake: false, fjord: false }, weapons: ['fists'], rivalDefeated: false, muted,
});
const sortWeapons = (list) => WEAPON_IDS.filter((w) => w === 'fists' || list.includes(w));
const warn = (...a) => { try { console.warn('[frostbound]', ...a); } catch { /* */ } };

/** → έγκυρα δεδομένα ή null */
export function validate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== 1) return null;
  const t = raw.temples;
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  for (const id of TEMPLE_IDS) if (typeof t[id] !== 'boolean') return null;
  if (!Array.isArray(raw.weapons) || !raw.weapons.every((w) => typeof w === 'string')) return null;
  if (typeof raw.rivalDefeated !== 'boolean' || typeof raw.muted !== 'boolean') return null;
  return {
    v: 1, temples: { forest: t.forest, lake: t.lake, fjord: t.fjord },
    weapons: sortWeapons(raw.weapons), rivalDefeated: raw.rivalDefeated, muted: raw.muted,
  };
}

export function createProgress(storage = globalThis.localStorage) {
  let store = storage && typeof storage.getItem === 'function' ? storage : null;
  let data = defaults();
  let status = 'fresh';
  let text = null;
  try { text = store ? store.getItem(SAVE_KEY) : null; } catch (e) { warn('storage μη διαθέσιμο, αποθήκευση στη μνήμη', e?.message); store = null; }
  if (text != null) {
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const ok = validate(parsed);
    if (ok) { data = ok; status = 'loaded'; } else { status = 'corrupted'; warn('χαλασμένη αποθήκευση, νέο παιχνίδι'); }
  }

  const p = {
    get data() { return data; },
    get status() { return status; },
    hasSave() {
      // «Αποθήκευση» = υπάρχει αποθηκευμένη πρόοδος (όχι μόνο η ρύθμιση ήχου).
      if (status !== 'loaded' && !p._savedOnce) return false;
      return TEMPLE_IDS.some((id) => data.temples[id]) || data.weapons.length > 1 || data.rivalDefeated;
    },
    _savedOnce: false,
    burnTemple(id) {
      if (!TEMPLE_IDS.includes(id) || data.temples[id]) return false;
      data.temples[id] = true; return true;
    },
    burnedCount() { return TEMPLE_IDS.filter((id) => data.temples[id]).length; },
    rivalUnlocked() { return p.burnedCount() === 3; },
    addWeapon(id) {
      if (!WEAPON_IDS.includes(id) || data.weapons.includes(id)) return false;
      data.weapons = sortWeapons([...data.weapons, id]); return true;
    },
    defeatRival() { data.rivalDefeated = true; },
    setMuted(b) { data.muted = !!b; },
    save() {
      p._savedOnce = true;
      if (!store) return false;
      try { store.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch (e) { warn('αποτυχία αποθήκευσης', e?.message); return false; }
    },
    wipe() {
      const muted = data.muted;
      data = defaults(muted); status = 'fresh'; p._savedOnce = false;
      if (store) { try { store.removeItem(SAVE_KEY); } catch { /* */ } }
      if (muted && store) { try { store.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* */ } }
    },
  };
  return p;
}
