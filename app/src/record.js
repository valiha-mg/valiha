// "Enregistrer": the pure part of a take of the learner app. app.js captures the sound and the strings played, then
// the dialog of the take (listen, trim, share, download, keep) uses these functions. No browser API.
import { keepNotes, when, START } from './keep.js';
import { clean } from './studio-model.js';
import { t } from './i18n.js';

export const MAX_S = 600; // s. The take stops by itself after 10 minutes.

// "0:00", "0:42", "1:05", "10:00".
export const clockText = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// "Prise du 11 déc. à 21 h 30" ("Take of Dec 11 at 9:30 PM" in English), local time.
export const takeTitle = (d) => t('Prise du {date} à {time}', when(d));

// valiha-<slug>-YYYY-MM-DD-HHhMM.<ext>, local time. slug: lower case, no accents, each other sign a hyphen, 40
// characters at most. An empty slug goes out.
export function fileName(title, date, ext) {
  const slug = String(title).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}h${p(date.getMinutes())}`;
  return `valiha-${slug ? `${slug}-` : ''}${stamp}.${ext}`;
}

// The part of a take to keep: samples [from, to) from the first to the last sample over `threshold` (0 to 1), plus
// `pad` seconds on each side, inside the take. samples: Int16Array or Float32Array (-1 to 1). All silent: all.
export function trimBounds(samples, rate, threshold = 0.02, pad = 0.3) {
  const limit = threshold * (samples instanceof Int16Array ? 32767 : 1), loud = (v) => Math.abs(v) > limit;
  const first = samples.findIndex(loud), last = samples.findLastIndex(loud);
  if (first < 0) return { from: 0, to: samples.length };
  const p = Math.round(pad * rate);
  return { from: Math.max(0, first - p), to: Math.min(samples.length, last + 1 + p) };
}

// The notes of the part [fromMs, toMs) of a take. events: [{ string, ms, velocity }], each string on the reference
// tuning, ms from the first sample of the take. startBeat: the beat of the sample at fromMs, as in trimWindow of
// keep.js (the first note at beat START, one beat per second).
export function takeNotes(events, fromMs, toMs) {
  const kept = events.filter((e) => e.ms >= fromMs && e.ms < toMs);
  if (!kept.length) return { notes: [], startBeat: 1 };
  const first = Math.min(...kept.map((e) => e.ms));
  return { notes: keepNotes(kept), startBeat: clean(START - (first - fromMs) / 1000) };
}

// Clean a take of the microphone: a low-quality microphone gives a quiet take with a loud noise floor. Four steps:
// spectral noise reduction, make-up gain, a limiter at -1 dBFS, then normalisation to -1 dBFS. samples: Int16Array
// (mono), rate in Hz. Returns a new Int16Array of the same length; a silent take comes back as a copy. The high-pass
// filter at 80 Hz is in mic.js, before the take.
const CEIL = 0.89; // -1 dBFS.
export function cleanSound(samples, rate) {
  const n = samples.length;
  // Plain loops: TypedArray.from with a map function is 20 times slower in V8.
  let y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = samples[i] / 32767;
  if (n >= frameSize(rate)) y = denoise(y, rate);
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  if (peak < 1e-4) return Int16Array.from(samples);
  // Make-up gain: the 99.5th percentile of |x| goes to 0.5, gain 1 to 20. A histogram of 65536 bins on [0, peak]
  // gives the percentile 3 times faster than a sort of the take.
  const BINS = 65536, hist = new Uint32Array(BINS), rank = Math.floor(0.995 * (n - 1));
  for (let i = 0; i < n; i++) hist[Math.min(BINS - 1, Math.floor((Math.abs(y[i]) / peak) * BINS))]++;
  let bin = 0;
  for (let count = hist[0]; count <= rank; count += hist[++bin]);
  const G = Math.min(20, Math.max(1, 0.5 / (((bin + 1) / BINS) * peak)));
  // Limiter: look-ahead 5 ms, release 150 ms; the gain goes down in L/3 samples. The last clamp is a hard bound.
  const L = Math.max(1, Math.round(0.005 * rate)), rel = Math.exp(-1 / (0.15 * rate)), att = Math.exp(-3 / L);
  let env = 0, gain = 1;
  peak = 0;
  for (let i = 0; i < n; i++) {
    env = Math.max(i + L < n ? Math.abs(G * y[i + L]) : 0, env * rel);
    const target = env > CEIL ? CEIL / env : 1;
    gain = target + (gain - target) * (target < gain ? att : rel);
    y[i] = Math.max(-CEIL, Math.min(CEIL, G * y[i] * gain));
    peak = Math.max(peak, Math.abs(y[i]));
  }
  const k = peak < CEIL ? CEIL / peak : 1;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(y[i] * k * 32767)));
  return out;
}

const frameSize = (rate) => (rate >= 32000 ? 2048 : 1024);

// Spectral subtraction on a short-time Fourier transform: Hann window (periodic) for analysis and synthesis, hop N/4.
// Noise profile: the mean magnitude of each bin on the 10 % quietest frames. Gain per bin max(0.1, 1 - 2 noise / mag),
// held at 0.6 times its value on the frame before, against "musical noise". x: Float64Array, at least N samples.
function denoise(x, rate) {
  const N = frameSize(rate), hop = N / 4, half = N / 2, n = x.length;
  const win = new Float64Array(N), cos = new Float64Array(half), sin = new Float64Array(half);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  for (let i = 0; i < half; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
  const re = new Float64Array(N), im = new Float64Array(N);
  const load = (s) => {
    for (let i = 0; i < N; i++) { re[i] = x[s + i] * win[i]; im[i] = 0; }
  };
  // Frames fully inside the take, the last one at the end. Zeros out of the take would make a false attack at the
  // edges, with energy in bins where the noise profile is near 0.
  const starts = [];
  for (let s = 0; s < n - N; s += hop) starts.push(s);
  starts.push(n - N);
  // Noise profile.
  const inside = starts.map((s) => {
    let e = 0;
    for (let i = 0; i < N; i++) e += (x[s + i] * win[i]) ** 2;
    return { s, e };
  }).sort((a, b) => a.e - b.e);
  const quiet = inside.slice(0, Math.max(1, Math.floor(0.1 * inside.length)));
  const noise = new Float64Array(half + 1);
  for (const { s } of quiet) {
    load(s);
    fft(re, im, cos, sin);
    for (let k = 0; k <= half; k++) noise[k] += Math.sqrt(re[k] * re[k] + im[k] * im[k]) / quiet.length;
  }
  // Two frames in one complex transform (frame a in re, frame b in im): half the transforms. The gain of b is held on
  // the gain of a, the gain of the next a on the gain of b.
  const out = new Float64Array(n), norm = new Float64Array(n), prev = new Float64Array(half + 1);
  const gain = (k, r, i) => {
    const mag = Math.sqrt(r * r + i * i);
    return (prev[k] = Math.max(mag > 0 ? Math.max(0.1, 1 - (2 * noise[k]) / mag) : 0.1, 0.6 * prev[k]));
  };
  for (let f = 0; f < starts.length; f += 2) {
    const a = starts[f], b = starts[f + 1];
    for (let i = 0; i < N; i++) { re[i] = x[a + i] * win[i]; im[i] = b === undefined ? 0 : x[b + i] * win[i]; }
    fft(re, im, cos, sin);
    for (let k = 0; k <= half; k++) {
      // Spectra of a and b from the bins k and N - k, then gains g and h.
      const m = (N - k) % N, ar = (re[k] + re[m]) / 2, ai = (im[k] - im[m]) / 2, br = (im[k] + im[m]) / 2, bi = (re[m] - re[k]) / 2;
      const g = gain(k, ar, ai), h = b === undefined ? 0 : gain(k, br, bi);
      // conj(A g + i B h) in k and in N - k: the inverse transform is the forward one on the conjugate.
      re[k] = ar * g - bi * h; im[k] = -(ai * g + br * h);
      re[m] = ar * g + bi * h; im[m] = ai * g - br * h;
    }
    fft(re, im, cos, sin);
    for (let i = 0; i < N; i++) {
      const w = win[i] / N;
      out[a + i] += re[i] * w;
      norm[a + i] += win[i] * win[i];
      if (b !== undefined) { out[b + i] -= im[i] * w; norm[b + i] += win[i] * win[i]; }
    }
  }
  for (let k = 0; k < n; k++) if (norm[k] >= 1e-6) out[k] /= norm[k];
  return out;
}

// In-place radix-2 FFT. re, im: Float64Array of length N (a power of 2); cos, sin: cos and sin of 2 pi j / N, j < N/2.
function fft(re, im, cos, sin) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= N; size *= 2) {
    const h = size / 2, step = N / size;
    for (let k = 0; k < h; k++) {
      const c = cos[k * step], d = sin[k * step];
      for (let a = k; a < N; a += size) {
        const b = a + h, tr = re[b] * c + im[b] * d, ti = im[b] * c - re[b] * d;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
