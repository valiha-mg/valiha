// Tuning of a valiha: one entry per string, in tube order.

export const SOLFEGE = ['do', 'do♯', 'ré', 'ré♯', 'mi', 'fa', 'fa♯', 'sol', 'sol♯', 'la', 'la♯', 'si'];

export function noteName(midi) {
  return { name: SOLFEGE[midi % 12], octave: Math.floor(midi / 12) - 1 };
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
export const MIN_STRINGS = 8, MAX_STRINGS = 24, MIN_PITCH = 36, MAX_PITCH = 96;
// valiha-16 (app/tunings/valiha-16.json, a test checks it), then the C major scale up to do 7 (96),
// then fa 3 under the lowest string: 24 strings with no two the same.
const STANDARD = [55, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91, 93, 95, 96, 53];

// The standard strings of a valiha of n strings. Even index: left hand, odd index: right hand.
export const defaultStrings = (n) => STANDARD.slice(0, n).map((pitch, i) => ({ pitch, hand: i % 2 ? 'right' : 'left' }));

// The tuning of an instrument { id, name, strings: [{ pitch, hand }] }, in the form of retune:
// strings [{ index, midi, pitch, name, octave, cents, hand, angle }]. midi = Math.round(pitch), the note of the string.
export const buildInstrument = (inst) => retune(
  buildTuning({ id: inst.id, name: inst.name, strings: inst.strings.map((s) => ({ midi: Math.round(s.pitch), hand: s.hand })) }),
  inst.strings.map((s) => s.pitch),
);

// Number of strings with a pitch or a hand that is not the standard one (defaultStrings).
export function changedStrings(tuning) {
  const d = defaultStrings(tuning.strings.length);
  return tuning.strings.filter((s, i) => (s.pitch ?? s.midi) !== d[i]?.pitch || s.hand !== d[i]?.hand).length;
}
