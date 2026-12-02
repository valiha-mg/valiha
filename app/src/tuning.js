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
