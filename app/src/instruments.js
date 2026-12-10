// The valihas of the learner, saved on the device: { current: id, list: [instrument], way: 'follow' | 'tune' }.
// An instrument is { id, name, strings: [{ pitch, hand }] }, strings in tube order (see defaultStrings in tuning.js).
import { defaultStrings, KEYS, MIN_STRINGS, MAX_STRINGS, MIN_PITCH, MAX_PITCH } from './tuning.js';
import { t } from './i18n.js';

export const INSTRUMENTS_KEY = 'valiha.instruments.v1';
// Before 2026-12-08: { base: 'valiha-16', pitches: [16 numbers], way } of one valiha. Read once, then removed.
export const OLD_KEY = 'valiha.tuning.v1';
export const NAME_MAX = 40;

export const newId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// The predefined valihas, one per key: "Valiha en Do" (id valiha-16) and "Valiha en Sol" (id valiha-16-sol).
// They always exist: the learner can tune, rename and copy them, not delete them. Their saved names stay French:
// the interface shows t(name).
export const presets = () => KEYS.map((k) => ({ id: k.tuning, name: `Valiha en ${k.name}`, strings: defaultStrings(16, k.id) }));
export const isPreset = (id) => KEYS.some((k) => k.tuning === id);
export const standardInstrument = () => presets()[0];
const OLD_NAME = 'Valiha 16 cordes'; // Name of valiha-16 before 2026-12-09.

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

// A valid state from any value: bad instruments and repeated ids are dropped, a missing predefined valiha is added at
// the end, valiha-16 with its old name gets its new name, current is in the list (else the first one), way is
// 'follow' or 'tune'.
function cleanState(v) {
  const list = [], ids = new Set();
  for (const x of Array.isArray(v?.list) ? v.list : []) {
    const inst = cleanInstrument(x);
    if (inst && !ids.has(inst.id)) { ids.add(inst.id); list.push(inst); }
  }
  for (const p of presets()) if (!ids.has(p.id)) { ids.add(p.id); list.push(p); }
  for (const inst of list) if (inst.id === 'valiha-16' && inst.name === OLD_NAME) inst.name = presets()[0].name;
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

// The saved valihas. Never throws: no storage or bad data give the predefined valihas.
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

// The name of a copy, in the interface language: "Valiha in C (copy)" in English.
export const copyName = (name) => {
  const end = ` ${t('(copie)')}`;
  return `${t(name).slice(0, NAME_MAX - end.length)}${end}`;
};
