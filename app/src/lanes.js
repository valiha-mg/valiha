// Lanes view (the tube opened flat, one column per string in pitch order) and the overview, on canvas.
// C holds the colour tokens. The app fills it again when the theme changes. Notes, glows, ripples and grains take
// the colour of their note (C['note-do'] ...), the hit glow is a warm lamp light (C.glow), a string is a thin blade
// (C.blade).
import { STRUM_GAP, CHORD } from './score.js';
import { noteToken } from './membrane.js';
import { t } from './i18n.js';

export const FALL = 2.6; // Song seconds from the top of the lanes to the bridge (also the radial lanes, radial.js).
const NOTE_H = 22;
const LIFE = 0.6; // Seconds of the longest hit effect (the string vibration).
const FADE = 0.15; // Seconds a hit note stays on the bridge.
// The hand letter on a note: G or D in French, L or R in English. One key for both: a key 'G' alone would also
// change the text G of the pages (translatePage).
const HANDS = t('G ou D');
const HAND_TEXT = { left: HANDS[0], right: HANDS.at(-1) };
// A ghost note (note.ghost true, set by the caller): a note above the version of the learner. It is pale, has no
// link, no grade and no effect, and goes on the bridge as a hit note. Also the radial lanes (radial.js).
export const GHOST = 0.3; // Alpha of a ghost note.
const GHOST_MAP = 0.15; // Alpha of a ghost note on the overview.

// One size watcher per canvas: the app makes the lanes and the overview again when the valiha changes.
const fitted = new WeakMap();
function fit(cv) {
  if (fitted.has(cv)) return fitted.get(cv);
  const ctx = cv.getContext('2d'), o = { ctx, w: 0, h: 0 };
  fitted.set(cv, o);
  new ResizeObserver(() => {
    const d = devicePixelRatio || 1;
    o.w = cv.clientWidth; o.h = cv.clientHeight;
    cv.width = Math.round(o.w * d); cv.height = Math.round(o.h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }).observe(cv);
  return o;
}

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
// The same colour at alpha 0, so that a gradient fades without a dark edge.
const clear = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? `${c}00` : 'transparent');

// col[stringIndex] = column of the string, low pitch on the left.
function columns(tuning) {
  const col = [];
  [...tuning.strings].sort((a, b) => a.midi - b.midi).forEach((s, k) => { col[s.index] = k; });
  return col;
}

// reduce: true when the system asks for reduced motion (no hit effects, no fade).
export function createLanes(canvas, tuning, C, reduce) {
  const L = fit(canvas), S = tuning.strings, col = columns(tuning);
  const flash = S.map(() => ({ t: -9, bad: false }));
  const hits = []; // { s, grade, id, t0, parts }. Removed after LIFE seconds.
  const handCol = (s) => (s.hand === 'left' ? C.left : C.right);
  const ink = (s) => C[`note-${noteToken(s.midi)}`];

  return {
    light(i, bad = false) { flash[i] = { t: performance.now() / 1000, bad }; },
    // A scored hit on string i. grade: 'perfect' | 'good'. noteId: the hit note, for its fade on the bridge.
    spark(i, grade = 'good', noteId = -1) {
      if (reduce) return;
      const parts = Array.from({ length: 6 + Math.floor(Math.random() * 3) }, () => {
        const a = ((Math.random() * 120 - 60) * Math.PI) / 180, v = 60 + Math.random() * 70;
        return { vx: v * Math.sin(a), vy: -v * Math.cos(a), size: 2 + Math.random() };
      });
      hits.push({ s: i, grade, id: noteId, t0: performance.now() / 1000, parts });
    },
    // t: song time. notes: sorted by time, ghost notes included. gradeOf(noteId): 'perfect' | 'good' | 'miss' | null,
    // never called for a ghost note. now: seconds of the frame clock.
    // opts: { grid: { beat, perBar }, waiting: Set(noteId), labels: 'solfege' | 'keys' | 'hand' | 'none',
    // keyOf(stringIndex), effects: false to stop the hit effects }. All optional.
    draw(t, notes, gradeOf, now, opts = {}) {
      const { ctx, w, h } = L;
      if (!w) return;
      ctx.clearRect(0, 0, w, h);
      const pad = 16, cw = (w - pad * 2) / S.length, hitY = h - 64;
      const cx = (i) => pad + col[i] * cw, mid = (i) => cx(i) + cw / 2;
      const yAt = (dt) => hitY - (dt / FALL) * hitY;
      const fx = !reduce && opts.effects !== false;
      const labels = opts.labels ?? 'solfege', keyOf = opts.keyOf ?? (() => '');
      for (let k = hits.length - 1; k >= 0; k--) if (now - hits[k].t0 > LIFE) hits.splice(k, 1);
      const shake = new Map(fx ? hits.map((p) => [p.s, now - p.t0]) : []); // string -> age of its last hit

      S.forEach((s, i) => {
        const x = cx(i), c = handCol(s);
        ctx.globalAlpha = 0.07; ctx.fillStyle = c; ctx.fillRect(x + 1, 0, cw - 2, hitY);
        const f = Math.max(0, 1 - (now - flash[i].t) / 0.45);
        if (f > 0) {
          const gr = ctx.createLinearGradient(0, hitY - 160, 0, hitY);
          gr.addColorStop(0, 'transparent'); gr.addColorStop(1, flash[i].bad ? C.muted : ink(s));
          ctx.globalAlpha = 0.55 * f; ctx.fillStyle = gr; ctx.fillRect(x + 1, hitY - 160, cw - 2, 160);
        }
        ctx.globalAlpha = 1;
        const age = shake.get(i);
        if (age === undefined) { ctx.fillStyle = C.blade; ctx.fillRect(mid(i) - 0.5, 0, 1, hitY); return; }
        // The string vibrates after a hit: a sine wave, fixed at both ends, that dies out.
        const amp = 3 * Math.exp(-age / 0.2);
        ctx.strokeStyle = C.blade; ctx.lineWidth = 1; ctx.beginPath();
        for (let y = 0; y <= hitY; y += 4) {
          const xv = mid(i) + amp * Math.sin((Math.PI * y) / hitY) * Math.sin((2 * Math.PI * y) / 40 - 40 * age);
          if (y) ctx.lineTo(xv, y); else ctx.moveTo(xv, y);
        }
        ctx.stroke();
      });

      // Beat and bar lines, under the notes. Bar numbers start at 1.
      const grid = opts.grid;
      if (grid?.beat > 0) {
        ctx.font = '400 10px "Courier Prime", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        for (let k = Math.max(0, Math.ceil(t / grid.beat)); k * grid.beat - t <= FALL; k++) {
          const y = yAt(k * grid.beat - t), bar = k % grid.perBar === 0;
          ctx.globalAlpha = bar ? 1 : 0.5; ctx.fillStyle = C.line;
          ctx.fillRect(pad, y - (bar ? 0.75 : 0.5), w - pad * 2, bar ? 1.5 : 1);
          if (bar) { ctx.globalAlpha = 1; ctx.fillStyle = C.muted; ctx.fillText(k / grid.perBar + 1, 2, y - 2); }
        }
        ctx.globalAlpha = 1;
      }

      // Bridges on the hit line. A bridge fills with the hand colour while wait mode waits for its string.
      const waiting = opts.waiting, held = new Set();
      if (waiting?.size) for (const n of notes) if (waiting.has(n.id)) held.add(n.string);
      ctx.fillStyle = C.bamboo; ctx.fillRect(pad, hitY - 1.5, w - pad * 2, 3);
      const bw = Math.min(14, cw - 4);
      S.forEach((s, i) => { ctx.fillStyle = held.has(i) ? handCol(s) : C.tube; rr(ctx, mid(i) - bw / 2, hitY + 3, bw, 6, 3); });

      // Links under the notes: a thin line joins the falling notes of one group (chord or strum),
      // with an arrow at the end of a strum to show the direction.
      const falling = (n) => { const g = gradeOf(n.id); return g !== 'perfect' && g !== 'good' && n.time - t >= -0.35; };
      // Ghost notes have no link.
      const real = notes.filter((n) => !n.ghost);
      ctx.globalAlpha = 0.5; ctx.strokeStyle = ctx.fillStyle = C.muted; ctx.lineWidth = 1.5;
      for (let a = 0, b = 1; a < real.length && real[a].time - t <= FALL; a = b++) {
        while (b < real.length && real[b].time - real[b - 1].time <= STRUM_GAP) b++;
        if (b - a < 2 || real[b - 1].time - t < -0.35) continue;
        const g = real.slice(a, b).filter(falling);
        if (g.length < 2) continue;
        const P = g.map((n) => [mid(n.string), yAt(n.time - t)]);
        ctx.beginPath(); P.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        if (g.at(-1).time - g[0].time <= CHORD) continue;
        // Arrow tip on the edge of the last note, on the line from the note before.
        const [[x0, y0], [x1, y1]] = P.slice(-2), len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
        const r = Math.min((cw - 6) / 2 / Math.abs(ux), NOTE_H / 2 / Math.abs(uy)), tx = x1 - ux * r, ty = y1 - uy * r;
        ctx.beginPath(); ctx.moveTo(tx, ty);
        ctx.lineTo(tx - ux * 7 - uy * 4, ty - uy * 7 + ux * 4); ctx.lineTo(tx - ux * 7 + uy * 4, ty - uy * 7 - ux * 4); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Notes.
      ctx.font = `600 ${Math.min(12, cw * 0.42)}px "Source Serif 4", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const n of notes) {
        const dt = n.time - t;
        if (dt > FALL) break; // Notes are sorted by time.
        const g = n.ghost ? null : gradeOf(n.id), s = S[n.string];
        let x = cx(n.string) + 3, nw = cw - 6, y = yAt(dt) - NOTE_H / 2;
        if (n.ghost) {
          // A ghost note fades on the bridge as a hit note (song seconds here). No effects: it goes at once.
          if (dt < 0 && (!fx || -dt >= FADE)) continue;
          ctx.globalAlpha = GHOST * (dt < 0 ? 1 + dt / FADE : 1);
          if (dt < 0) y = hitY - NOTE_H / 2;
        } else if (g === 'perfect' || g === 'good') {
          // A hit note fades on the bridge and grows a little.
          const hit = fx && hits.find((p) => p.id === n.id), age = hit ? now - hit.t0 : FADE;
          if (age >= FADE) continue;
          ctx.globalAlpha = 1 - age / FADE; x -= 2; nw += 4; y = hitY - NOTE_H / 2;
        } else {
          if (dt < -0.35) continue;
          ctx.globalAlpha = g === 'miss' ? 0.25 : 1;
        }
        ctx.fillStyle = ink(s); rr(ctx, x, y, nw, NOTE_H, 6);
        if (waiting?.has(n.id)) {
          ctx.strokeStyle = C.fg; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 1, y - 1, nw + 2, NOTE_H + 2, 7); ctx.stroke();
        }
        const text = labels === 'none' ? '' : labels === 'keys' ? keyOf(n.string) : labels === 'hand' ? HAND_TEXT[s.hand] : s.name;
        if (text && cw > 16) { ctx.fillStyle = C.surface; ctx.fillText(text, x + nw / 2, y + NOTE_H / 2 + 1); }
      }

      // Hit effects at the bridge: glow, ripple (two rings for perfect), particles.
      if (fx) {
        for (const p of hits) {
          const age = now - p.t0, x = mid(p.s), c = ink(S[p.s]);
          if (age < 0.35) {
            const r = Math.max(1, (0.9 * cw * age) / 0.35), gr = ctx.createRadialGradient(x, hitY, 0, x, hitY, r);
            gr.addColorStop(0, C.glow); gr.addColorStop(1, clear(C.glow));
            ctx.globalAlpha = 0.6 * (1 - age / 0.35); ctx.fillStyle = gr; ctx.fillRect(x - r, hitY - r, 2 * r, 2 * r);
          }
          const ripple = (a, rMax) => {
            if (a < 0 || a > 0.45) return;
            const q = a / 0.45;
            ctx.globalAlpha = 0.8 * (1 - q); ctx.strokeStyle = c; ctx.lineWidth = 2 - 1.5 * q;
            ctx.beginPath(); ctx.arc(x, hitY, 6 + (rMax - 6) * q, 0, 7); ctx.stroke();
          };
          ripple(age, 26);
          if (p.grade === 'perfect') ripple(age - 0.08, 38);
          if (age < 0.45) {
            ctx.globalAlpha = 1 - age / 0.45; ctx.fillStyle = p.grade === 'perfect' ? C.bamboo : c;
            for (const q of p.parts) ctx.fillRect(x + q.vx * age - q.size / 2, hitY + q.vy * age + 110 * age * age - q.size / 2, q.size, q.size);
          }
        }
      }
      ctx.globalAlpha = 1;

      // String names under the bridges, one column in two when the widest name does not fit. Second row: the octave,
      // or the computer key.
      ctx.font = '400 11px "Courier Prime", monospace';
      const all = Math.max(...S.map((s) => ctx.measureText(s.name).width)) + 4 < cw;
      S.forEach((s, i) => {
        if (all || col[i] % 2 === 0) { ctx.fillStyle = handCol(s); ctx.fillText(s.name, mid(i), hitY + 26); }
      });
      if (cw > 18) {
        const keys = labels === 'keys';
        ctx.fillStyle = keys ? C.fg : C.muted; ctx.font = keys ? '700 10px "Courier Prime", monospace' : '400 10px "Courier Prime", monospace';
        S.forEach((s, i) => ctx.fillText(keys ? keyOf(i) : s.octave, mid(i), hitY + 40));
      }
    },
  };
}

export function createOverview(canvas, tuning, C) {
  const M = fit(canvas), S = tuning.strings, col = columns(tuning);
  const X = (t, d) => 8 + (t / d) * (M.w - 16);
  return {
    // range: { start, end } of the selected section or custom range, or null for the whole lesson. lesson.notes can
    // have ghost notes (paler, gradeOf not called).
    draw(t, lesson, range, gradeOf) {
      const { ctx, w, h } = M;
      if (!w) return;
      const d = lesson.duration, Y = (i) => h - 6 - (col[i] / Math.max(1, S.length - 1)) * (h - 12);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = C.bamboo;
      lesson.sections.forEach((s, k) => {
        if (range && s.start === range.start && s.end === range.end) return;
        ctx.globalAlpha = k % 2 ? 0.06 : 0.12;
        ctx.fillRect(X(s.start, d), 0, X(s.end, d) - X(s.start, d), h);
      });
      if (range) { ctx.globalAlpha = 0.28; ctx.fillRect(X(range.start, d), 0, X(range.end, d) - X(range.start, d), h); }
      for (const n of lesson.notes) {
        ctx.globalAlpha = n.ghost ? GHOST_MAP : gradeOf(n.id) === 'miss' ? 0.2 : n.time < t ? 1 : 0.45;
        ctx.fillStyle = C[`note-${noteToken(S[n.string].midi)}`];
        rr(ctx, X(n.time, d), Y(n.string) - 2, Math.max(4, X(n.duration * 0.8, d) - X(0, d)), 4, 2);
      }
      ctx.globalAlpha = 1; ctx.fillStyle = C.fg; ctx.fillRect(X(t, d) - 1, 0, 2, h);
    },
    // Song time under a pointer x position (client coordinates).
    timeAt(clientX, duration) {
      const x = clientX - canvas.getBoundingClientRect().left;
      return Math.min(duration, Math.max(0, ((x - 8) / (M.w - 16)) * duration));
    },
  };
}
