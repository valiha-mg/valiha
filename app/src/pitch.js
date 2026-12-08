// Pitch detection for the microphone: YIN on one window of samples, plus the helpers of the guided tuning.
const MIN_F = 150, MAX_F = 1400; // Hz. The valiha strings are in this range.
const THRESHOLD = 0.15; // YIN threshold on the normalized difference.
const SILENCE = 0.003; // RMS under this level is silence. High strings fade fast: a higher level loses them.

export const freqToPitch = (f) => 69 + 12 * Math.log2(f / 440);

// samples: Float32Array (2048 samples from AnalyserNode.getFloatTimeDomainData).
// Returns { freq, clarity } (clarity 0 to 1, 1 is a pure period), or null for silence or no clear period.
export function detectPitch(samples, sampleRate) {
  const n = samples.length;
  let rms = 0;
  for (let j = 0; j < n; j++) rms += samples[j] * samples[j];
  if (Math.sqrt(rms / n) < SILENCE) return null;

  const tauMin = Math.max(2, Math.floor(sampleRate / MAX_F));
  const tauMax = Math.min(Math.ceil(sampleRate / MIN_F), (n >> 1) - 1);
  const w = n - tauMax - 1;
  // Cumulative mean normalized difference: cmnd[tau] = d(tau) * tau / sum of d(1..tau).
  const cmnd = new Float64Array(tauMax + 2);
  cmnd[0] = 1;
  let sum = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let d = 0;
    for (let j = 0; j < w; j++) {
      const e = samples[j] - samples[j + tau];
      d += e * e;
    }
    sum += d;
    cmnd[tau] = sum ? (d * tau) / sum : 1;
  }

  // First dip under the threshold, then down to its local minimum.
  let tau = tauMin;
  while (tau <= tauMax && cmnd[tau] >= THRESHOLD) tau++;
  if (tau > tauMax) return null;
  while (tau < tauMax && cmnd[tau + 1] < cmnd[tau]) tau++;

  // Parabolic interpolation around the minimum.
  const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1], den = a - 2 * b + c;
  const t = den > 0 ? tau + (a - c) / (2 * den) : tau;
  return { freq: sampleRate / t, clarity: Math.max(0, 1 - b) };
}

// The pitch p, p - 12 or p + 12 that is nearest to ref. The microphone often hears an octave too high or too low.
export function nearestOctave(p, ref) {
  return [p, p - 12, p + 12].reduce((best, q) => (Math.abs(q - ref) < Math.abs(best - ref) ? q : best));
}

// A pitch is stable when all detections stay within tol semitones of the first one for ms milliseconds.
// push(pitch, time) returns the mean pitch when it is stable, else null. push(null) starts again.
export function createStable(ms = 200, tol = 0.1) {
  let list = [], since = 0;
  return {
    push(p, time) {
      if (p === null || !list.length || Math.abs(p - list[0]) > tol) {
        list = p === null ? [] : [p];
        since = time;
        return null;
      }
      list.push(p);
      if (time - since < ms) return null;
      const mean = list.reduce((s, q) => s + q, 0) / list.length;
      list = [];
      return mean;
    },
  };
}
