// Radial lanes: the arrival modes 'out' and 'in' (setting `arrival`). One thin lane per string on the ring, from the
// string point to the outside of the ring ('out') or from the centre to the string point ('in'). A note moves along
// the lane of its string and touches the string point when it is time to play it, with the same lead time as the
// lanes view (FALL). Canvas over the ring svg, no pointer events. C holds the colour tokens of the ring (theme).
import { FALL } from './lanes.js';
import { noteToken } from './membrane.js';

// Units of the viewBox of ring.js (600 x 600, centre 300, 300).
const DOT = 216, DOT_R = 8; // Radius of the string points, and the radius of one point.
const OUT = 340, IN = 94; // Far end of a lane: outside the ring, or the edge of the centre disc.
const NAME = 156; // Radius of the note names inside the ring: a note that crosses them gets lighter.
const EXT = 350; // Half the size of the canvas.
const LEN = 14, WIDTH = 6; // Length and width of a note.
const FADE = 0.15; // Seconds a hit note stays on the string point.
const GONE = 0.35; // Song seconds a note that is not hit stays on the string point, then it is gone.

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

// reduce: true when the system asks for reduced motion (no fade of the hit notes, no fade of the lanes).
export function createRadial(canvas, svg, tuning, C, reduce) {
  const F = fit(canvas, svg), S = tuning.strings;
  const dim = { left: 1, right: 1 }; // Alpha of the lanes of each hand, eased to its target.
  const hitAt = new WeakMap(); // note -> frame time of its first frame as a hit, for its fade
  let last = 0;

  return {
    // t: song time. gradeOf(noteId): 'perfect' | 'good' | 'miss' | null. now: seconds of the frame clock.
    // opts: { mode: 'out' | 'in', waiting: Set(noteId), beat: song seconds of one beat, effects: false to stop the
    // fade of the hit notes }.
    draw(t, notes, gradeOf, now, opts) {
      const { ctx, size } = F;
      if (!size) return;
      ctx.clearRect(0, 0, size, size);
      const u = size / (2 * EXT), c = size / 2, out = opts.mode === 'out';
      const at = (r, s) => { const a = (s.angle * Math.PI) / 180; return [c + r * u * Math.sin(a), c - r * u * Math.cos(a)]; };
      // A note dt song seconds ahead: its head on the lane, at the edge of the string point when dt <= 0.
      const r0 = out ? DOT + DOT_R : DOT - DOT_R, r1 = out ? OUT : IN, side = out ? 1 : -1;
      const head = (dt) => r0 + ((r1 - r0) * Math.max(0, dt)) / FALL;
      const fx = !reduce && opts.effects !== false;

      // The lanes of a hand with no note in the next 2 beats are dimmed.
      const ahead = opts.beat > 0 ? 2 * opts.beat : FALL, soon = { left: false, right: false };
      for (const n of notes) {
        const dt = n.time - t;
        if (dt > ahead) break; // Notes are sorted by time.
        if (dt >= -GONE && !gradeOf(n.id)) soon[S[n.string].hand] = true;
      }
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

      // Notes: a short thick line in the colour of the note. A waited note has an outline.
      ctx.lineCap = 'round';
      for (const n of notes) {
        const dt = n.time - t;
        if (dt > FALL) break;
        if (dt < -GONE) continue;
        const grade = gradeOf(n.id), s = S[n.string];
        let alpha = 1;
        if (grade === 'perfect' || grade === 'good') {
          // A hit note fades on the string point.
          if (!hitAt.has(n)) hitAt.set(n, now);
          const age = now - hitAt.get(n);
          if (!fx || age >= FADE) continue;
          alpha = 1 - age / FADE;
        } else {
          hitAt.delete(n); // A new run clears the grades.
          if (dt < 0) alpha = 1 + dt / GONE; // A late note waits on the string point and fades.
          if (grade === 'miss') alpha *= 0.25;
        }
        const r = grade === 'perfect' || grade === 'good' ? r0 : head(dt), mid = r + (side * LEN) / 2;
        if (!out) alpha *= 1 - 0.55 * Math.max(0, 1 - Math.abs(mid - NAME) / 16); // Keep the note names readable.
        const [x0, y0] = at(r + (side * WIDTH) / 2, s), [x1, y1] = at(r + side * (LEN - WIDTH / 2), s);
        ctx.globalAlpha = alpha;
        if (opts.waiting?.has(n.id)) {
          ctx.strokeStyle = C.fg; ctx.lineWidth = (WIDTH + 4) * u;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        }
        ctx.strokeStyle = C[`note-${noteToken(s.name)}`]; ctx.lineWidth = WIDTH * u;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  };
}
