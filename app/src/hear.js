// Hear the strings of a real valiha through the microphone. Pure: no browser API, no training.
// 1. Onsets: positive spectral flux of log amplitudes in a short window, over a moving median plus a margin.
// 2. At each onset, the rise of the amplitude between a frame just before the attack and a frame just after it.
// 3. From the lowest string up: the salience of a string is the weighted rise at its harmonics 1 to 4.
//    A heard string explains a part of its harmonics, so that a higher string on them (octave, twelfth)
//    must rise more than that part, at more than one of its harmonics.
// 4. A heard string is reported over the level of its kind (expected or not) and near the best string of the onset.
//    In free play (nothing expected), a string far over the noise floor is reported too (low-cost microphones).
// 5. A string found at two near onsets (a fast strum) is kept at the onset where it rises most.
// Levels are amplitudes of a sine: 1 is full scale.

const TOLERANCE = 30; // Cents. A harmonic peak must be this near to h * f.
const TOLERANCE_EXPECTED = 60; // Cents, for an expected string. A real string is sharp at the attack, then drifts
                               // (up to 100 cents in a test recording): the app tuning is never exact.
const NEIGHBOUR = 0.45; // The tolerance of an expected string stays under this part of the interval to the nearest
                        // other string: else ré 4 + fa 4 (a semitone over mi 4, played flat) is taken for mi 4.
const WEIGHTS = [1, 1 / 2, 1 / 3, 1 / 4]; // Weight of harmonics 1 to 4 in the salience of a string.
const FLOOR_PERCENTILE = 0.2; // The noise floor is the lowest value, over FLUX_FRAMES frames, of this percentile of the amplitudes.
const MIN_FLOOR = 1e-6; // Lowest noise floor (-120 dB), for digital silence.
const FLUX_WINDOW = 1024; // Samples. The flux uses a short window, for a precise onset time.
const FLUX_FLOOR = 4; // Log amplitude is log(1 + a / (FLUX_FLOOR * floor)): bins near the noise floor give almost no flux.
const FLUX_FRAMES = 32; // Frames in the moving median of the flux (about 0.35 s).
const FLUX_MARGIN = 0.15; // Mean log rise per bin over the moving median that makes an onset.
const MIN_GAP = 0.04; // Seconds. At most one onset in this time.
const HOLD = 0.06; // Seconds. The events of an onset wait this long, for a later onset that hears the same string better.
const ONSET_LAG = 0.5; // Hops. The flux peaks in the frame where the attack enters: the attack is about this far before the frame end.
const RISE = 0.017; // Seconds. The rise compares the frames centred this far before and after the attack.
const SPREAD = 0.2; // A heard string has this part of its salience out of the harmonics of any one higher string.
                    // Else its rise can come from that higher string alone (an octave, a fifth, a twelfth).
const SMOOTH = 3; // A heard string explains, at its harmonic m, up to SMOOTH times the largest of its harmonics m - 2 to m + 2.
                  // A higher string that is not expected keeps there at most SMOOTH times its own largest part at m - 2 to m + 2.
const SMOOTH_EXPECTED = 0.3; // The same, when the higher string is expected: it needs less evidence.
const RELATIVE = 0.35; // A reported string has at least this part of the largest salience of the onset.
export const WEAK = 50; // A string heard under the level of its kind, with a salience this many times the noise floor,
                        // is given as a weak event: for a display (the membrane), never for the score. Option weak.
const RELATIVE_EXPECTED = 0.2; // The same for an expected string: in a chord, one string is often much softer.
const EXPECTED = 0.002; // Lowest level of an expected string (about -54 dB).
const UNEXPECTED = 0.02; // Lowest level of a string that is not expected (about -34 dB).
const NOISE = 20; // Lowest salience of a heard string, as a multiple of the noise floor.
const CLEAR = 300; // When no string is expected (free play), a string this far over the noise floor (salience) is
                   // reported under UNEXPECTED too: a low-cost microphone gives plucks of -45 to -25 dB.
const LOUD = 0.1; // Level of a strong pluck (about -20 dB): strength 1.

const hz = (p) => 440 * 2 ** ((p - 69) / 12);
const cents = (f, g) => 1200 * Math.log2(f / g);

// In-place radix 2 FFT of size n (a power of 2). Returns fft(re, im).
function makeFft(n) {
  const bits = Math.log2(n);
  if (!Number.isInteger(bits)) throw new Error('window must be a power of 2');
  const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
  for (let t = 0; t < n / 2; t++) { cos[t] = Math.cos((2 * Math.PI * t) / n); sin[t] = Math.sin((2 * Math.PI * t) / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, t = 0; j < half; j++, t += step) {
          const a = i + j, b = a + half;
          const xr = re[b] * cos[t] + im[b] * sin[t], xi = im[b] * cos[t] - re[b] * sin[t];
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  };
}

// pitches[i]: pitch of string i (MIDI number with a fraction). Feed the microphone samples to push().
// weak: the WEAK level of this hearing, as a multiple of the noise floor (lower: weak events for softer strings).
export function createHearing({ sampleRate, pitches, window = 4096, hop = 512, weak = WEAK }) {
  const binHz = sampleRate / window;
  const tools = (n) => ({ fft: makeFft(n), re: new Float64Array(n), im: new Float64Array(n),
    hann: Float64Array.from({ length: n }, (_, j) => 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / n)) });
  const long = tools(window), short = tools(FLUX_WINDOW);
  const freqs = pitches.map(hz);
  const order = freqs.map((_, i) => i).sort((a, b) => freqs[a] - freqs[b]); // Lowest string first.
  // covers[i]: for each higher string with one of its harmonics 1 to 3 on the harmonics 1 to 4 of string i,
  // the bit mask of these harmonics of string i.
  const near = (f, g) => Math.abs(cents(f, g)) <= TOLERANCE;
  // Tolerance of each string when it is expected: wide, but not into the nearest other string.
  const wide = freqs.map((f, i) => {
    const nearest = Math.min(Infinity, ...freqs.filter((_, j) => j !== i).map((g) => Math.abs(cents(f, g))));
    return Math.max(TOLERANCE, Math.min(TOLERANCE_EXPECTED, NEIGHBOUR * nearest));
  });
  const covers = freqs.map((f) => freqs.filter((g) => g > f)
    .map((g) => WEIGHTS.reduce((mask, _, j) => ([1, 2, 3].some((k) => near((j + 1) * f, k * g)) ? mask | (1 << j) : mask), 0))
    .filter((mask) => mask));
  const top = 4 * Math.max(...freqs) * 2 ** (TOLERANCE / 1200); // Highest frequency in use: harmonic 4 of the highest string.
  const kMin = Math.max(1, Math.floor((Math.min(...freqs) * 2 ** (-TOLERANCE / 1200)) / binHz) - 1);
  const kMax = Math.min(window / 2 - 2, Math.ceil(top / binHz) + 1);
  const gap = Math.floor((MIN_GAP * sampleRate) / hop); // MIN_GAP in frames, on the hop grid.
  // Frames from the onset frame to the frames centred RISE before and after the attack.
  const centre = window / 2 / hop - ONSET_LAG, span = (RISE * sampleRate) / hop;
  const toBefore = Math.round(centre - span), toAfter = Math.round(centre + span);
  const keep = toAfter - toBefore + 2; // Frames in memory: enough for the frame before the attack.
  const holdFrames = Math.ceil((HOLD * sampleRate) / hop);
  const first = window / hop; // First frame with a full window and a full frame before it.
  const sMin = Math.floor((kMin * FLUX_WINDOW) / window), sMax = Math.ceil((kMax * FLUX_WINDOW) / window); // Band in the short window.
  const shortNow = new Float32Array(sMax + 1), shortPrev = new Float32Array(sMax + 1), sorted = new Float32Array(kMax - kMin + 1);
  const rise = new Float32Array(kMax + 2), samples = new Float32Array(window);
  const spectra = Array.from({ length: keep }, () => new Float32Array(kMax + 2));
  let write = 0, total = 0, frame = -1, expected = new Set(), fluxes = [], floors = [], lastOnset = -Infinity, pending = [], held = [];

  // Largest local maximum of rise near f (within tol cents, after interpolation), or 0.
  function peak(f, tol) {
    const lo = (f * 2 ** (-tol / 1200)) / binHz, hi = (f * 2 ** (tol / 1200)) / binHz;
    let best = 0;
    for (let k = Math.max(1, Math.floor(lo)); k <= Math.min(kMax, Math.ceil(hi)); k++) {
      const a = rise[k - 1], b = rise[k], c = rise[k + 1];
      if (b <= 0 || b < a || b <= c) continue;
      const d = a - 2 * b + c, p = d < 0 ? (0.5 * (a - c)) / d : 0;
      if (k + p >= lo && k + p <= hi) best = Math.max(best, b - 0.25 * (a - c) * p);
    }
    return best;
  }

  // Strings that start at this onset, from the frames before and after it.
  function analyse(before, after, floor, time) {
    for (let k = 0; k <= kMax + 1; k++) rise[k] = Math.max(0, after[k] - before[k]);
    const explained = []; // [frequency, rise, largest of the 4 neighbours] for each harmonic of a lower heard string.
    const heard = [];
    for (const i of order) {
      const f = freqs[i], smooth = expected.has(i) ? SMOOTH_EXPECTED : SMOOTH, tol = expected.has(i) ? wide[i] : TOLERANCE;
      const raw = [0], own = [0]; // raw[m]: rise at harmonic m. own[m]: the part that no lower heard string explains.
      const shared = []; // Harmonics on a harmonic of a lower heard string.
      for (let m = 1; m * f <= top; m++) {
        raw.push(peak(m * f, tol));
        const e = explained.reduce((s, [fe, r, n]) => (near(fe, m * f) ? s + Math.min(r, smooth * n) : s), 0);
        own.push(Math.max(0, raw[m] - e));
        if (e > 0) shared.push(m);
      }
      raw.push(0, 0);
      own.push(0, 0);
      // A lower string with one very strong harmonic leaves a part of it unexplained. A string that is not expected
      // keeps, at a shared harmonic, at most SMOOTH times the largest own part of its harmonics m - 2 to m + 2.
      if (!expected.has(i)) {
        const cap = shared.map((m) => SMOOTH * Math.max(own[m - 2] ?? 0, own[m - 1], own[m + 1], own[m + 2]));
        shared.forEach((m, j) => { own[m] = Math.min(own[m], cap[j]); });
      }
      const level = Math.hypot(...raw); // Amplitude of the whole rise at the harmonics of the string.
      const salience = WEIGHTS.reduce((s, w, j) => s + w * own[j + 1], 0);
      const outside = (mask) => WEIGHTS.reduce((s, w, j) => (mask & (1 << j) ? s : s + w * own[j + 1]), 0);
      if (salience < NOISE * floor || covers[i].some((mask) => outside(mask) < SPREAD * salience)) continue;
      // The string is heard. It explains its harmonics, but it is reported only over the level of its kind.
      const report = expected.has(i) ? level >= EXPECTED : level >= UNEXPECTED || (!expected.size && salience >= CLEAR * floor);
      heard.push({ string: i, salience, level, report });
      for (let m = 2; m < raw.length - 2; m++) explained.push([m * f, raw[m], Math.max(raw[m - 2], raw[m - 1], raw[m + 1], raw[m + 2])]);
    }
    const most = Math.max(0, ...heard.map((s) => s.salience));
    const event = (s, weak) => ({ string: s.string, time, strength: Math.min(1, s.level / LOUD), salience: s.salience, ...(weak && { weak }) });
    return [
      ...heard.filter((s) => s.report && s.salience >= (expected.has(s.string) ? RELATIVE_EXPECTED : RELATIVE) * most).map((s) => event(s, false)),
      ...heard.filter((s) => !s.report && s.salience >= weak * floor && s.salience >= RELATIVE * most).map((s) => event(s, true)),
    ];
  }

  // Amplitudes of the last n samples (Hann window) into out, from bin 0 to out.length - 1.
  function spectrum(n, out) {
    const { fft, re, im, hann } = n === window ? long : short;
    for (let j = 0; j < n; j++) { re[j] = samples[(write + window - n + j) % window] * hann[j]; im[j] = 0; }
    fft(re, im);
    for (let k = 0; k < out.length; k++) out[k] = (Math.hypot(re[k], im[k]) * 4) / n; // A sine of amplitude a gives a.
  }

  // One frame of the last window samples. Returns the events found.
  function analyseFrame() {
    frame++;
    const mag = spectra[frame % keep];
    spectrum(window, mag);
    shortPrev.set(shortNow);
    spectrum(FLUX_WINDOW, shortNow);
    if (frame < first) return []; // The window and the frame before it are not full of samples yet.
    sorted.set(mag.subarray(kMin, kMax + 1));
    sorted.sort();
    floors.push(sorted[Math.floor(FLOOR_PERCENTILE * sorted.length)]);
    if (floors.length > FLUX_FRAMES) floors.shift();
    const floor = Math.max(MIN_FLOOR, Math.min(...floors)); // The noise alone: a loud pluck does not raise it.

    // Flux: mean positive rise of the log amplitude in the short window, from the previous frame.
    // White noise in a window 4 times shorter has a floor 2 times higher.
    const g = 1 / (FLUX_FLOOR * floor * Math.sqrt(window / FLUX_WINDOW));
    let flux = 0;
    for (let k = sMin; k <= sMax; k++) flux += Math.max(0, Math.log((1 + shortNow[k] * g) / (1 + shortPrev[k] * g)));
    fluxes.push(flux / (sMax - sMin + 1));
    if (fluxes.length > FLUX_FRAMES + 2) fluxes.shift();

    // The previous frame is an onset when its flux is a local peak over the moving median plus a margin.
    const n = fluxes.length;
    if (n >= 3) {
      const [a, b, c] = fluxes.slice(-3), median = fluxes.slice(0, -2).sort((x, y) => x - y)[Math.floor((n - 2) / 2)];
      if (b >= a && b > c && b > median + FLUX_MARGIN && frame - 1 - lastOnset >= gap) {
        lastOnset = frame - 1;
        // The end of frame f is sample (f + 1) * hop.
        pending.push({ time: Math.max(0, ((frame - ONSET_LAG) * hop) / sampleRate), before: frame - 1 + toBefore, after: frame - 1 + toAfter });
      }
    }

    while (pending.length && pending[0].after <= frame) {
      const o = pending.shift();
      // A string found at two onsets less than HOLD apart is one pluck: keep it where it rises most.
      // Weak events take no part in this: they never remove a reported string.
      const found = analyse(spectra[o.before % keep], spectra[o.after % keep], floor, o.time).filter((e) => {
        if (e.weak) return true;
        for (const h of held) {
          const twin = o.time - h.time < HOLD && h.events.find((d) => !d.weak && d.string === e.string);
          if (twin && twin.salience >= e.salience) return false;
          if (twin) h.events.splice(h.events.indexOf(twin), 1);
        }
        return true;
      });
      held.push({ time: o.time, due: frame + holdFrames, events: found });
    }
    const events = [];
    while (held.length && held[0].due <= frame) events.push(...held.shift().events.map(({ salience, ...e }) => e));
    return events;
  }

  return {
    // block: a Float32Array of any size. Returns the events [{ string, time, strength, weak }],
    // time in seconds from the first sample, strength 0 to 1. weak: true for a string heard under the level of
    // its kind (over weak), to show only; absent for a reported string.
    push(block) {
      const events = [];
      for (let j = 0; j < block.length; j++) {
        samples[write] = block[j];
        write = (write + 1) % window;
        if (++total % hop === 0) events.push(...analyseFrame());
      }
      return events;
    },
    // strings: the indices of the strings that the app waits for. They need less level and less evidence. [] for none.
    expect(strings) { expected = new Set(strings); },
    // Forget the onsets in progress, the events not yet given and the flux history.
    // The samples stay, so that a sound that still rings is not a new onset. The time goes on.
    reset() {
      fluxes = [];
      pending = [];
      held = [];
      lastOnset = frame;
    },
  };
}
