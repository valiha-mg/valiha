// "Taper le tempo": the tempo of a few taps, and the attacks of claps or strings heard on the microphone. Pure.

const LAST = 8; // Taps used: the last ones, so that the learner can correct the tempo while tapping.
const MIN_MS = 250; // Shortest interval kept (240 bpm). A shorter one is a double tap.
const MAX_MS = 2000; // Longest interval kept (30 bpm).

// Tempo in bpm of taps at `times` (ms, increasing): 60000 / the median interval. null under 2 taps, or when no
// interval is between MIN_MS and MAX_MS.
export function tapBpm(times) {
  const last = times.slice(-LAST), gaps = [];
  for (let k = 1; k < last.length; k++) {
    const d = last[k] - last[k - 1];
    if (d >= MIN_MS && d <= MAX_MS) gaps.push(d);
  }
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  const m = gaps.length >> 1;
  return 60000 / (gaps.length % 2 ? gaps[m] : (gaps[m - 1] + gaps[m]) / 2);
}

// The detector measures the first difference of the samples, a simple high-pass: the attack of a clap or a pluck has
// more high frequencies than the hum and the ringing of the strings before it. On a real low-cost microphone, the
// plain level rises by 3 dB only at some plucks, the first difference by 7 dB or more.
const FRAME = 256; // Samples per frame (5.3 ms at 48 kHz).
const FLOOR_S = 1; // The noise floor is the lowest frame RMS of the last second.
const FLOOR_MIN = 1e-4; // Lowest noise floor, for digital silence.
const OVER_FLOOR = 6; // An attack is 6 times over the noise floor,
const LEVEL_MIN = 0.002; // over this RMS (-54 dB),
const RISE = 2; // and 2 times over the frame of two frames before (a clap can start at the end of a frame).
const GAP_S = 0.15; // At most one attack in 150 ms: the ringing of a clap or a string is not a new attack.

// Attacks (claps, plucks, any short sound) in a mono stream. push(samples, firstIndex): samples is a Float32Array
// block of any size, firstIndex the index of its first sample in the stream. Returns the sample indexes of the
// attacks found (the start of the frame of the attack).
export function createTapDetector({ sampleRate }) {
  const frame = new Float32Array(FRAME), keep = Math.ceil((FLOOR_S * sampleRate) / FRAME), gap = GAP_S * sampleRate;
  const rms = [];
  let fill = 0, last = -Infinity, prev = 0;
  return {
    push(samples, firstIndex) {
      const found = [];
      for (let j = 0; j < samples.length; j++) {
        frame[fill++] = samples[j] - prev;
        prev = samples[j];
        if (fill < FRAME) continue;
        fill = 0;
        let sum = 0;
        for (let k = 0; k < FRAME; k++) sum += frame[k] * frame[k];
        const r = Math.sqrt(sum / FRAME), start = firstIndex + j + 1 - FRAME;
        if (rms.length >= 2) {
          const floor = Math.max(FLOOR_MIN, Math.min(...rms));
          if (r > OVER_FLOOR * floor && r > LEVEL_MIN && r > RISE * rms.at(-2) && start - last >= gap) {
            found.push(start);
            last = start;
          }
        }
        rms.push(r);
        if (rms.length > keep) rms.shift();
      }
      return found;
    },
  };
}
