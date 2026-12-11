// Tuning of a valiha: one entry per string, in tube order.
import { lang } from './i18n.js';

export const SOLFEGE = ['do', 'do♯', 'ré', 'ré♯', 'mi', 'fa', 'fa♯', 'sol', 'sol♯', 'la', 'la♯', 'si'];
export const LETTERS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

// The name of a note in the interface language: solfege in French, letter in English. Display only:
// logic uses the MIDI number.
export function noteName(midi, l = lang) {
  return { name: (l === 'en' ? LETTERS : SOLFEGE)[midi % 12], octave: Math.floor(midi / 12) - 1 };
}
// The note as one text: 'do 4' in French, 'C4' in English.
export function noteLabel(midi, l = lang) {
  const { name, octave } = noteName(midi, l);
  return l === 'en' ? `${name}${octave}` : `${name} ${octave}`;
}

// Degrees clockwise from the top. Negative is the left side.
// k = 0 is at the top, then the strings alternate right and left.
export function stringAngle(k, n) {
  const step = 360 / n;
  if (k === 0) return 0;
  return k % 2 ? Math.ceil(k / 2) * step : -(k / 2) * step;
}

export function buildTuning(json) {
  const n = json.strings.length;
  return {
    id: json.id,
    name: json.name,
    strings: json.strings.map((s, index) => ({
      index,
      midi: s.midi,
      ...noteName(s.midi),
      hand: s.hand,
      angle: stringAngle(index, n),
    })),
  };
}

// Setting "Valiha chromatique": the note that the pair zone between the neighbour strings a and b plays. It is the note
// between their notes that no string of the valiha has, the nearest one to the middle (the lower one when two are as
// near). Its pitch keeps the cents of the lower string. null when the valiha has all the notes between them.
// On valiha-16 the pairs give do♯, ré♯, fa♯, sol♯ and la♯ in each octave.
export function semitoneBetween(tuning, a, b) {
  const [lo, hi] = a.midi < b.midi ? [a, b] : [b, a], have = new Set(tuning.strings.map((s) => s.midi)), mid = (lo.midi + hi.midi) / 2;
  let best = null;
  for (let m = lo.midi + 1; m < hi.midi; m++) if (!have.has(m) && (best === null || Math.abs(m - mid) < Math.abs(best - mid))) best = m;
  return best === null ? null : best + (lo.pitch ?? lo.midi) - lo.midi;
}

export function stringForMidi(tuning, midi) {
  return tuning.strings.findIndex((s) => s.midi === midi);
}

// The pitch of each string: the same strings with other pitches.
// pitches[i]: MIDI number of string i, with a fraction (60.25 is do 4 + 25 cents).
// A missing, bad or too far value (more than 12 semitones from midi) gives midi.
export function retune(tuning, pitches) {
  const list = Array.isArray(pitches) && pitches.length === tuning.strings.length ? pitches : [];
  return {
    ...tuning,
    strings: tuning.strings.map((s, i) => {
      const p = list[i];
      const pitch = Number.isFinite(p) && Math.abs(p - s.midi) <= 12 ? p : s.midi;
      const m = Math.round(pitch);
      return { ...s, pitch, ...noteName(m), cents: Math.round((pitch - m) * 100) || 0 }; // || 0 turns -0 into 0.
    }),
  };
}

/* ---------- The valiha of the learner (instrument): 8 to 24 strings, each with its pitch and hand ---------- */
// MIN_PITCH do 1, MAX_PITCH do 8: room for a transposition of 2 octaves and more.
export const MIN_STRINGS = 8, MAX_STRINGS = 24, MIN_PITCH = 24, MAX_PITCH = 108;
// valiha-16 (app/tunings/valiha-16.json, a test checks it), then the C major scale up to ré 7 (98): the strings go up
// to the last one. Before 2026-12-11 string 24 was fa 3 (53), under the lowest string.
const STANDARD = [55, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91, 93, 95, 96, 98];

// The keys of the predefined valihas. The valiha in Sol is the valiha in Do with each fa string one semitone up (fa♯).
// tuning: the id of the reference tuning of the lessons in this key, and of the predefined valiha.
export const KEYS = [
  { id: 'do', name: 'Do', tuning: 'valiha-16' },
  { id: 'sol', name: 'Sol', tuning: 'valiha-16-sol' },
];

// The standard strings of a valiha of n strings in the key 'do' or 'sol'. Even index: left hand, odd index: right hand.
export const defaultStrings = (n, key = 'do') => STANDARD.slice(0, n)
  .map((pitch, i) => ({ pitch: key === 'sol' && pitch % 12 === 5 ? pitch + 1 : pitch, hand: i % 2 ? 'right' : 'left' }));

// The key of a valiha or a tuning: the key of its id for a predefined valiha or a reference tuning. Else 'sol' when
// a string sounds fa♯ and no string sounds fa, else 'do'.
export function keyOf(tuning) {
  const k = KEYS.find((x) => x.tuning === tuning.id);
  if (k) return k.id;
  const pc = tuning.strings.map((s) => Math.round(s.pitch ?? s.midi) % 12);
  return pc.includes(6) && !pc.includes(5) ? 'sol' : 'do';
}

// The tuning of an instrument { id, name, strings: [{ pitch, hand }] }, in the form of retune:
// strings [{ index, midi, pitch, name, octave, cents, hand, angle }]. midi = Math.round(pitch), the note of the string.
export const buildInstrument = (inst) => retune(
  buildTuning({ id: inst.id, name: inst.name, strings: inst.strings.map((s) => ({ midi: Math.round(s.pitch), hand: s.hand })) }),
  inst.strings.map((s) => s.pitch),
);

// The transposition of a valiha: the mean offset of its strings from the standard strings in its key, in whole
// semitones. A string tuned a few cents off, or one string moved, gives 0.
export function transposeOf(inst) {
  const d = defaultStrings(inst.strings.length, keyOf(inst));
  return Math.round(inst.strings.reduce((sum, s, i) => sum + s.pitch - d[i].pitch, 0) / inst.strings.length) || 0;
}

// Number of strings with a pitch or a hand that is not the standard one (defaultStrings in the key of the tuning).
export function changedStrings(tuning) {
  const d = defaultStrings(tuning.strings.length, keyOf(tuning));
  return tuning.strings.filter((s, i) => (s.pitch ?? s.midi) !== d[i]?.pitch || s.hand !== d[i]?.hand).length;
}
