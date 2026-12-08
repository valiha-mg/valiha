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

// The tuning of the learner: the same strings with the pitch of their own valiha.
// pitches[i]: MIDI number of string i, with a fraction (60.25 is do 4 + 25 cents).
// A missing, bad or too far value (more than 12 semitones from midi) gives midi.
// midi stays the reference: the lessons map to the strings by midi, so they never change.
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

// Number of strings with a pitch that is not the reference.
export const changedStrings = (tuning) => tuning.strings.filter((s) => (s.pitch ?? s.midi) !== s.midi).length;
