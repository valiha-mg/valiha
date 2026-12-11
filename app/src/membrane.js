// Membrane: an elastic layer around the ring. A string that sounds pushes it out at its angle, in the colour of
// its note. A tap falls by itself. A string heard on the microphone falls with its real sound.
const NS = 'http://www.w3.org/2000/svg';
const CX = 300, CY = 300;
export const REST = 222, RISE = 44; // Rest radius, and the rise of a bump at strength 1.
export const ATTACK = 0.04; // s. Time to the top of a bump.
const TAU = 0.45; // s. Decay of a tap: under 5 % after 1.5 s, close to the sound of the app.
const UP = 0.02, DOWN = 0.15; // s. Smoothing of a height that follows the microphone.
const STALE = 0.25; // s. With no microphone block for this long, the height falls to 0.
export const END = 0.04; // A bump goes when its level is under this, after the attack.
const SIZE = 4096; // Samples kept for the microphone measure.
const BASE_POINTS = 160, LOBE_POINTS = 48;

// Rainbow along the circle of fifths: a fifth gives neighbour colours, a third gives far colours.
const TOKEN = ['do', 'do', 're', 're', 'mi', 'fa', 'fa', 'sol', 'sol', 'la', 'la', 'si'];
// The token of a MIDI note, and its colour. A sharp takes the colour of its letter name.
export const noteToken = (midi) => TOKEN[midi % 12];
export const noteColor = (midi) => `var(--note-${noteToken(midi)})`;

// Half width of a bump in degrees: the bump is 0 from this distance, just past the neighbour string.
export const reach = (n) => 1.25 * 360 / n;
// Bump profile at d degrees from the string (any sign, any turn), for a valiha of n strings: 1 at the string,
// 0 from reach(n). A petal or a flame: a narrow base and a peak, with a tip a little round ((1 - x^1.3)^2.2).
export function bell(d, n) {
  const w = reach(n), x = Math.abs(((d % 360) + 540) % 360 - 180);
  return x >= w ? 0 : (1 - (x / w) ** 1.3) ** 2.2;
}

// Height of a bump for a strength s (0 to 1, linear). A log scale, and any heard string rises at least 0.5:
// a low-cost microphone gives strengths of 0.01 to 0.6 (hear.js), which a linear scale shows as almost flat.
export const lift = (s) => (s > 0 ? 0.5 + 0.5 * Math.min(1, Math.max(0, 1 + Math.log10(s) / 2)) : 0);

// Attack: up in ATTACK seconds to 1.4 (a strong elastic overshoot, so that the start is easy to see), then
// back to 1 in about 0.3 s.
export const attack = (t) => (t < ATTACK ? 1.4 * (1 - (1 - Math.max(0, t) / ATTACK) ** 3) : 1 + 0.4 * Math.exp(-(t - ATTACK) / 0.1));
// Level of a tap t seconds after its start, 0 to about 1.
export const tapLevel = (t) => attack(t) * Math.exp(-t / TAU);

// Amplitude of the frequency f (Hz) in the samples (Goertzel at the exact frequency, rectangular window).
export function goertzel(x, f, sampleRate) {
  const c = 2 * Math.cos((2 * Math.PI * f) / sampleRate);
  let s1 = 0, s2 = 0;
  for (let k = 0; k < x.length; k++) { const s = x[k] + c * s1 - s2; s2 = s1; s1 = s; }
  return (2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2))) / x.length;
}

const pt = (r, a) => `${(CX + r * Math.sin(a * Math.PI / 180)).toFixed(1)},${(CY - r * Math.cos(a * Math.PI / 180)).toFixed(1)}`;

// svg: the ring (ring.js), made again by createRing, so make the membrane again after it.
// The layer goes under the hands and the strings. clock: a function that gives the time in seconds. With it the layer
// draws only on draw() (the video of a take, recvideo.js); else on its own frames, with performance.now().
export function createMembrane(svg, tuning, clock = null) {
  const n = tuning.strings.length, w = reach(n);
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'membrane');
  g.setAttribute('aria-hidden', 'true');
  svg.insertBefore(g, svg.querySelector('g.rot'));
  const base = document.createElementNS(NS, 'path');
  base.setAttribute('class', 'base');
  g.append(base);

  // bumps: string index -> { s: strength, t0: start (s), from: height at the start, follow, level, target, ref, at }.
  const bumps = new Map(), paths = new Map();
  const buf = new Float32Array(SIZE);
  let raf = 0, last = 0;
  const now = clock ?? (() => performance.now() / 1000);

  const levelOf = (b, t) => (b.follow ? b.level : Math.exp(-(t - b.t0) / TAU));
  const heightOf = (b, t) => b.from + (b.s * levelOf(b, t) - b.from) * attack(t - b.t0);
  // Vibration of a sounding bump, 6 to 9 Hz, stronger while the string is loud: the height ripples (12 %, with a
  // small wave along the lobe) and the tip sways sideways (up to 0.15 string spacing).
  const hz = (i) => 6 + (i * 0.37 % 1) * 3;
  const wobble = (i, b, t, d) => 1 + 0.12 * levelOf(b, t) * Math.sin(2 * Math.PI * (hz(i) * (t - b.t0) + d / w));
  const sway = (i, b, t) => 0.15 * (360 / n) * levelOf(b, t) * Math.sin(2 * Math.PI * hz(i) * 0.5 * (t - b.t0));

  function frame(ts) {
    const t = ts / 1000, dt = Math.min(0.05, t - last);
    last = t;
    const live = [];
    for (const [i, b] of bumps) {
      if (b.follow) {
        const target = t - b.at > STALE ? 0 : b.target;
        b.level += (target - b.level) * (1 - Math.exp(-dt / (target > b.level ? UP : DOWN)));
      }
      if (t - b.t0 > ATTACK && levelOf(b, t) < END) {
        bumps.delete(i);
        paths.get(i).remove();
        paths.delete(i);
      } else live.push([i, b, heightOf(b, t), tuning.strings[i].angle]);
    }
    const r = (a) => REST + RISE * live.reduce((sum, [i, b, h, sa]) => sum + h * bell(a - sa - sway(i, b, t), n) * wobble(i, b, t, a - sa), 0);
    base.setAttribute('d', `M${Array.from({ length: BASE_POINTS }, (_, k) => pt(r((360 * k) / BASE_POINTS), (360 * k) / BASE_POINTS)).join('L')}Z`);
    for (const [i, b, h, sa] of live) {
      const out = [], back = [];
      for (let k = 0; k <= LOBE_POINTS; k++) {
        const d = -w + (2 * w * k) / LOBE_POINTS;
        out.push(pt(REST + RISE * h * bell(d - sway(i, b, t), n) * wobble(i, b, t, d), sa + d));
        back.unshift(pt(REST, sa + d));
      }
      paths.get(i).setAttribute('d', `M${out.join('L')}L${back.join('L')}Z`);
    }
    raf = bumps.size && !clock ? requestAnimationFrame(frame) : 0;
  }
  frame(now() * 1000); // The base line at rest.

  return {
    // String i sounds, strength 0 to 1. follow: the microphone heard it, so its height follows samples().
    pluck(i, strength, follow = false) {
      const t = now(), old = bumps.get(i);
      if (!paths.has(i)) {
        const p = document.createElementNS(NS, 'path');
        const col = noteColor(tuning.strings[i].midi);
        p.setAttribute('fill', col);
        p.setAttribute('stroke', col);
        g.append(p);
        paths.set(i, p);
      }
      bumps.set(i, { s: lift(strength), t0: t, from: old ? heightOf(old, t) : 0, follow, level: 1, target: 1, ref: 0, at: t });
      if (!raf && !clock) { last = t; raf = requestAnimationFrame(frame); }
    },
    // One block of the microphone, after its gain. The height of a heard string is its amplitude now
    // (harmonics 1 and 2) over its top amplitude since the pluck.
    samples(block, sampleRate) {
      const x = block.length >= SIZE ? block.subarray(block.length - SIZE) : block;
      buf.copyWithin(0, x.length);
      buf.set(x, SIZE - x.length);
      for (const [i, b] of bumps) {
        if (!b.follow) continue;
        const f = 440 * 2 ** ((tuning.strings[i].pitch - 69) / 12);
        const a = goertzel(buf, f, sampleRate) + goertzel(buf, 2 * f, sampleRate);
        b.ref = Math.max(b.ref, a);
        b.target = b.ref > 0 ? a / b.ref : 0;
        b.at = now();
      }
    },
    // One frame at the time of the clock (only with a clock).
    draw: () => frame(now() * 1000),
  };
}
