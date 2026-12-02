// Lanes view (the tube opened flat, one column per string in pitch order) and the overview, on canvas.
// C holds the colour tokens. The app fills it again when the theme changes.
const FALL = 2.6; // Song seconds from the top of the lanes to the bridge.
const NOTE_H = 22;

function fit(cv) {
  const ctx = cv.getContext('2d'), o = { ctx, w: 0, h: 0 };
  new ResizeObserver(() => {
    const d = devicePixelRatio || 1;
    o.w = cv.clientWidth; o.h = cv.clientHeight;
    cv.width = Math.round(o.w * d); cv.height = Math.round(o.h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }).observe(cv);
  return o;
}

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }

// col[stringIndex] = column of the string, low pitch on the left.
function columns(tuning) {
  const col = [];
  [...tuning.strings].sort((a, b) => a.midi - b.midi).forEach((s, k) => { col[s.index] = k; });
  return col;
}

export function createLanes(canvas, tuning, C, reduce) {
  const L = fit(canvas), S = tuning.strings, col = columns(tuning);
  const flash = S.map(() => ({ t: -9, bad: false }));
  const sparks = [];
  const handCol = (s) => (s.hand === 'left' ? C.left : C.right);

  return {
    light(i, bad = false) { flash[i] = { t: performance.now() / 1000, bad }; },
    spark(i) {
      if (reduce) return;
      const t0 = performance.now() / 1000;
      for (let k = 0; k < 7; k++) sparks.push({ s: i, x: Math.random() - 0.5, v: 0.6 + Math.random() * 0.8, t0 });
    },
    // t: song time. gradeOf(noteId): 'perfect' | 'good' | 'miss' | null. now: seconds of the frame clock.
    draw(t, notes, gradeOf, now) {
      const { ctx, w, h } = L;
      if (!w) return;
      ctx.clearRect(0, 0, w, h);
      const pad = 16, cw = (w - pad * 2) / S.length, hitY = h - 64;
      const cx = (i) => pad + col[i] * cw;
      S.forEach((s, i) => {
        const x = cx(i), c = handCol(s);
        ctx.globalAlpha = 0.07; ctx.fillStyle = c; ctx.fillRect(x + 1, 0, cw - 2, hitY);
        const f = Math.max(0, 1 - (now - flash[i].t) / 0.45);
        if (f > 0) {
          const gr = ctx.createLinearGradient(0, hitY - 160, 0, hitY);
          gr.addColorStop(0, 'transparent'); gr.addColorStop(1, flash[i].bad ? C.muted : c);
          ctx.globalAlpha = 0.55 * f; ctx.fillStyle = gr; ctx.fillRect(x + 1, hitY - 160, cw - 2, 160);
        }
        ctx.globalAlpha = 1; ctx.fillStyle = C.line; ctx.fillRect(x + cw / 2 - 0.5, 0, 1, hitY);
      });
      // Bridges on the hit line.
      ctx.fillStyle = C.bamboo; ctx.fillRect(pad, hitY - 1.5, w - pad * 2, 3);
      ctx.fillStyle = C.tube;
      S.forEach((s, i) => rr(ctx, cx(i) + cw / 2 - 7, hitY + 3, 14, 6, 3));
      // Notes.
      ctx.font = `600 ${Math.min(12, cw * 0.38)}px Figtree, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const n of notes) {
        const dt = n.time - t;
        if (dt > FALL) break; // Notes are sorted by time.
        const g = gradeOf(n.id);
        if (dt < -0.35 || (g && g !== 'miss')) continue;
        const s = S[n.string], x = cx(n.string) + 3, y = hitY - (dt / FALL) * hitY - NOTE_H / 2;
        ctx.globalAlpha = g === 'miss' ? 0.25 : 1;
        ctx.fillStyle = handCol(s); rr(ctx, x, y, cw - 6, NOTE_H, 6);
        if (cw > 24) { ctx.fillStyle = C.surface; ctx.fillText(s.name, x + (cw - 6) / 2, y + NOTE_H / 2 + 1); }
      }
      ctx.globalAlpha = 1;
      // Sparks.
      ctx.fillStyle = C.bamboo;
      for (let k = sparks.length - 1; k >= 0; k--) {
        const p = sparks[k], age = now - p.t0;
        if (age > 0.6) { sparks.splice(k, 1); continue; }
        const x = cx(p.s) + cw / 2 + p.x * 120 * age, y = hitY - p.v * 160 * age + 120 * age * age;
        ctx.globalAlpha = 1 - age / 0.6;
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // String names under the bridges.
      ctx.font = '600 11px Figtree, sans-serif';
      S.forEach((s, i) => {
        if (cw > 18 || col[i] % 2 === 0) { ctx.fillStyle = handCol(s); ctx.fillText(s.name, cx(i) + cw / 2, hitY + 26); }
      });
      if (cw > 18) {
        ctx.fillStyle = C.muted; ctx.font = '500 10px Figtree, sans-serif';
        S.forEach((s, i) => ctx.fillText(s.octave, cx(i) + cw / 2, hitY + 40));
      }
    },
  };
}

export function createOverview(canvas, tuning, C) {
  const M = fit(canvas), S = tuning.strings, col = columns(tuning);
  const X = (t, d) => 8 + (t / d) * (M.w - 16);
  return {
    // range: { start, end } of the selected section, or null for the whole lesson.
    draw(t, lesson, range, gradeOf) {
      const { ctx, w, h } = M;
      if (!w) return;
      const d = lesson.duration, Y = (i) => h - 6 - (col[i] / Math.max(1, S.length - 1)) * (h - 12);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = C.bamboo;
      lesson.sections.forEach((s, k) => {
        const on = range && s.start === range.start && s.end === range.end;
        ctx.globalAlpha = on ? 0.28 : k % 2 ? 0.06 : 0.12;
        ctx.fillRect(X(s.start, d), 0, X(s.end, d) - X(s.start, d), h);
      });
      for (const n of lesson.notes) {
        ctx.globalAlpha = gradeOf(n.id) === 'miss' ? 0.2 : n.time < t ? 1 : 0.45;
        ctx.fillStyle = S[n.string].hand === 'left' ? C.left : C.right;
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
