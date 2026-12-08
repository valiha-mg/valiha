// Test sounds for the hearing engine: three different plucked strings, white noise, and a mixer.
import { pluckSamples, playbackRate } from '../app/src/audio.js';

const hz = (p) => 440 * 2 ** ((p - 69) / 12);

// Seeded random numbers, so that each run tests the same signal.
export function random(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

// The Karplus-Strong string of the app at pitch (fraction = cents), resampled at playbackRate like the app does.
export function ksNote(pitch, sr, length, rnd) {
  const rate = playbackRate(pitch, sr), d = pluckSamples(Math.round(pitch), sr, Math.ceil(length * rate) + 2, rnd);
  return Float32Array.from({ length }, (_, k) => {
    const x = k * rate, i = Math.floor(x);
    return d[i] + (d[i + 1] - d[i]) * (x - i);
  });
}

// A second string sound, not the one of the app: partials with a random profile,
// a small inharmonicity (f_h = h f sqrt(1 + B h^2)) and an exponential decay, faster for high partials.
export function partialNote(pitch, sr, length, rnd) {
  const f = hz(pitch), B = 1e-4, out = new Float32Array(length);
  for (let h = 1; h * f < 8000; h++) {
    const fh = h * f * Math.sqrt(1 + B * h * h), phase = rnd() * 2 * Math.PI;
    const amp = (h === 1 ? 0.5 + 0.5 * rnd() : 0.2 + 0.8 * rnd()) / h ** 1.2;
    const decay = Math.exp(-1 / (sr * 1.5 / Math.sqrt(h))); // Time constant 1.5 s / sqrt(h).
    const w = (2 * Math.PI * fh) / sr;
    let g = amp;
    for (let k = 0; k < length; k++, g *= decay) out[k] += g * Math.sin(w * k + phase) * Math.min(1, k / (0.002 * sr)); // 2 ms attack.
  }
  return out;
}

// A third string sound: Karplus-Strong with a fractional delay line (linear interpolation), so that the pitch is exact.
// Its excitation is low-pass noise: its high harmonics are strong, and one harmonic can be much stronger than its neighbours.
export function ksFracNote(pitch, sr, length, rnd) {
  const N = sr / hz(pitch) - 0.5, n0 = Math.floor(N), frac = N - n0, d = new Float32Array(Math.max(length, n0 + 2));
  let prev = 0;
  for (let i = 0; i <= n0 + 1; i++) { prev = 0.6 * prev + 0.4 * (rnd() * 2 - 1); d[i] = prev; }
  for (let i = n0 + 2; i < length; i++) {
    const a = d[i - n0] * (1 - frac) + d[i - n0 - 1] * frac;
    const b = d[i - n0 - 1] * (1 - frac) + d[i - n0 - 2] * frac;
    d[i] = 0.498 * (a + b);
  }
  return d.subarray(0, length);
}

export const SOUNDS = { ks: ksNote, partials: partialNote };
export const LEVEL = 0.07; // RMS of a normal pluck over its first 200 ms (its peak is near -12 dB).

// notes: [{ pitch, time, db = 0 }]. A note rings to the end. Each note has an RMS of LEVEL * 10^(db / 20) over its first 200 ms.
// noiseDb: white noise with an RMS of LEVEL * 10^(noiseDb / 20), or null for none.
export function mix({ sr, seconds, notes = [], sound = ksNote, noiseDb = -40, seed = 1 }) {
  const out = new Float32Array(Math.round(sr * seconds)), rnd = random(seed);
  for (const n of notes) {
    const at = Math.round(n.time * sr), s = sound(n.pitch, sr, out.length - at, rnd);
    const m = Math.min(s.length, Math.round(0.2 * sr));
    let e = 0;
    for (let k = 0; k < m; k++) e += s[k] * s[k];
    const g = (LEVEL * 10 ** ((n.db ?? 0) / 20)) / Math.sqrt(e / m);
    for (let k = 0; k < s.length; k++) out[at + k] += g * s[k];
  }
  if (noiseDb !== null) {
    const rms = LEVEL * 10 ** (noiseDb / 20), a = rms * Math.sqrt(3); // Uniform noise of amplitude a has an RMS of a / sqrt(3).
    for (let k = 0; k < out.length; k++) out[k] += a * (rnd() * 2 - 1);
  }
  return out;
}
