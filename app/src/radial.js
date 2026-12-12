// Radial lanes: the arrival modes 'out' and 'in' (setting `arrival`). One thin lane per string on the ring, from the
// string point to the outside of the ring ('out') or from the centre to the string point ('in'). A note moves along
// the lane of its string and touches the string point when it is time to play it, with the same lead time as the
// lanes view (FALL). Canvas over the ring svg, no pointer events. C holds the colour tokens of the ring (theme).
// Three layers:
// 1. Depth (always): a note is a sharp orb of plasma with a hot core and no outline. It moves with a perspective
//    (depth), so its speed, size and alpha change along the lane: far to near in 'in', near to far in 'out'.
//    A waited note breathes.
// 2. Electric trail (effects only): the path of the note, each point at its own depth (no zoom): a body in the
//    colour of the note, a white core and white arcs of lightning that crackle. A blur of the canvas gives a glow.
//    The trail stops before the next note on the same string.
// 3. Target and approach circles (always): a thin target circle is on the string point, and an approach circle closes
//    on it. The two circles are one when it is time to play. A hit gives a flash, a shock wave and small electric
//    bolts, a miss breaks the circle and gives smoke (effects only). They go away from the lanes, and they are shorter
//    when a note comes soon after on the same or a neighbour string.
// Per hand only the next note to play (and its chord) is live: the other notes wait smaller and paler, with no trail
// and no approach circle. A milestone of the series gives a storm of light and bolts around the ring.
import { FALL, GHOST } from './lanes.js';
import { noteToken } from './membrane.js';
import { CHORD } from './score.js';

// Units of the viewBox of ring.js (600 x 600, centre 300, 300).
const DOT = 216, DOT_R = 8; // Radius of the string points, and the radius of one point.
const OUT = 340, IN = 94; // Far end of a lane: outside the ring, or the edge of the centre disc.
const NAME = 156; // Radius of the note names inside the ring: a note that crosses them gets lighter.
const EXT = 350; // Half the size of the canvas.
const LEN = 22, WIDTH = 12; // Length and width of a note at scale 1.
const K_IN = DOT / IN - 1, K_OUT = 1 - DOT / OUT; // Depth of a lane: z goes from 1 to DOT / IN, or to DOT / OUT.
const PAST = 0.25, SMOKE = 0.35; // Song seconds a late note takes to fade after the string point; seconds of the smoke of a miss.
const RING_MAX = 34, TARGET = 14; // Radius of an approach circle when it starts, and of the target circle.
const HIT = { perfect: { dur: 0.45, flash: 2.5, embers: 5 }, good: { dur: 0.3, flash: 2, embers: 3 } }; // Hit effects.
const DENSE = 0.45; // Song seconds: a note this soon after a hit, on the same or a neighbour string, makes the hit short.
const LIVE_EASE = 0.15; // Seconds of the change from a queued note to a live note.
const STORM = 0.9; // Seconds of the milestone storm.
const MISS = 0.5; // Seconds of the miss effect, the longest effect.
const FADE = 0.15; // Seconds a hit note stays on the string point.
const GONE = 0.35; // Song seconds the approach circle of a late note stays closed on the string point, then it is gone.
const LATE = 1.5; // Song seconds after its time when a note and its effects are no longer drawn.

// One size watcher per canvas: the app makes the radial lanes again when the valiha changes.
// The canvas is centred on the ring, wherever the layout puts the svg. The box of the canvas gets the centre of the
// ring (--cx, --cy, in px) and the size of one viewBox unit (--u, px), for the count-in at the centre of the ring.
const fitted = new WeakMap();
function fit(canvas, svg) {
  if (fitted.has(canvas)) return fitted.get(canvas);
  const box = canvas.parentElement, o = { ctx: canvas.getContext('2d'), size: 0 };
  fitted.set(canvas, o);
  const place = () => {
    const b = box.getBoundingClientRect(), r = svg.getBoundingClientRect(), d = devicePixelRatio || 1;
    const u = Math.min(r.width, r.height) / 600, x = r.left - b.left + r.width / 2, y = r.top - b.top + r.height / 2;
    o.size = 2 * EXT * u;
    Object.assign(canvas.style, { left: `${x - o.size / 2}px`, top: `${y - o.size / 2}px`, width: `${o.size}px`, height: `${o.size}px` });
    canvas.width = canvas.height = Math.round(o.size * d);
    o.ctx.setTransform(d, 0, 0, d, 0, 0);
    box.style.setProperty('--cx', `${x}px`);
    box.style.setProperty('--cy', `${y}px`);
    box.style.setProperty('--u', `${u}px`);
  };
  const watch = new ResizeObserver(place);
  watch.observe(svg);
  watch.observe(box);
  return o;
}

// The same colour at alpha 0, so that a gradient fades without a dark edge.
const clear = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? `${c}00` : 'transparent');
const clamp = (x) => Math.min(1, Math.max(0, x));
// Channels of a #rrggbb colour (grey if the colour has another format).
export const rgb = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c.slice(1).match(/../g).map((h) => parseInt(h, 16)) : [128, 128, 128]);
// A colour at alpha a, mixed with white by m (0: the colour, 1: white): the hot core of the plasma.
export const rgba = (c, a = 1, m = 0) => `rgba(${rgb(c).map((v) => Math.round(v + (255 - v) * m)).join(', ')}, ${a})`;
// Stable value from 0 to 1 for a seed: the same note gets the same variation on each frame.
export const hash = (x) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Soft sprite of a colour: a 64 x 64 px disc that fades to alpha 0 at its edge. Made on first use, one per colour.
// rgb, rgba, hash and soft are also used by the studio roll (studio-roll.js).
const sprites = new Map();
export function soft(colour) {
  let s = sprites.get(colour);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = s.height = 64;
  const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32), [r, gr, b] = rgb(colour);
  for (const [at, a] of [[0, 1], [0.3, 0.85], [0.6, 0.35], [1, 0]]) g.addColorStop(at, `rgba(${r}, ${gr}, ${b}, ${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  sprites.set(colour, s);
  return s;
}

// Depth of a note in a tunnel seen from its end: the centre of the ring is far, the outside of the ring is near.
// The two modes use the same tunnel. p: 0 on the string point, 1 when the note comes into view, below 0 after the
// string point (a note that is not hit goes on). out: true for the mode 'out'. The note moves at a constant speed in
// depth z (1 on the string point), and its radius on the screen is DOT / z: it moves faster when it is near.
// Returns r: radius on the screen (units), k: scale of the note (proportional to r, 1.4 on the string point),
// a: alpha (0.5 at the centre disc and at the outside of the ring, 1 on the string point).
export function depth(p, out) {
  const z = Math.max(0.4, out ? 1 - K_OUT * p : 1 + K_IN * p), r = DOT / z;
  const a = r < DOT ? 0.5 + 0.5 * clamp((r - IN) / (DOT - IN)) : 1 - 0.5 * clamp((r - DOT) / (OUT - DOT));
  return { r, k: (1.4 * r) / DOT, a };
}


// A smooth line through the points [x, y] (px): curves through the middle of each segment.
function smooth(ctx, pts) {
  ctx.beginPath(); ctx.moveTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  ctx.lineTo(...pts.at(-1)); ctx.stroke();
}
// A small electric bolt on ctx from (x, y) px in direction dir (radians, 0 is up, clockwise), from ra to rb units of
// u px, in segs segments. seed: the shape. The line width of ctx, the colour, a glow of 6 units in the colour.
export function bolt(ctx, u, x, y, dir, ra, rb, segs, seed, colour) {
  const sx = Math.sin(dir), sy = -Math.cos(dir), pts = [];
  for (let j = 0; j <= segs; j++) {
    const r = ra + ((rb - ra) * j) / segs, w = j && j < segs ? (hash(seed + j) - 0.5) * 8 : 0;
    pts.push([x + (r * sx - w * sy) * u, y + (r * sy + w * sx) * u]);
  }
  ctx.strokeStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 6 * u;
  smooth(ctx, pts);
  ctx.shadowBlur = 0;
}

// The hit animation of a syllable of the lyrics, age seconds after its start (the band over the ring in app.js, and the
// video of a take in recvideo.js: the same numbers on both). Returns { scale, glow, jolt, spark }. scale: from 1 up to
// ZAP_TOP in ZAP_PEAK s, then back to ZAP_REST (its size, so a played syllable keeps the space to
// the next word) at ZAP s. glow: 0 to 1 at the peak, then down to 0 at
// ZAP s. jolt: [dx, dy], each -1, 0 or 1 (about 1 px on the screen), new 16 times per second for SPARK s (it
// crackles), then [0, 0]. spark: the progress of the bolts (sparks), 0 to 1 during SPARK s, then -1. seed: the shake of
// this syllable.
export const ZAP = 0.48, ZAP_PEAK = 0.08, ZAP_TOP = 1.35, ZAP_REST = 1, SPARK = 0.25;
export function zapAt(age, seed = 0) {
  if (!(age < ZAP)) return { scale: ZAP_REST, glow: 0, jolt: [0, 0], spark: -1 };
  const a = Math.max(0, age), up = a < ZAP_PEAK, q = up ? a / ZAP_PEAK : (a - ZAP_PEAK) / (ZAP - ZAP_PEAK);
  const ease = 1 - (1 - q) ** 2, k = Math.floor(a * 16);
  const shake = (j) => Math.max(-1, Math.min(1, Math.round((hash(seed * 7 + k * 3 + j) - 0.5) * 2.4)));
  return {
    scale: up ? 1 + (ZAP_TOP - 1) * ease : ZAP_TOP - (ZAP_TOP - ZAP_REST) * ease,
    glow: up ? q : (1 - q) ** 2,
    jolt: a < SPARK ? [shake(0), shake(1)] : [0, 0],
    spark: a < SPARK ? a / SPARK : -1,
  };
}
// The bolts of the hit animation of a syllable on ctx: 3 to 5 small electric bolts jump out of the box of the syllable
// (centre x, y, size w x h px) and fade, in the colour of its note (#rrggbb) with a white core. q: spark of zapAt.
// dark: the dark theme, the bolts add their light. seed: the number and the shape of the bolts.
export function sparks(ctx, x, y, w, h, colour, q, seed, dark) {
  if (!(q >= 0 && q < 1)) return;
  const u = h / 24, n = 3 + Math.floor(hash(seed) * 3), flick = Math.floor(q * SPARK * 16) * 101;
  ctx.save();
  ctx.globalAlpha = 1 - q;
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const g = seed * 13 + i, dir = (2 * Math.PI * (i + 0.7 * hash(g))) / n;
    const d = 16 * (0.6 + 0.4 * hash(g + 1)) * (1 - (1 - q) ** 2), l = 8 * (1 - q);
    const x0 = x + (Math.sin(dir) * w) / 2, y0 = y - (Math.cos(dir) * h) / 2; // On the edge of the box.
    for (const [lw, c] of [[1.6, colour], [0.6, rgba(colour, 1, 0.9)]]) {
      ctx.lineWidth = lw * u;
      bolt(ctx, u, x0, y0, dir, Math.max(0, d - l), d, 3, g + flick, c);
    }
  }
  ctx.restore();
}

// The live notes at song time t: per hand (S[note.string].hand), the first note that is not a ghost and not graded,
// at most GONE song seconds late, and the notes of the same hand at most CHORD seconds after it (its chord).
// notes: sorted by time. gradeOf: as in draw. Returns a Set of note ids.
export function liveNotes(notes, t, gradeOf, S) {
  const first = {}, live = new Set();
  for (const n of notes) {
    if (n.time - t > FALL) break;
    if (n.ghost || n.time - t < -GONE || gradeOf(n.id)) continue;
    const h = S[n.string].hand;
    first[h] ??= n.time;
    if (n.time - first[h] <= CHORD) live.add(n.id);
  }
  return live;
}

// The milestone of the series crossed from before to after: 10, 25, 50, 100, then each 100. 0 if none.
export function isMilestone(before, after) {
  let m = 0;
  for (const x of [10, 25, 50]) if (before < x && x <= after) m = x;
  const h = Math.floor(after / 100) * 100;
  return h >= 100 && before < h ? h : m;
}

// reduce: true when the system asks for reduced motion (no fade of the hit notes, no fade of the lanes, no effects).
// size: px. With it the canvas gets this fixed size and no place on the screen (the video of a take, recvideo.js).
export function createRadial(canvas, svg, tuning, C, reduce, size = 0) {
  if (size) canvas.width = canvas.height = size;
  const F = size ? { ctx: canvas.getContext('2d'), size } : fit(canvas, svg), S = tuning.strings;
  const dim = { left: 1, right: 1 }; // Alpha of the lanes of each hand, eased to its target.
  const hitAt = new WeakMap(); // note -> frame time of its first frame as a hit, for its fade and its effect
  const missAt = new WeakMap(); // note -> frame time of its first frame as a miss, for its effect
  const lit = new WeakMap(); // note -> live factor of a note that is not graded: 0 queued, 1 live, eased
  // Neighbours of each string in angle order around the ring: [itself, the one before, the one after].
  const order = S.map((s, i) => i).sort((i, j) => ((S[i].angle + 360) % 360) - ((S[j].angle + 360) % 360));
  const near = S.map((s, i) => { const k = order.indexOf(i), N = S.length; return [i, order[(k + N - 1) % N], order[(k + 1) % N]]; });
  let storm = null; // The milestone storm: { n, at } (series count, frame time of its start).
  // Glow: two small canvases for the blur. ok: false when the browser has no canvas filter (then no glow).
  // Made here, not at the load of the module: the tests import the module in Node.
  const G = { s1: document.createElement('canvas'), s2: document.createElement('canvas') };
  G.ok = typeof G.s2.getContext('2d')?.filter === 'string';
  let last = 0;

  return {
    // A milestone of the series: n (10, 25, 50, 100, then each 100), now: frame seconds. draw shows a storm of
    // STORM s, larger for a larger n. Nothing with reduced motion or with the effects off.
    milestone(n, now) { if (!reduce) storm = { n, at: now }; },
    // t: song time. notes: sorted by time, ghost notes included (note.ghost: pale orb, no trail, no approach circle,
    // no effect). gradeOf(noteId): 'perfect' | 'good' | 'miss' | null, never called for a ghost note.
    // now: seconds of the frame clock. opts: { mode: 'out' | 'in', waiting: Set(noteId), beat: song seconds of one beat, effects: false to stop the
    // fade of the hit notes, the flame and the hit and miss effects, gradeAt(noteId): the frame clock time of the grade,
    // else the first frame that shows it }.
    draw(t, notes, gradeOf, now, opts) {
      const { size } = F;
      const ctx = F.ctx;
      if (!size) return;
      ctx.clearRect(0, 0, size, size);
      const u = size / (2 * EXT), c = size / 2, out = opts.mode === 'out';
      const at = (r, s) => { const a = (s.angle * Math.PI) / 180; return [c + r * u * Math.sin(a), c - r * u * Math.cos(a)]; };
      // A point at radius r on a lane (sa, ca: sine and cosine of its angle), w units to the side of the lane.
      const P = (r, w, sa, ca) => [c + (r * sa + w * ca) * u, c + (w * sa - r * ca) * u];
      // A soft sprite of colour col at (x, y) px, radius r px.
      const spr = (col, x, y, r) => ctx.drawImage(soft(col), x - r, y - r, 2 * r, 2 * r);
      // Dark theme (light text colour): the flame and the head add their light (plasma).
      const blend = rgb(C.fg).reduce((m, v) => m + v, 0) / 3 > 128 ? 'lighter' : 'source-over';
      // r0: edge of the string point on the side of the lane, r1: far end of the lane.
      const r0 = out ? DOT + DOT_R : DOT - DOT_R, r1 = out ? OUT : IN;
      const fx = !reduce && opts.effects !== false;
      const flick = Math.floor(now * 16) * 101; // The electric arcs change 16 times per second: they crackle.
      const dark = blend === 'lighter';
      const hotOf = (col) => (dark ? rgba(col, 1, 0.7) : col); // Colour of an arc: light in the dark theme.
      const A = Math.min(FALL, opts.beat > 0 ? opts.beat : 0.5); // Song seconds of an approach circle.
      const half = opts.beat > 0 ? opts.beat / 2 : 0.25; // Song seconds of the heat of a flame.

      // The lanes of a hand with no note in the next 2 beats are dimmed.
      const ahead = opts.beat > 0 ? 2 * opts.beat : FALL, soon = { left: false, right: false };
      for (const n of notes) {
        const dt = n.time - t;
        if (dt > ahead) break; // Notes are sorted by time.
        if (dt >= -GONE && !n.ghost && !gradeOf(n.id)) soon[S[n.string].hand] = true;
      }
      const step = reduce || now < last ? 1 : (now - last) / LIVE_EASE; // Change of a live factor in this frame.
      const ease = reduce ? 1 : Math.min(1, (now - last) * 6);
      last = now;
      for (const h of ['left', 'right']) dim[h] += ((soon[h] ? 1 : 0.3) - dim[h]) * ease;

      const lo = Math.min(r0, r1) * u, hi = Math.max(r0, r1) * u, g = ctx.createRadialGradient(c, c, lo, c, c, hi);
      g.addColorStop(0, out ? C.lane : clear(C.lane));
      g.addColorStop(1, out ? clear(C.lane) : C.lane);
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(0.75, 0.8 * u);
      for (const s of S) {
        const [x0, y0] = at(r0, s), [x1, y1] = at(r1, s);
        ctx.globalAlpha = 0.75 * dim[s.hand];
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }

      // Live notes: per hand the next note to play and its chord. A waited note is always live.
      const live = liveNotes(notes, t, gradeOf, S);
      opts.waiting?.forEach((id) => live.add(id));
      const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.stroke(); };
      const side = out ? -1 : 1; // The effects go away from the lanes: to the centre in 'out', to the outside in 'in'.

      // Target and approach circles, and the hit and miss effects on the string points, under the notes.
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i], dt = n.time - t;
        if (dt > FALL) break;
        if (dt < -LATE || n.ghost) continue; // Past the string point: effects run for at most 1 s after the grade.
        const grade = gradeOf(n.id), s = S[n.string], col = C[`note-${noteToken(s.midi)}`];
        if (!grade) { hitAt.delete(n); missAt.delete(n); } // A new run clears the grades.
        else { lit.delete(n); const m = grade === 'miss' ? missAt : hitAt; if (!m.has(n)) m.set(n, opts.gradeAt?.(n.id) ?? now); }
        const a = (s.angle * Math.PI) / 180, sa = Math.sin(a), ca = Math.cos(a), [px, py] = at(DOT, s);
        ctx.strokeStyle = col;
        if (!grade) {
          // Live factor f: 0 for a queued note, 1 for a live note, eased over LIVE_EASE s (at once with reduce).
          const on = live.has(n.id) ? 1 : 0, v = lit.get(n) ?? on, f = v + Math.max(-step, Math.min(step, on - v));
          lit.set(n, f);
          if (!f) continue; // A queued note has no circles.
          // Target circle: thin, fixed on the string point. Approach circle: it closes from RING_MAX to TARGET at
          // dt = 0, so the two circles are one when it is time to play. A late or waited note keeps a closed circle.
          const late = dt < 0 ? clamp(1 + dt / GONE) : 1;
          ctx.globalAlpha = 0.55 * f * late; ctx.lineWidth = 1.2 * u;
          circle(px, py, TARGET * u);
          if (dt > A) continue;
          const q = Math.max(0, dt) / A;
          ctx.globalAlpha = f * (dt < 0 ? late : 0.25 + 0.75 * (1 - q));
          ctx.lineWidth = 2.5 * u;
          circle(px, py, (TARGET + (RING_MAX - TARGET) * q) * u);
          continue;
        }
        if (!fx) continue;
        if (grade === 'miss') {
          const jit = (n.id * 2.399) % (2 * Math.PI); // Stable offset of the shards of this note.
          const q = (now - missAt.get(n)) / MISS;
          if (!(q < 1)) continue;
          // The circle breaks: 6 arcs of 40 degrees move away from the string point.
          ctx.globalAlpha = 1 - q;
          ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5 * u;
          for (let i = 0; i < 6; i++) {
            const th = jit + (i * Math.PI) / 3, d = 14 * q * u;
            ctx.beginPath();
            ctx.arc(px + d * Math.cos(th), py + d * Math.sin(th), TARGET * u, th - Math.PI / 9, th + Math.PI / 9);
            ctx.stroke();
          }
          // Smoke: 3 soft grey sprites grow and go away from the lanes.
          ctx.globalAlpha = 0.3 * (1 - q);
          for (let i = -1; i <= 1; i++) spr(C.muted, ...P(DOT + side * (14 + 4 * i) * q, 5 * i, sa, ca), DOT_R * (1 + 1.5 * q) * u);
          continue;
        }
        let h = HIT[grade];
        // Short form when a note comes less than DENSE song seconds after this one (not in its chord) on the same or
        // a neighbour string: the effect does not hide it.
        for (let j = i + 1; j < notes.length && notes[j].time - n.time < DENSE; j++) {
          const m = notes[j];
          if (m.ghost || m.time - n.time <= CHORD || !near[n.string].includes(m.string)) continue;
          h = { dur: h.dur / 2, flash: h.flash / 2, embers: Math.ceil(h.embers / 2) };
          break;
        }
        const q = (now - hitAt.get(n)) / h.dur;
        if (!(q < 1)) continue;
        // Flash of warm light on the string point, and a sharp shock wave.
        ctx.globalAlpha = 0.7 * (1 - q);
        spr(C.glow, px, py, 1.5 * DOT_R * (1 + (h.flash - 1) * q) * u);
        ctx.globalAlpha = 1 - q; ctx.lineWidth = 2 * (1 - q) * u;
        circle(px, py, DOT_R * (1 + h.flash * q) * u);
        // The approach circle stays closed on the target, shines and fades.
        ctx.globalAlpha = 1 - q; ctx.lineWidth = 3 * u;
        ctx.shadowColor = col; ctx.shadowBlur = 12 * u;
        circle(px, py, TARGET * u);
        ctx.shadowBlur = 0;
        // Sparks: small electric bolts jump from the string point, away from the lanes.
        ctx.globalAlpha = 1 - q; ctx.lineWidth = 1.4 * u;
        ctx.globalCompositeOperation = blend;
        for (let i = 0; i < h.embers; i++) {
          const g = n.id * 13 + i, dir = a + (out ? Math.PI : 0) + (hash(g) - 0.5) * Math.PI * 0.9;
          const d = DOT_R + 50 * (0.6 + 0.4 * hash(g + 1)) * (1 - (1 - q) ** 2), l = 14 * (1 - q);
          bolt(ctx, u, px, py, dir, Math.max(DOT_R, d - l), d, 3, g + flick, i % 2 ? hotOf(col) : col);
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      // Milestone storm: a ring of light grows from the string points over the ring, and small electric bolts jump
      // between neighbour string points all around the ring, in the colours of the strings. More bolts for a larger n.
      const sq = storm && fx ? (now - storm.at) / STORM : -1;
      if (sq >= 0 && sq < 1) {
        const k = Math.min(1, 0.4 + Math.log2(storm.n / 10) / 6); // Strength: 0.4 at 10, 1 from 160.
        ctx.globalAlpha = 0.8 * (1 - sq); ctx.lineWidth = (2 + 4 * k) * (1 - sq) * u;
        ctx.strokeStyle = ctx.shadowColor = C.glow; ctx.shadowBlur = 12 * u;
        circle(c, c, (DOT + (OUT - DOT) * (1 - (1 - sq) ** 2)) * u);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1 - sq; ctx.globalCompositeOperation = blend; ctx.lineJoin = ctx.lineCap = 'round';
        order.forEach((i, j) => {
          const g = storm.n * 7 + j * 13;
          if (hash(g + flick) > k) return; // Each bolt comes and goes 16 times per second.
          const s = S[i], col = C[`note-${noteToken(s.midi)}`], [x0, y0] = at(DOT, s), [x1, y1] = at(DOT, S[order[(j + 1) % order.length]]);
          const d = Math.hypot(x1 - x0, y1 - y0) / u, dir = Math.atan2(x1 - x0, y0 - y1);
          ctx.lineWidth = (1 + k) * u;
          bolt(ctx, u, x0, y0, dir, DOT_R, d - DOT_R, 4, g + flick, col);
          ctx.lineWidth = 0.5 * u;
          bolt(ctx, u, x0, y0, dir, DOT_R, d - DOT_R, 4, g + flick, rgba(col, 1, 0.9));
        });
        ctx.globalCompositeOperation = 'source-over';
      }

      // Notes: an orb of plasma in the colour of the note, with a hot core. A waited note breathes. With the effects,
      // a live note has an electric trail on the side it comes from. A queued note is smaller and paler.
      const disc = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); };
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i], dt = n.time - t;
        if (dt > FALL) break;
        if (dt < -LATE) continue;
        const ghost = n.ghost === true, grade = ghost ? null : gradeOf(n.id), s = S[n.string], col = C[`note-${noteToken(s.midi)}`];
        // A ghost note past its time stays on the string point and fades as a hit note (song seconds here).
        const hit = grade === 'perfect' || grade === 'good' || (ghost && dt < 0);
        let alpha = ghost ? GHOST : 1, smoke = -1; // smoke: 0 to 1 while a missed note turns to smoke.
        if (ghost) {
          if (dt < 0) { if (!fx || -dt >= FADE) continue; alpha *= 1 + dt / FADE; }
        } else if (hit) {
          // A hit note fades on the string point.
          const age = now - hitAt.get(n);
          if (!fx || !(age < FADE)) continue;
          alpha = 1 - age / FADE;
        } else if (grade === 'miss') {
          // A missed note turns to a light smoke where it is (no effects: it is gone).
          const age = now - missAt.get(n);
          if (!fx || !(age < SMOKE)) continue;
          smoke = age / SMOKE;
        } else if (dt < 0) alpha = clamp(1 + dt / PAST); // A late note fades as it goes through the string point.
        // A note that is not hit keeps its speed after its time: it goes through the string point.
        // It goes at most PAST song seconds past the string point: there it has faded, and a miss turns to smoke.
        const { r, k, a: da } = depth(hit ? 0 : Math.min(1, Math.max(-PAST, dt) / FALL), out);
        const a = (s.angle * Math.PI) / 180, sa = Math.sin(a), ca = Math.cos(a);
        const R0 = WIDTH * k * 0.5, f = ghost || grade ? 1 : lit.get(n) ?? 1; // f: live factor (1: live, 0: queued).
        alpha *= da * (0.45 + 0.55 * f);
        if (!out) alpha *= 1 - 0.55 * Math.max(0, 1 - Math.abs(r - NAME) / 16); // Keep the note names readable.
        if (smoke >= 0) {
          // Smoke: soft sprites in the colour of the note and in grey grow, drift on with the note and fade.
          ctx.globalAlpha = alpha * 0.3 * (1 - smoke);
          for (let i = 0; i < 4; i++) {
            const g = n.id * 7 + i, w = (hash(g) - 0.5) * 2 * R0 * (1 + 2 * smoke);
            spr(i % 2 ? C.muted : col, ...P(r + (hash(g + 1) - 0.5) * 2 * R0 * smoke, w, sa, ca), R0 * (1 + 2.5 * smoke) * u);
          }
          continue;
        }
        const trail = fx && !hit && !ghost && f > 0, heat = trail ? f * clamp(1 - dt / half) : 0, wait = opts.waiting?.has(n.id);
        // R: radius of the orb in units, larger with the heat. A waited note breathes, or is larger with no motion.
        const R = R0 * (0.7 + 0.3 * f) * (1 + 0.25 * heat) * (wait ? (fx ? 1 + 0.12 * Math.sin(now * 2 * Math.PI * 1.2) : 1.12) : 1);
        const [hx, hy] = P(r, 0, sa, ca);
        ctx.globalCompositeOperation = blend;
        if (trail) {
          // Electric trail: the path of the note, where it was a little earlier. Each point of the path has its own
          // depth (no zoom), and the trail gets thin to nothing at its tail.
          // Layers: a body in the colour of the note, a white core, and white arcs that crackle.
          let T = FALL * (0.4 + 0.3 * heat); // Song seconds of the trail.
          // The trail stops at 0.7 of the gap to the next note on the same string: two notes on one lane stay two comets.
          for (let j = i + 1; j < notes.length && notes[j].time - n.time < T / 0.7; j++) {
            if (notes[j].string === n.string && !notes[j].ghost) { T = 0.7 * (notes[j].time - n.time); break; }
          }
          const M = 18, path = []; // M: segments.
          for (let j = 0; j <= M; j++) {
            const d = depth(Math.min(1, (dt + (T * j) / M) / FALL), out);
            path.push({ r: d.r, w: WIDTH * d.k * 0.5 * (1 - j / M) ** 1.5, a: d.a * (1 - j / M) ** 1.3 });
          }
          const [tx, ty] = P(path[M].r, 0, sa, ca), span = path[M].r - path[0].r || 1;
          // A gradient along the path: the colour mixed with white by m, alpha a0 times the alpha of each point.
          const along = (m, a0) => {
            const g = ctx.createLinearGradient(hx, hy, tx, ty);
            for (const q of path) g.addColorStop(clamp((q.r - path[0].r) / span), rgba(col, a0 * q.a, m));
            return g;
          };
          // A band along the path, scale times the half width of the path.
          const strip = (scale, fill) => {
            ctx.fillStyle = fill;
            ctx.beginPath();
            path.forEach((q, j) => ctx[j ? 'lineTo' : 'moveTo'](...P(q.r, q.w * scale, sa, ca)));
            for (let j = M; j >= 0; j--) ctx.lineTo(...P(path[j].r, -path[j].w * scale, sa, ca));
            ctx.closePath(); ctx.fill();
          };
          ctx.globalAlpha = alpha * f;
          strip(1, along(0, 0.95));
          strip(0.42, along(0.92, 1));
          // Arcs: 2, or 3 near the time. Each arc is a broken line that wanders to the side of the path (a random walk
          // held to the path at both ends), with one short branch. New 16 times per second. A coloured line under a
          // white line: the white shows on the paper too. The lines get thin to a thread at the tail.
          const arcs = heat > 0.5 ? 3 : 2;
          ctx.lineJoin = ctx.lineCap = 'round';
          // Arc points: one every 7 units of the trail on the screen (3 to 16 segments), so that a short trail far
          // away does not get a tangle of arcs.
          const len = Math.abs(span), segs = Math.max(3, Math.min(16, Math.round(len / 7)));
          const thin = (v) => (1 - v) ** 1.5; // Width along the trail: 1 at the head, 0 at the tail.
          for (let i = 0; i < arcs; i++) {
            const g = n.id * 31 + i * 17 + flick, pts = [];
            let w = 0;
            for (let j = 0; j <= segs; j++) {
              const v = j / segs, qw = path[0].w * (1 - v) ** 1.2, amp = Math.min(9, qw * (1.3 + 1.2 * heat));
              w = j === segs ? 0 : 0.55 * w + (hash(g + j) - 0.5) * 2 * amp * Math.sin(Math.PI * v);
              pts.push(P(path[0].r + span * v, w, sa, ca));
            }
            const b = Math.max(1, Math.floor(hash(g + 50) * segs * 0.4)), out2 = hash(g + 51) < 0.5 ? -1 : 1, br = [pts[b]];
            for (let j = 1; j <= 3; j++) {
              const v = Math.min(1, (b + j * 0.8) / segs), qw = path[0].w * (1 - v) ** 1.2;
              br.push(P(path[0].r + span * v, out2 * qw * (1 + 0.8 * j) + (hash(g + 60 + j) - 0.5) * qw, sa, ca));
            }
            // One stroke per segment, thinner to the tail (0.4 px at least), then the branch.
            const stroke = (style, w0) => {
              ctx.strokeStyle = style;
              for (let j = 1; j <= segs; j++) {
                ctx.lineWidth = Math.max(0.4, w0 * thin((j - 1) / segs));
                ctx.beginPath(); ctx.moveTo(...pts[j - 1]); ctx.lineTo(...pts[j]); ctx.stroke();
              }
              ctx.lineWidth = Math.max(0.4, 0.6 * w0 * thin(b / segs));
              ctx.beginPath(); br.forEach((pt, j) => ctx[j ? 'lineTo' : 'moveTo'](...pt)); ctx.stroke();
            };
            ctx.globalAlpha = alpha * f * (0.7 + 0.3 * hash(g + 99));
            stroke(along(0, 0.9), 0.5 * R * u);
            stroke(along(0.9, 1), 0.16 * R * u);
          }
        }
        // Orb: the colour of the note with a glow, and a hot core.
        ctx.globalAlpha = alpha;
        ctx.shadowColor = col; ctx.shadowBlur = fx && !ghost ? (8 + 14 * heat + (wait ? 8 : 0)) * u : 0;
        ctx.fillStyle = col; disc(hx, hy, R * u);
        ctx.shadowBlur = 0;
        ctx.fillStyle = rgba(col, 1, 0.9); disc(hx, hy, R * 0.6 * u);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      if (fx && G.ok) {
        // Glow: the canvas at a sixth of its size, blurred, then drawn at full size in one pass. Dark theme: the glow
        // adds its light over the notes (bloom). Light theme: a coloured haze under the notes.
        const W = ctx.canvas.width, w = Math.ceil(W / 6), a1 = G.s1.getContext('2d'), a2 = G.s2.getContext('2d');
        if (G.s1.width !== w) G.s1.width = G.s1.height = G.s2.width = G.s2.height = w;
        a1.clearRect(0, 0, w, w); a1.drawImage(ctx.canvas, 0, 0, w, w);
        a2.clearRect(0, 0, w, w); a2.filter = `blur(${Math.max(1.5, W / 400)}px)`;
        a2.drawImage(G.s1, 0, 0);
        if (dark) { a2.globalCompositeOperation = 'lighter'; a2.drawImage(G.s1, 0, 0); a2.globalCompositeOperation = 'source-over'; }
        a2.filter = 'none';
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = dark ? 'lighter' : 'destination-over';
        ctx.globalAlpha = dark ? 1 : 0.8;
        ctx.drawImage(G.s2, 0, 0, W, W);
        ctx.restore();
      }
    },
  };
}
