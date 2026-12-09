// Studio piano roll on one canvas: one row per string in pitch order (high at the top), time in beats.
// The roll edits the draft only through commands (o.run), so that each gesture is one undo step.
import {
  MIN_LENGTH, TOOLS, pitchOrder, snap, clean, songEnd, nextId, notesRange, addNotes, removeNotes, moveNotes, resizeNotes,
  setSections, copyNotes, paste, duplicate, quantize, strum,
} from './studio-model.js';

const HEAD = 88, RULER = 28, BAND = 20, TOP = RULER + BAND;
const EDGE = 6, DRAG = 4, DOUBLE = 400, PIN = 12; // px, px, ms, px (comment pin, right of its start)
const ZOOM = { min: 16, max: 256, step: 1.25, start: 64 };
const coarse = matchMedia('(pointer: coarse)').matches;
export const HINTS = {
  idle: coarse
    ? 'Touchez deux fois pour ajouter une note. Glissez pour sélectionner. Deux doigts pour défiler et zoomer.'
    : 'Double-cliquez pour ajouter une note. Glissez pour sélectionner. Maj+clic pour ajouter à la sélection.',
  note: 'Glissez pour déplacer. Clic droit pour le menu.',
  pencil: 'Cliquez pour ajouter une note, glissez pour régler sa durée.',
  pencilNote: 'Glissez pour déplacer. Clic droit pour supprimer.',
  strum: 'Appuyez sur une corde et glissez vers le haut ou le bas pour gratter un accord.',
  edge: 'Glissez le bord pour changer la durée.',
  ruler: 'Cliquez pour placer la tête de lecture.',
  band: 'Glissez dans la bande pour créer un passage. Cliquez un passage pour le lire en boucle, clic droit pour le commenter.',
  pin: 'Cliquez pour modifier le commentaire.',
  secedge: 'Glissez le bord pour changer le passage.',
  head: 'Cliquez une corde pour l\'entendre.',
};

let clipboard = []; // Shared by all drafts of the page.

/* o: {
  tuning, C (colour tokens), draft(), run(cmd) -> bool, grid() (step in beats), snap() -> bool,
  tool() -> 'select' | 'pencil' | 'strum', strumBeats() (strum spread in beats), setView(patch),
  playhead(), playing(), seek(beat),
  section() -> index or -1, selectSection(k), loopRange() -> { start, end } | null, warnIds() -> Set,
  pluck(stringIndex), hint(text), menu(clientX, clientY, { section }), undo(), redo(), play(), view() (zoom changed),
  preview() -> draft to draw instead of the draft (live take) | null, cursor() -> { beat, length } (step entry) | null,
  ghost() -> notes drawn as dashed outlines (before "Nettoyer") | null, clean(),
  editComment(k) (click on a comment pin), commentRange() -> { start, end } of the open comment editor | null
} */
export function createRoll(canvas, o) {
  const ctx = canvas.getContext('2d');
  const S = o.tuning.strings, { order, rank } = pitchOrder(o.tuning), N = order.length;
  let W = 0, H = 0, rowH = 24, ppb = ZOOM.start, scroll = 0;
  let sel = new Set(), drag = null, dirty = true, hint = '', cursorRow = Math.floor(N / 2), lastLength = 0;
  let lastClick = { t: 0, x: 0, y: 0 }, lastHead = -1, hoverPin = -1, pinClick = -1;
  const flash = S.map(() => -1e4);
  const pointers = new Map();

  new ResizeObserver(() => {
    const d = devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    rowH = Math.max(14, (H - TOP) / N);
    dirty = true;
  }).observe(canvas);

  /* ---------- Geometry ---------- */
  const xOf = (beat) => HEAD + (beat - scroll) * ppb;
  const beatAt = (x) => scroll + (x - HEAD) / ppb;
  const yOf = (row) => TOP + (N - 1 - row) * rowH;
  const rowAt = (y) => Math.min(N - 1, Math.max(0, N - 1 - Math.floor((y - TOP) / rowH)));
  const point = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // Snap step of a gesture: the grid step, or 0 (free, one tick) when snap is off. Alt inverts snap.
  const step = (e) => (o.snap() !== Boolean(e?.altKey) ? o.grid() : 0);
  // Start of a new note: the grid step under the pointer, or the free beat.
  const cell = (beat, g) => Math.max(0, g > 0 ? Math.floor(clean(beat / g)) * g : snap(beat, 0));
  const maxScroll = () => Math.max(0, Math.max(songEnd(o.draft()), o.playhead()) + 16 - (W - HEAD) / ppb);
  const setScroll = (b) => { scroll = Math.min(maxScroll(), Math.max(0, b)); dirty = true; };

  function noteAt(x, y) {
    const notes = o.draft().notes;
    for (let k = notes.length - 1; k >= 0; k--) {
      const n = notes[k], x0 = xOf(n.beat), x1 = xOf(n.beat + n.length), y0 = yOf(rank[n.string]);
      if (x >= x0 && x <= x1 && y >= y0 && y < y0 + rowH) return { note: n, edge: x >= Math.max(x0 + (x1 - x0) / 2, x1 - EDGE) };
    }
    return null;
  }

  // Section under x in the band: { k, edge: 'start' | 'end' | null }. The nearest edge wins.
  function sectionAt(x) {
    const list = o.draft().sections;
    let best = null, bestD = EDGE + 1;
    list.forEach((s, k) => {
      for (const [edge, b] of [['start', s.startBeat], ['end', s.endBeat]]) {
        const ex = xOf(b), side = edge === 'end' ? x > ex : x < ex; // Prefer the edge of the section under x.
        const d = Math.abs(x - ex) + (side ? 0.5 : 0);
        if (d < bestD) { best = { k, edge }; bestD = d; }
      }
    });
    if (best) return best;
    const k = list.findIndex((s) => x > xOf(s.startBeat) && x < xOf(s.endBeat));
    return k < 0 ? null : { k, edge: null };
  }

  // Comment pin under (x, y): its index in draft.comments, or -1. A pin is a small box right of the comment start, in
  // the section band; the last one drawn wins.
  function pinAt(x, y) {
    if (y < RULER || y >= TOP || x < HEAD) return -1;
    const list = o.draft().comments;
    for (let k = list.length - 1; k >= 0; k--) {
      const x0 = xOf(list[k].startBeat);
      if (x >= x0 && x <= x0 + PIN + 1) return k;
    }
    return -1;
  }

  function setHint(text) { if (text !== hint) { hint = text; o.hint(text); } }
  const idleHint = () => (o.tool() === 'select' ? HINTS.idle : HINTS[o.tool()]);
  function selectionHint() {
    const n = sel.size;
    setHint(n ? `${n === 1 ? '1 note sélectionnée' : `${n} notes sélectionnées`}. Flèches pour déplacer, Suppr pour supprimer.` : idleHint());
  }
  function select(ids) { sel = new Set(ids); dirty = true; selectionHint(); }
  const selected = () => o.draft().notes.filter((n) => sel.has(n.id));

  function reveal(beat) {
    const x = xOf(beat);
    if (x < HEAD || x > W - 24) setScroll(beat - ((W - HEAD) / ppb) * 0.15);
  }

  function zoomAt(f, x = HEAD + (W - HEAD) / 2) {
    const b = beatAt(x);
    ppb = Math.min(ZOOM.max, Math.max(ZOOM.min, ppb * f));
    setScroll(b - (x - HEAD) / ppb);
    o.view?.();
  }

  /* ---------- Edit actions ---------- */
  function add(string, beat, e) {
    const id = nextId(o.draft());
    if (o.run(addNotes([{ string, beat: cell(beat, step(e)), length: lastLength || o.grid() }]))) {
      select([id]);
      o.pluck(string);
      cursorRow = rank[string];
    }
  }
  function moveBy(dBeat, dRow) {
    const ids = [...sel];
    if (!ids.length || !o.run(moveNotes(ids, dBeat, dRow, o.tuning))) return;
    const first = selected()[0];
    if (dRow && first) { o.pluck(first.string); cursorRow = rank[first.string]; }
    reveal(notesRange(o.draft(), ids).start);
  }
  const actions = {
    copy() { if (sel.size) clipboard = copyNotes(o.draft(), [...sel]); },
    cut() { if (!sel.size) return; clipboard = copyNotes(o.draft(), [...sel]); o.run(removeNotes([...sel], `couper ${sel.size === 1 ? 'une note' : `${sel.size} notes`}`)); select([]); },
    paste() {
      if (!clipboard.length) return;
      const id = nextId(o.draft()), at = snap(o.playhead(), step());
      if (o.run(paste(clipboard, at))) { select(clipboard.map((_, k) => id + k)); reveal(at); }
    },
    duplicate() {
      if (!sel.size) return;
      const id = nextId(o.draft()), n = sel.size;
      if (o.run(duplicate([...sel]))) { select(Array.from({ length: n }, (_, k) => id + k)); reveal(notesRange(o.draft(), [...sel]).start); }
    },
    remove() { if (sel.size && o.run(removeNotes([...sel]))) select([]); },
    quantize() { if (sel.size) o.run(quantize([...sel], o.grid())); },
    strum(direction) { if (sel.size > 1) o.run(strum([...sel], direction, o.strumBeats(), o.tuning)); },
    selectAll() { select(o.draft().notes.map((n) => n.id)); },
  };

  /* ---------- Pointer ---------- */
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return; // The context menu handles it.
    canvas.focus({ preventScroll: true });
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      // Two fingers: scroll and zoom. Cancels the gesture of the first finger.
      const [a, b] = [...pointers.values()];
      drag = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, ppb, beat: beatAt((a.x + b.x) / 2) };
      return;
    }
    if (pointers.size > 2) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x0: p.x, y0: p.y, moved: false, shift: e.shiftKey };
    if (p.y < RULER) {
      drag.kind = 'seek';
      o.seek(Math.max(0, snap(beatAt(p.x), step(e))));
    } else if (p.y < TOP) {
      const hit = sectionAt(p.x), pin = pinAt(p.x, p.y);
      if (pin >= 0) Object.assign(drag, { kind: 'pin', k: pin });
      else if (hit?.edge) Object.assign(drag, { kind: 'edge', ...hit });
      else if (hit) Object.assign(drag, { kind: 'section', k: hit.k });
      else drag.kind = 'newsection';
    } else if (p.x < HEAD) {
      cursorRow = rowAt(p.y);
      pluckRow(cursorRow);
      drag = null;
    } else if (o.tool() === 'strum') {
      // Strum tool: one note per row that the pointer crosses, the k-th one k * spread later.
      const g = step(e), row = rowAt(p.y);
      Object.assign(drag, { kind: 'strumdraw', beat: cell(beatAt(p.x), g), length: g || 0.5, rows: [row] });
      pluckRow(row);
      newNotes();
    } else {
      const hit = noteAt(p.x, p.y);
      if (!hit && o.tool() === 'pencil') {
        // Pencil tool: a new note at the pointer, the drag sets its length.
        const string = order[rowAt(p.y)];
        Object.assign(drag, { kind: 'draw', beat: cell(beatAt(p.x), step(e)), length: lastLength || o.grid(), rows: [rank[string]] });
        o.pluck(string);
        cursorRow = rank[string];
        newNotes();
      } else if (!hit) {
        Object.assign(drag, { kind: 'marquee', base: e.shiftKey ? new Set(sel) : new Set() });
      } else if (e.shiftKey) {
        const next = new Set(sel);
        if (!next.delete(hit.note.id)) next.add(hit.note.id);
        select(next);
        drag = null;
      } else {
        const was = sel.has(hit.note.id);
        if (!was) select([hit.note.id]);
        Object.assign(drag, { kind: hit.edge ? 'resize' : 'move', anchor: hit.note, ids: [...sel], was, string: hit.note.string });
        o.pluck(hit.note.string);
        cursorRow = rank[hit.note.string];
      }
    }
    dirty = true;
  });

  function pluckRow(row) { o.pluck(order[row]); flash[order[row]] = performance.now(); }

  // Preview and command of the notes that the pencil or the strum tool creates.
  function newNotes() {
    const spread = drag.kind === 'strumdraw' ? o.strumBeats() : 0;
    const notes = drag.rows.map((r, k) => ({ string: order[r], beat: snap(drag.beat + k * spread, 0), length: drag.length }));
    drag.cmd = addNotes(notes, notes.length > 1 ? `gratter ${notes.length} notes` : undefined);
    drag.preview = drag.cmd.apply(o.draft());
  }

  canvas.addEventListener('pointermove', (e) => {
    const p = point(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (!drag) return hover(p);
    if (drag.kind === 'pinch') {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      ppb = Math.min(ZOOM.max, Math.max(ZOOM.min, (drag.ppb * Math.hypot(a.x - b.x, a.y - b.y)) / drag.dist));
      setScroll(drag.beat - ((a.x + b.x) / 2 - HEAD) / ppb);
      o.view?.();
      return;
    }
    if (!drag.moved && Math.hypot(p.x - drag.x0, p.y - drag.y0) < DRAG) return;
    drag.moved = true;
    dirty = true;
    const d = o.draft(), g = step(e);
    if (drag.kind === 'seek') {
      o.seek(Math.max(0, snap(beatAt(p.x), g)));
    } else if (drag.kind === 'move') {
      const a = drag.anchor, db = snap(a.beat + beatAt(p.x) - beatAt(drag.x0), g) - a.beat;
      drag.cmd = moveNotes(drag.ids, db, rowAt(p.y) - rowAt(drag.y0), o.tuning);
      drag.preview = drag.cmd.apply(d);
      const s = drag.preview.notes.find((n) => n.id === a.id).string;
      if (s !== drag.string) { drag.string = s; o.pluck(s); }
    } else if (drag.kind === 'draw') {
      drag.length = lastLength = clean(Math.max(drag.beat + (g || MIN_LENGTH), snap(beatAt(p.x), g)) - drag.beat);
      newNotes();
    } else if (drag.kind === 'strumdraw') {
      // Adds each row between the last row and the pointer row, so that a fast drag skips no string.
      const row = rowAt(p.y), dir = Math.sign(row - drag.rows.at(-1));
      for (let r = drag.rows.at(-1) + dir; dir && r !== row + dir; r += dir) if (!drag.rows.includes(r)) { drag.rows.push(r); pluckRow(r); }
      newNotes();
    } else if (drag.kind === 'resize') {
      const a = drag.anchor, end = Math.max(a.beat + (g || MIN_LENGTH), snap(beatAt(p.x), g));
      drag.cmd = resizeNotes(drag.ids, end - a.beat - a.length);
      drag.preview = drag.cmd.apply(d);
      lastLength = drag.preview.notes.find((n) => n.id === a.id).length;
    } else if (drag.kind === 'marquee') {
      const x0 = Math.min(drag.x0, p.x), x1 = Math.max(drag.x0, p.x), y0 = Math.min(drag.y0, p.y), y1 = Math.max(drag.y0, p.y);
      drag.rect = [x0, y0, x1 - x0, y1 - y0];
      const ids = new Set(drag.base);
      for (const n of d.notes) {
        const nx = xOf(n.beat), ny = yOf(rank[n.string]);
        if (nx < x1 && xOf(n.beat + n.length) > x0 && ny < y1 && ny + rowH > y0) ids.add(n.id);
      }
      sel = ids;
    } else if (drag.kind === 'newsection' || drag.kind === 'edge') {
      sectionDrag(d, p);
    }
  });

  // Sections snap to whole beats and never overlap: the drag stops at the neighbour.
  function sectionDrag(d, p) {
    const list = d.sections, b = Math.max(0, snap(beatAt(p.x), 1));
    let next;
    if (drag.kind === 'newsection') {
      const a = Math.max(0, snap(beatAt(drag.x0), 1));
      const lo = Math.max(0, ...list.filter((s) => s.endBeat <= a).map((s) => s.endBeat));
      const hi = Math.min(Infinity, ...list.filter((s) => s.startBeat >= a).map((s) => s.startBeat));
      const start = Math.max(lo, Math.min(a, b)), end = Math.min(hi, Math.max(a, b));
      next = end > start ? [...list, { name: `Passage ${list.length + 1}`, startBeat: start, endBeat: end }] : null;
      drag.newStart = start;
    } else {
      const s = list[drag.k], prev = list[drag.k - 1], after = list[drag.k + 1];
      next = list.map((x) => ({ ...x }));
      if (drag.edge === 'start') next[drag.k].startBeat = Math.min(s.endBeat - 1, Math.max(prev ? prev.endBeat : 0, b));
      else next[drag.k].endBeat = Math.max(s.startBeat + 1, after ? Math.min(after.startBeat, b) : b);
    }
    drag.cmd = next ? setSections(next) : null;
    drag.preview = next ? drag.cmd.apply(d) : null;
  }

  function hover(p) {
    const pin = pinAt(p.x, p.y);
    if (pin !== hoverPin) { hoverPin = pin; dirty = true; }
    if (pin >= 0) { canvas.style.cursor = 'pointer'; return setHint(HINTS.pin); }
    if (p.y < RULER) { canvas.style.cursor = 'pointer'; return setHint(HINTS.ruler); }
    if (p.y < TOP) {
      const hit = sectionAt(p.x);
      canvas.style.cursor = hit?.edge ? 'ew-resize' : hit ? 'pointer' : 'copy';
      return setHint(hit?.edge ? HINTS.secedge : HINTS.band);
    }
    if (p.x < HEAD) { canvas.style.cursor = 'pointer'; return setHint(HINTS.head); }
    const tool = o.tool();
    if (tool === 'strum') { canvas.style.cursor = 'ns-resize'; return setHint(HINTS.strum); }
    const hit = noteAt(p.x, p.y);
    canvas.style.cursor = hit ? (hit.edge ? 'ew-resize' : 'grab') : tool === 'pencil' ? 'crosshair' : 'default';
    if (hit) setHint(hit.edge ? HINTS.edge : tool === 'pencil' ? HINTS.pencilNote : HINTS.note);
    else selectionHint();
  }

  function end(e) {
    pointers.delete(e.pointerId);
    if (!drag) return;
    const g = drag;
    if (g.kind === 'pinch') { if (!pointers.size) drag = null; return; }
    drag = null;
    dirty = true;
    if (e.type === 'pointercancel') return;
    if (g.kind === 'draw' || g.kind === 'strumdraw') {
      const id = nextId(o.draft());
      if (o.run(g.cmd)) select(g.rows.map((_, k) => id + k));
      return;
    }
    if (!g.moved) {
      if (g.kind === 'marquee') {
        const now = performance.now(), p = point(e);
        if (now - lastClick.t < DOUBLE && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 8) {
          lastClick.t = 0;
          add(order[rowAt(p.y)], beatAt(p.x), e);
        } else {
          lastClick = { t: now, x: p.x, y: p.y };
          if (!g.shift) select([]);
        }
      } else if (g.kind === 'pin') {
        pinClick = g.k; // The editor opens on the click that follows, after the browser closes the open popovers.
      } else if (g.kind === 'section') {
        o.selectSection(o.section() === g.k ? -1 : g.k);
      } else if (g.kind === 'newsection') {
        o.selectSection(-1);
      } else if ((g.kind === 'move' || g.kind === 'resize') && g.was && sel.size > 1) {
        select([g.anchor.id]); // A click on a note of a group selects this note only.
      }
      return;
    }
    if (g.cmd && o.run(g.cmd) && g.kind === 'newsection') o.selectSection(o.draft().sections.findIndex((s) => s.startBeat === g.newStart));
    if (g.kind === 'marquee') selectionHint();
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => {
    if (hoverPin >= 0) { hoverPin = -1; dirty = true; }
    if (!drag) setHint(sel.size ? hint : idleHint());
  });
  canvas.addEventListener('click', () => {
    const k = pinClick;
    pinClick = -1;
    if (k >= 0) o.editComment(k);
  });

  // The menu gets the section under the pointer when the right click is in the section band (-1 elsewhere).
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = point(e), hit = p.y >= TOP && p.x >= HEAD ? noteAt(p.x, p.y) : null;
    if (hit && o.tool() === 'pencil') { o.run(removeNotes([hit.note.id])); return; }
    if (hit && !sel.has(hit.note.id)) select([hit.note.id]);
    o.menu(e.clientX, e.clientY, { section: p.y >= RULER && p.y < TOP ? sectionAt(p.x)?.k ?? -1 : -1 });
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) zoomAt(e.deltaY < 0 ? ZOOM.step : 1 / ZOOM.step, point(e).x);
    else setScroll(scroll + ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * k) / ppb);
  }, { passive: false });

  /* ---------- Keyboard (roll focused) ---------- */
  canvas.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey, key = e.key.length === 1 ? e.key.toLowerCase() : e.key, g = o.grid();
    const digit = Number(/^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1]); // Key code, so that AZERTY needs no Shift.
    if (mod && key === 'z') { if (e.shiftKey) o.redo(); else o.undo(); }
    else if (mod && key === 'y') o.redo();
    else if (mod && key === 'a') actions.selectAll();
    else if (mod && key === 'c') actions.copy();
    else if (mod && key === 'x') actions.cut();
    else if (mod && key === 'v') actions.paste();
    else if (mod && key === 'd') actions.duplicate();
    else if (mod) return;
    else if (key === 'Delete' || key === 'Backspace') actions.remove();
    else if (digit) o.setView({ tool: TOOLS[digit - 1] });
    else if (key === 'g') o.setView({ snap: !o.snap() });
    else if (key === 'q') actions.quantize();
    else if (key === 'n') o.clean();
    else if (key === 's') actions.strum(e.shiftKey ? 'down' : 'up');
    else if (key === 'Escape') { if (!sel.size) return; select([]); }
    else if (key === ' ') o.play();
    else if (key === 'Home') { o.seek(0); setScroll(0); }
    else if (key === 'Enter') { add(order[cursorRow], o.playhead()); reveal(o.playhead()); }
    else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const dir = key === 'ArrowLeft' ? -1 : 1;
      if (!sel.size) { const b = Math.max(0, snap(o.playhead() + dir * g, g)); o.seek(b); reveal(b); }
      else if (e.shiftKey) o.run(resizeNotes([...sel], dir * g));
      else moveBy(dir * g, 0);
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const dir = key === 'ArrowUp' ? 1 : -1;
      if (sel.size) moveBy(0, dir);
      else { cursorRow = Math.min(N - 1, Math.max(0, cursorRow + dir)); pluckRow(cursorRow); }
    } else return;
    e.preventDefault();
    e.stopPropagation();
    dirty = true;
  });
  canvas.addEventListener('focus', () => { dirty = true; });
  canvas.addEventListener('blur', () => { dirty = true; });

  /* ---------- Drawing ---------- */
  function draw(now) {
    if (!W) return;
    const playing = o.playing(), lit = flash.some((t) => now - t < 450), head = o.playhead();
    if (!dirty && !playing && !lit && head === lastHead) return;
    dirty = false;
    lastHead = head;
    const C = o.C, d = drag?.preview ?? o.preview() ?? o.draft(), g = o.grid(), bar = d.beatsPerBar;
    if (playing) { const x = xOf(head); if (x > W - 24 || x < HEAD) setScroll(head - 0.5); }
    const warn = o.warnIds(), focus = document.activeElement === canvas;
    const b0 = Math.max(0, Math.floor(scroll)), b1 = beatAt(W);
    ctx.clearRect(0, 0, W, H);
    ctx.font = '600 12px "Source Serif 4", serif'; ctx.textBaseline = 'middle';

    // Rows: hand colour at 7 %, the keyboard row a little stronger when the roll has the focus.
    for (let r = 0; r < N; r++) {
      const s = S[order[r]], y = yOf(r);
      ctx.fillStyle = s.hand === 'left' ? C.left : C.right;
      ctx.globalAlpha = focus && r === cursorRow ? 0.16 : 0.07;
      ctx.fillRect(0, y, W, rowH);
    }
    ctx.globalAlpha = 1;

    // Loop range.
    const loop = o.loopRange();
    if (loop) { ctx.fillStyle = C.bamboo; ctx.globalAlpha = 0.08; ctx.fillRect(xOf(loop.start), TOP, (loop.end - loop.start) * ppb, H - TOP); ctx.globalAlpha = 1; }
    // The range of the hovered comment pin, else of the comment in the editor: light over the rows (and a line at the
    // bottom of the band, drawn with the pins).
    const hc = d.comments[hoverPin], shown = hc ? { start: hc.startBeat, end: hc.endBeat } : o.commentRange();
    if (shown) { ctx.fillStyle = C.fg; ctx.globalAlpha = 0.06; ctx.fillRect(xOf(shown.start), TOP, (shown.end - shown.start) * ppb, H - TOP); ctx.globalAlpha = 1; }

    // Grid: grid steps (12 px apart at least), beats, bars.
    ctx.save();
    ctx.beginPath(); ctx.rect(HEAD, 0, W - HEAD, H); ctx.clip();
    if (g < 1 && g * ppb >= 12) {
      ctx.fillStyle = C.line; ctx.globalAlpha = 0.4;
      for (let k = Math.ceil(scroll / g); k * g <= b1; k++) if (!Number.isInteger(clean(k * g))) ctx.fillRect(Math.round(xOf(k * g)), TOP, 1, H - TOP);
      ctx.globalAlpha = 1;
    }
    for (let b = b0; b <= b1; b++) {
      ctx.fillStyle = b % bar ? C.line : C.muted;
      ctx.fillRect(Math.round(xOf(b)), TOP, 1, H - TOP);
    }

    // Step entry cursor: one box at the playhead on every row, one entry length wide.
    const cur = o.cursor();
    if (cur) {
      const x = xOf(cur.beat), w = Math.max(3, cur.length * ppb - 1);
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      for (let r = 0; r < N; r++) {
        const y = yOf(r) + 2;
        ctx.fillStyle = C.bamboo; ctx.globalAlpha = 0.12; ctx.fillRect(x + 0.5, y, w, rowH - 4);
        ctx.globalAlpha = 0.7; ctx.strokeRect(x + 0.5, y, w, rowH - 4);
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }

    // Notes.
    ctx.textAlign = 'center';
    for (const n of d.notes) {
      const x0 = xOf(n.beat), x1 = xOf(n.beat + n.length);
      if (x1 < HEAD || x0 > W) continue;
      const s = S[n.string], y = yOf(rank[n.string]) + 2, w = Math.max(3, x1 - x0 - 1), h = rowH - 4;
      ctx.fillStyle = s.hand === 'left' ? C.left : C.right;
      ctx.beginPath(); ctx.roundRect(x0 + 0.5, y, w, h, 4); ctx.fill();
      if (w >= 28 && h >= 12) { ctx.fillStyle = C['on-accent']; ctx.fillText(s.name, x0 + w / 2, y + h / 2 + 1); }
      if (sel.has(n.id)) { ctx.strokeStyle = C.fg; ctx.lineWidth = 2; ctx.setLineDash([]); ctx.beginPath(); ctx.roundRect(x0 - 0.5, y - 1, w + 2, h + 2, 5); ctx.stroke(); }
      else if (warn.has(n.id)) { ctx.strokeStyle = C.bamboo; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.roundRect(x0 - 0.5, y - 1, w + 2, h + 2, 5); ctx.stroke(); ctx.setLineDash([]); }
    }
    // The notes before "Nettoyer", as dashed outlines.
    const ghost = o.ghost();
    if (ghost) {
      ctx.strokeStyle = C.fg; ctx.lineWidth = 1; ctx.globalAlpha = 0.5; ctx.setLineDash([3, 3]);
      for (const n of ghost) {
        const x0 = xOf(n.beat), w = Math.max(3, n.length * ppb - 1);
        ctx.beginPath(); ctx.roundRect(x0 + 0.5, yOf(rank[n.string]) + 2, w, rowH - 4, 4); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    if (drag?.rect) {
      ctx.fillStyle = C.fg; ctx.globalAlpha = 0.06; ctx.fillRect(...drag.rect);
      ctx.globalAlpha = 0.6; ctx.strokeStyle = C.fg; ctx.lineWidth = 1; ctx.strokeRect(...drag.rect); ctx.globalAlpha = 1;
    }

    // Ruler and section band.
    ctx.fillStyle = C.surface; ctx.fillRect(HEAD, 0, W - HEAD, RULER);
    ctx.fillStyle = C['surface-2']; ctx.fillRect(HEAD, RULER, W - HEAD, BAND);
    ctx.textAlign = 'left'; ctx.font = '400 11px "Courier Prime", monospace'; ctx.fillStyle = C.muted;
    const every = Math.max(1, Math.ceil(40 / (bar * ppb))); // Bar numbers 40 px apart at least.
    for (let b = b0 - (b0 % bar); b <= b1; b += bar) {
      if (b >= 0 && (b / bar) % every === 0) ctx.fillText(String(b / bar + 1), xOf(b) + 4, 10);
    }
    for (let b = b0; b <= b1; b++) {
      ctx.fillStyle = b % bar ? C.line : C.muted;
      ctx.fillRect(Math.round(xOf(b)), b % bar ? RULER - 6 : 0, 1, b % bar ? 6 : RULER);
    }
    ctx.font = '600 11px "Source Serif 4", serif';
    d.sections.forEach((s, k) => {
      const x0 = xOf(s.startBeat), x1 = xOf(s.endBeat);
      if (x1 < HEAD || x0 > W) return;
      ctx.fillStyle = C.bamboo; ctx.globalAlpha = k === o.section() ? 0.45 : 0.2;
      ctx.beginPath(); ctx.roundRect(x0 + 1, RULER + 2, Math.max(2, x1 - x0 - 2), BAND - 4, 4); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = C.fg;
      ctx.save(); ctx.beginPath(); ctx.rect(x0 + 1, RULER, Math.max(0, x1 - x0 - 6), BAND); ctx.clip();
      ctx.fillText(s.name || `Passage ${k + 1}`, x0 + 6, RULER + BAND / 2 + 1); ctx.restore();
    });
    // Comment pins: a small speech box right of the start of each comment. Hovered or open: full ink.
    const open = o.commentRange();
    if (shown) { ctx.fillStyle = C.fg; ctx.globalAlpha = 0.5; ctx.fillRect(xOf(shown.start), TOP - 3, (shown.end - shown.start) * ppb, 2); ctx.globalAlpha = 1; }
    d.comments.forEach((c, k) => {
      const x = xOf(c.startBeat), y = RULER + 3;
      if (x + PIN < HEAD || x > W) return;
      const on = k === hoverPin || (open && open.start === c.startBeat && open.end === c.endBeat);
      ctx.fillStyle = C.fg; ctx.globalAlpha = on ? 1 : 0.65;
      ctx.beginPath(); ctx.roundRect(x + 1, y, PIN, PIN - 2, 2); ctx.moveTo(x + 1, y + PIN - 4); ctx.lineTo(x + 1, y + PIN + 2); ctx.lineTo(x + 6, y + PIN - 2); ctx.fill();
      ctx.fillStyle = C.surface; ctx.fillRect(x + 4, y + 3, PIN - 6, 1); ctx.fillRect(x + 4, y + 6, PIN - 8, 1);
      ctx.globalAlpha = 1;
    });

    // Playhead.
    const px = xOf(head);
    ctx.fillStyle = C.fg; ctx.fillRect(Math.round(px) - 1, RULER, 2, H - RULER);
    ctx.beginPath(); ctx.moveTo(px - 6, RULER - 9); ctx.lineTo(px + 6, RULER - 9); ctx.lineTo(px, RULER); ctx.closePath(); ctx.fill();
    ctx.restore();

    // Header column: note name with octave, string number, hand colour.
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, HEAD, H);
    ctx.fillStyle = C.line; ctx.fillRect(HEAD - 1, 0, 1, H);
    ctx.fillRect(0, TOP - 1, W, 1);
    for (let r = 0; r < N; r++) {
      const i = order[r], s = S[i], y = yOf(r), c = s.hand === 'left' ? C.left : C.right, f = Math.max(0, 1 - (now - flash[i]) / 450);
      ctx.fillStyle = c; ctx.globalAlpha = (focus && r === cursorRow ? 0.16 : 0.07) + 0.4 * f; ctx.fillRect(0, y, HEAD - 1, rowH);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
      ctx.font = `700 ${Math.min(13, rowH * 0.55)}px "Source Serif 4", serif`; ctx.fillStyle = c;
      ctx.fillText(s.name, 8, y + rowH / 2 + 1);
      const w = ctx.measureText(s.name).width;
      ctx.font = `600 ${Math.min(10, rowH * 0.42)}px "Source Serif 4", serif`;
      ctx.fillText(s.octave, 9 + w, y + rowH / 2 + 4);
      ctx.textAlign = 'right'; ctx.fillStyle = C.muted; ctx.fillText(`corde ${i + 1}`, HEAD - 8, y + rowH / 2 + 1);
    }
  }

  setHint(HINTS.idle);
  return {
    draw,
    actions,
    // Call after each change of the draft: drops the ids that no longer exist.
    invalidate() {
      const ids = new Set(o.draft().notes.map((n) => n.id));
      const kept = [...sel].filter((id) => ids.has(id));
      if (kept.length !== sel.size) select(kept);
      dirty = true;
    },
    light(i) { flash[i] = performance.now(); },
    get selection() { return [...sel]; },
    get hasClip() { return clipboard.length > 0; },
    select(ids) { select(ids); },
    refreshHint() { if (!drag) selectionHint(); },
    zoom(f) { zoomAt(f); },
    canZoom(f) { return f > 1 ? ppb < ZOOM.max : ppb > ZOOM.min; },
    fit() {
      const end = Math.max(songEnd(o.draft()), ...o.draft().sections.map((s) => s.endBeat), 4) + 1;
      ppb = Math.min(ZOOM.max, Math.max(ZOOM.min, (W - HEAD - 16) / end));
      setScroll(0);
      o.view?.();
    },
    reveal,
    // Client point under the pin of a comment that starts at `beat`: where its editor opens.
    pinPoint(beat) {
      const r = canvas.getBoundingClientRect();
      return { x: r.left + Math.min(W - 16, Math.max(HEAD, xOf(beat))), y: r.top + TOP };
    },
    // A new draft: empty selection, start of the song, default zoom.
    reset() { sel = new Set(); scroll = 0; ppb = ZOOM.start; drag = null; lastLength = 0; hoverPin = pinClick = -1; dirty = true; selectionHint(); },
  };
}
