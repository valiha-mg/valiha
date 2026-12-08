// The valihas of the learner, saved on the device: { current: id, list: [instrument], way: 'follow' | 'tune' }.
// An instrument is { id, name, strings: [{ pitch, hand }] }, strings in tube order (see defaultStrings in tuning.js).
import { defaultStrings, MIN_STRINGS, MAX_STRINGS, MIN_PITCH, MAX_PITCH } from './tuning.js';

export const INSTRUMENTS_KEY = 'valiha.instruments.v1';
// Before 2026-12-08: { base: 'valiha-16', pitches: [16 numbers], way } of one valiha. Read once, then removed.
export const OLD_KEY = 'valiha.tuning.v1';
export const NAME_MAX = 40;

export const newId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const standardInstrument = () => ({ id: 'valiha-16', name: 'Valiha 16 cordes', strings: defaultStrings(16) });

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const goodPitch = (p) => Number.isFinite(p) && p >= MIN_PITCH && p <= MAX_PITCH;

// A valid copy of x, or null.
export function cleanInstrument(x) {
  const name = typeof x?.name === 'string' ? x.name.trim() : '', s = x?.strings;
  if (typeof x?.id !== 'string' || !x.id || !name || name.length > NAME_MAX) return null;
  if (!Array.isArray(s) || s.length < MIN_STRINGS || s.length > MAX_STRINGS) return null;
  if (!s.every((t) => goodPitch(t?.pitch) && (t.hand === 'left' || t.hand === 'right'))) return null;
  return { id: x.id, name, strings: s.map(({ pitch, hand }) => ({ pitch, hand })) };
}

// A valid state from any value: bad instruments and repeated ids are dropped, the list is never empty,
// current is in the list (else the first one), way is 'follow' or 'tune'.
function cleanState(v) {
  const list = [], ids = new Set();
  for (const x of Array.isArray(v?.list) ? v.list : []) {
    const inst = cleanInstrument(x);
    if (inst && !ids.has(inst.id)) { ids.add(inst.id); list.push(inst); }
  }
  if (!list.length) list.push(standardInstrument());
  return { current: ids.has(v?.current) ? v.current : list[0].id, list, way: v?.way === 'tune' ? 'tune' : 'follow' };
}

// The old single tuning: "Mon valiha" with its pitches (a bad pitch gives the standard one), or the
// standard valiha when it has no pitches. The way stays.
function migrate(old) {
  if (!Array.isArray(old?.pitches) || old.pitches.length !== 16) return { list: [], way: old?.way };
  const strings = defaultStrings(16).map((s, i) => {
    const p = old.pitches[i];
    return { ...s, pitch: Number.isFinite(p) && Math.abs(p - s.pitch) <= 12 ? p : s.pitch };
  });
  return { list: [{ id: newId(), name: 'Mon valiha', strings }], way: old.way };
}

// The saved valihas. Never throws: no storage or bad data give one standard valiha.
export function loadInstruments(storage) {
  try {
    const st = storage ?? globalThis.localStorage, saved = st.getItem(INSTRUMENTS_KEY);
    if (saved !== null) return cleanState(parse(saved));
    const old = st.getItem(OLD_KEY);
    if (old === null) return cleanState(null);
    const state = cleanState(migrate(parse(old)));
    try {
      st.setItem(INSTRUMENTS_KEY, JSON.stringify(state));
      st.removeItem(OLD_KEY);
    } catch {
      // Storage full: the old key stays and the migration runs again at the next load.
    }
    return state;
  } catch {
    return cleanState(null);
  }
}

export function saveInstruments(state, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(INSTRUMENTS_KEY, JSON.stringify(state));
  } catch {
    // No storage: the valihas last for this page only.
  }
}

// A new valiha of n strings: the standard strings, or the first n strings of `from` completed by the standard ones.
export function makeInstrument(name, n, from = null) {
  const d = defaultStrings(n);
  return { id: newId(), name: name.trim(), strings: d.map((s, i) => ({ ...(from?.strings[i] ?? s) })) };
}

export const copyName = (name) => `${name.slice(0, NAME_MAX - 8)} (copie)`;
