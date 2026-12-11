// Studio piano roll on one canvas: the valiha laid flat. One string per row in pitch order (high at the top), time in
// beats. Each string rests on its bridge in the header column; the notes sit on their string as capsules.
// The roll edits the draft only through commands (o.run), so that each gesture is one undo step.
import {
  MIN_LENGTH, TOOLS, pitchOrder, snap, clean, songEnd, notesRange, addNotes, removeNotes, moveNotes, resizeNotes,
  setSections, duplicate, quantize, strum, expand, blockSpan, moveBlocks, shiftBlocks, removeBlocks, repeatBlocks, placeMotif,
} from './studio-model.js';
import { rgb, rgba, hash, soft } from './radial.js';
import { t, tn } from './i18n.js';

const HEAD = 88, RULER = 24, BAND = 28, TOP = RULER + BAND, BRIDGE = HEAD - 14; // BRIDGE: x of the bridge marks.
const EDGE = 6, DRAG = 4, DOUBLE = 400, PIN = 12; // px, px, ms, px (comment pin, right of its start)
const ZOOM = { min: 16, max: 256, step: 1.25, start: 64 };
// Play effects (playback only, none with reduced motion). A note start that the playhead crosses in the view plucks
// its string: the string vibrates (VIBRATE ms) and the note gets a short electric flash (FLASH ms).
const FLASH = 350, VIBRATE = 600; // ms
const MAX_FX = 8; // Live flashes at most: on a dense passage the oldest flash stops. Keeps the roll discreet and fast.
const WAVE = 90, HZ = 8, STEP = 4; // Half wavelength of the vibration (px), its frequency (Hz), px between its points.
const CATCH = 1 / 16; // Beats before the playhead that a jump (play, loop, seek) still counts as crossed.
const PLAYED = 0.3; // Mix with white of the part of a note before the playhead, during playback.
const LAYER_DIM = 0.35; // Opacity of a note above the active layer.
const TAGH = 14; // px, height of the name tag of a block, on the top line of its frame.
const LYR = 30; // px, height of the lyrics band under the rows ("Paroles sur la grille").
// Colour mark of a motif in the name tag of its blocks: the note colours, by the place of the motif in the draft.
const MARKS = ['do', 'sol', 're', 'la', 'mi', 'si', 'fa'].map((n) => `note-${n}`);
// Guarded: the tests import this module in Node, where there is no matchMedia.
const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches;
const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const HINTS = {
  idle: coarse
    ? t('Touchez deux fois pour ajouter une note. Glissez pour sélectionner. Deux doigts pour défiler et zoomer.')
    : t('Double-cliquez pour ajouter une note. Glissez pour sélectionner. Maj+clic pour ajouter à la sélection.'),
  note: t('Glissez pour déplacer. Clic droit pour le menu.'),
  pencil: t('Cliquez pour ajouter une note, glissez pour régler sa durée.'),
  pencilNote: t('Glissez pour déplacer. Clic droit pour supprimer.'),
  strum: t('Appuyez sur une corde et glissez vers le haut ou le bas pour gratter un accord.'),
  edge: t('Glissez le bord pour changer la durée.'),
  ruler: t('Cliquez pour placer la tête de lecture.'),
  band: t('Glissez dans la bande pour créer un passage. Cliquez un passage pour le lire en boucle, clic droit pour le commenter.'),
  pin: t('Cliquez pour modifier le commentaire.'),
  secedge: t('Glissez le bord pour changer le passage.'),
  head: t("Cliquez une corde pour l'entendre."),
  blockHover: t('Cliquez pour choisir le bloc, glissez pour le déplacer, double-cliquez pour modifier son motif.'),
  block: t("Bloc choisi : glissez pour le déplacer, double-cliquez pour modifier son motif. Alt+↑ ou Alt+↓ le décale d'une corde."),
  edit: (name) => t('Motif « {name} » : double-cliquez pour ajouter une note, tous ses blocs suivent. Échap pour terminer.', { name }),
};

let clipboard = null; // Shared by all drafts of the page (copyClip).

// A new note in layer k (1 to 3): the key `layer` for layer 2 or 3 only (layer 1 has no key).
export const withLayer = (n, k) => (k > 1 ? { ...n, layer: k } : n);

// "a et b" ("a and b" in English): two parts of a label.
const and = (a, b) => t('{a} et {b}', { a, b });

// "2 notes et le bloc": the notes and blocks that a command changes, for its label.
export function what(n, b) {
  const parts = [n && tn(n, 'une note', '{n} notes'), b && tn(b, 'le bloc', '{n} blocs')].filter(Boolean);
  return parts.length ? parts.reduce(and) : '';
}

// "2 notes et 1 bloc sélectionnés": the selection, for the status line. '' when nothing is selected.
export function selText(n, b) {
  if (n && b) return t('{notes} et {blocks} sélectionnés', { notes: tn(n, '{n} note', '{n} notes'), blocks: tn(b, '{n} bloc', '{n} blocs') });
  if (n) return tn(n, '{n} note sélectionnée', '{n} notes sélectionnées');
  return b ? tn(b, '{n} bloc sélectionné', '{n} blocs sélectionnés') : '';
}

// Runs the commands one after the other as one command (one undo step). A falsy item is skipped. The label joins the
// labels of the commands that change the draft; createHistory reads it after apply.
export function chain(...cmds) {
  let label = '';
  return {
    get label() { return label; },
    apply(d) {
      const done = [];
      for (const c of cmds.filter(Boolean)) {
        const next = c.apply(d);
        if (next !== d) { done.push(c.label); d = next; }
      }
      label = done.length ? done.reduce(and) : '';
      return d;
    },
  };
}

// The place of item i of a list after item k moves to place `to` (the loop follows its passage).
export const movedIndex = (i, k, to) => (i === k ? to : k < i && i <= to ? i - 1 : to <= i && i < k ? i + 1 : i);

// The span of a repeat: from start to end, rounded up to the grid step, one step at least.
export const repeatSpan = (start, end, grid) => clean(Math.max(1, Math.ceil(clean((end - start) / grid) - 1e-9)) * grid);

// Clipboard: the chosen free notes and blocks, beats from the first start, or null. A block keeps its motif and shift
// (a linked copy in the same draft) and its notes (plain notes in another draft, or when its motif is gone).
export function copyClip(d, ids, bids, tuning) {
  const set = new Set(ids), bset = new Set(bids);
  const notes = d.notes.filter((n) => set.has(n.id)), blocks = (d.blocks ?? []).filter((b) => bset.has(b.id));
  if (!notes.length && !blocks.length) return null;
  const start = Math.min(...notes.map((n) => n.beat), ...blocks.map((b) => b.beat));
  const ex = blocks.length ? expand(d, tuning).notes : [];
  const rel = (n, at) => withLayer({ string: n.string, beat: clean(n.beat - at), length: n.length }, n.layer);
  return {
    uid: d.uid,
    notes: notes.map((n) => rel(n, start)),
    blocks: blocks.map((b) => ({ motif: b.motif, beat: clean(b.beat - start), shift: b.shift,
      notes: ex.filter((n) => n.from?.block === b.id).map((n) => rel(n, b.beat)) })),
  };
}

// Pastes a copy at beat `at` as one command. In the draft `uid` of the copy, a block whose motif exists comes back as
// a linked block; else its notes go in as free notes. uid null (motif edit mode): plain notes only.
export function pasteClip(clip, at, uid) {
  const c = { label: t('coller'), apply(d) {
    const keep = clip.blocks.filter((b) => uid === clip.uid && (d.motifs ?? []).some((m) => m.id === b.motif));
    const notes = [...clip.notes, ...clip.blocks.filter((b) => !keep.includes(b)).flatMap((b) => b.notes.map((n) => ({ ...n, beat: n.beat + b.beat })))];
    c.label = t('coller {what}', { what: what(notes.length, keep.length) });
    let x = notes.length ? addNotes(notes.map((n) => ({ ...n, beat: n.beat + at }))).apply(d) : d;
    for (const b of keep) x = placeMotif(b.motif, at + b.beat, b.shift).apply(x);
    return x;
  } };
  return c;
}

// Time factor of a plucked string: a damped standing wave, 1 at the pluck, 0 from VIBRATE ms. age: ms since the pluck.
// The roll multiplies it by the amplitude and by sin(k x) along the string, so that both ends of the string stay still.
export function vibration(age) {
  if (!(age >= 0 && age < VIBRATE)) return 0;
  return (1 - age / VIBRATE) ** 2 * Math.cos((2 * Math.PI * HZ * age) / 1000);
}

// The syllables of the lyrics on the roll: [{ beat, text, chord }] sorted by beat, from the learner view of a draft
// (draftToLesson: times in seconds, `beat` seconds per beat). A syllable with no note (start null) has no place.
export function lyricMarks(lesson) {
  return (lesson?.lyrics ?? []).flatMap((l) => l.syllables).filter((s) => s.start !== null)
    .map((s) => ({ beat: clean(s.start / lesson.beat), text: s.text, chord: s.chord }));
}

/* o: {
  tuning, C (colour tokens), draft(), run(cmd) -> bool, grid() (step in beats), snap() -> bool,
  tool() -> 'select' | 'pencil' | 'strum', strumBeats() (strum spread in beats), setView(patch),
  playhead(), playing(), seek(beat),
  section() -> index or -1, selectSection(k), loopRange() -> { start, end } | null, warnIds() -> Set,
  pluck(stringIndex), hint(text), menu(clientX, clientY, { section }), undo(), redo(), play(), view() (zoom changed),
  preview() -> draft to draw instead of the draft (live take) | null, cursor() -> { beat, length } (step entry) | null,
  ghost() -> notes drawn as dashed outlines (before "Nettoyer") | null, clean(),
  editComment(k) (click on a comment pin), commentRange() -> { start, end } of the open comment editor | null,
  base() -> the draft with its motifs and blocks (draft() is the motif seen in place in motif edit mode),
  editing() -> the block id of the motif edit mode | null, editMotif(blockId), endMotif(),
  phantom() -> notes drawn as a preview of a result (arpeggio, motif dropped on the roll) | null,
  layer() -> 1 | 2 | 3: the active layer (new notes get it; the notes above it are dimmed), layerKey(k) (Shift+1 to Shift+3),
  lyrics() -> the learner view of the draft when the lyrics band shows (draftToLesson) | null
} */
export function createRoll(canvas, o) {
  const ctx = canvas.getContext('2d');
  const S = o.tuning.strings, { order, rank } = pitchOrder(o.tuning), N = order.length;
  let W = 0, H = 0, rowH = 24, ppb = ZOOM.start, scroll = 0;
  let sel = new Set(), bsel = new Set(), drag = null, dirty = true, hint = '', cursorRow = Math.floor(N / 2), lastLength = 0;
  let lastClick = { t: 0, x: 0, y: 0, kind: '' }, lastHead = -1, hoverPin = -1, pinClick = -1;
  const flash = S.map(() => -1e4); // Frame time of the last light(i) of each string: glow on its bridge.
  const plucked = S.map(() => -1e4); // Frame time of the last pluck of each string (playhead or light): vibration.
  const fx = Array.from({ length: MAX_FX }, () => ({ n: null, t: -1e4 })); // Ring of live flashes, no allocation.
  let fxNext = 0, fxEnd = 0, wasPlaying = false;
  let foot = 0, lyrL = null, lyrV = []; // foot: height of the lyrics band (0 when hidden); lyrV: lyricMarks of lyrL.
  const pointers = new Map();

  new ResizeObserver(() => {
    const d = devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    rowH = Math.max(14, (H - TOP - foot) / N);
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
  const base = () => o.base?.() ?? o.draft();
  const layer = () => o.layer?.() ?? 1;
  const editing = () => o.editing?.() ?? null;
  const maxScroll = () => Math.max(0, Math.max(songEnd(base()), o.playhead()) + 16 - (W - HEAD) / ppb);
  const setScroll = (b) => { scroll = Math.min(maxScroll(), Math.max(0, b)); dirty = true; };

  function noteAt(x, y) {
    const notes = o.draft().notes;
    for (let k = notes.length - 1; k >= 0; k--) {
      const n = notes[k], x0 = xOf(n.beat), x1 = xOf(n.beat + n.length), y0 = yOf(rank[n.string]);
      if (x >= x0 && x <= x1 && y >= y0 && y < y0 + rowH) return { note: n, edge: x >= Math.max(x0 + (x1 - x0) / 2, x1 - EDGE) };
    }
    return null;
  }

  // The blocks of a draft with their notes, span, rows, motif name and colour mark. Kept for the last draft object.
  let geoD = null, geoV = [];
  function geo(d) {
    if (d === geoD) return geoV;
    const by = new Map(), motifs = d.motifs ?? [];
    for (const n of (d.blocks ?? []).length ? expand(d, o.tuning).notes : []) {
      if (n.from) by.set(n.from.block, [...(by.get(n.from.block) ?? []), n]);
    }
    geoV = (d.blocks ?? []).map((b) => {
      const notes = by.get(b.id) ?? [], rows = notes.map((n) => rank[n.string]), k = motifs.findIndex((m) => m.id === b.motif);
      return { b, notes, span: blockSpan(d, b), lo: rows.length ? Math.min(...rows) : 0, hi: rows.length ? Math.max(...rows) : N - 1,
        name: motifs[k]?.name ?? '', mark: Math.max(0, k), tw: TAGH };
    });
    geoD = d;
    return geoV;
  }
  // Frame of a block in px: the span of the block over the rows of its notes; ty: top of its name tag.
  function box(g) {
    const x0 = xOf(g.span.start), x1 = xOf(g.span.end), y0 = yOf(g.hi) + 2, y1 = yOf(g.lo) + rowH - 2;
    return { x0, x1, y0, y1, ty: Math.max(TOP + 1, y0 - TAGH / 2) };
  }
  // Frame of the open block in motif edit mode: its place and the motif notes as they are now (notes: the view).
  function openBox(g, notes) {
    const rows = notes.map((n) => rank[n.string]);
    return box({ ...g, span: { start: g.b.beat, end: Math.max(g.span.end, ...notes.map((n) => n.beat + n.length)) },
      lo: rows.length ? Math.min(...rows) : g.lo, hi: rows.length ? Math.max(...rows) : g.hi });
  }
  // Block under (x, y): its frame or its name tag, the last one drawn first. Not in motif edit mode.
  function blockAt(x, y) {
    if (editing() !== null) return null;
    const list = geo(o.draft());
    for (let k = list.length - 1; k >= 0; k--) {
      const g = list[k], f = box(g);
      if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1) return g;
      if (x >= f.x0 && x <= f.x0 + g.tw && y >= f.ty && y <= f.ty + TAGH) return g;
    }
    return null;
  }
  // The note of a block under (x, y), to pluck it.
  const blockNoteAt = (g, x, y) => g.notes.find((n) => x >= xOf(n.beat) && x <= xOf(n.beat + n.length) && rowAt(y) === rank[n.string]);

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
  function idleHint() {
    const id = editing();
    if (id !== null) return HINTS.edit(geo(base()).find((g) => g.b.id === id)?.name ?? '');
    return o.tool() === 'select' ? HINTS.idle : HINTS[o.tool()];
  }
  function selectionHint() {
    const n = sel.size, b = bsel.size;
    if (!n && !b) return setHint(idleHint());
    setHint(!n && b === 1 ? HINTS.block : t('{selection}. Flèches pour déplacer, Suppr pour supprimer.', { selection: selText(n, b) }));
  }
  function select(ids, bids = []) { sel = new Set(ids); bsel = new Set(editing() === null ? bids : []); dirty = true; selectionHint(); }
  const selected = () => o.draft().notes.filter((n) => sel.has(n.id));
  // Runs a command, then selects what it adds (notes and blocks found by id). keep: the selection stays too.
  function run(cmd, keep = false) {
    const d0 = o.draft(), n0 = new Set(d0.notes.map((n) => n.id)), b0 = new Set((d0.blocks ?? []).map((b) => b.id));
    if (!o.run(cmd)) return false;
    const d = o.draft(), ns = d.notes.filter((n) => !n0.has(n.id)).map((n) => n.id);
    const bs = editing() === null ? (d.blocks ?? []).filter((b) => !b0.has(b.id)).map((b) => b.id) : [];
    select(keep ? [...sel, ...ns] : ns, keep ? [...bsel, ...bs] : bs);
    return true;
  }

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
    if (run(addNotes([withLayer({ string, beat: cell(beat, step(e)), length: lastLength || o.grid() }, layer())]))) {
      o.pluck(string);
      cursorRow = rank[string];
    }
  }
  // The selected notes and blocks move as one group, one command. dRow plucks the first string that moves.
  function moveBy(dBeat, dRow, label) {
    const ids = [...sel], bids = [...bsel];
    let c = chain(ids.length && moveNotes(ids, dBeat, dRow, o.tuning), bids.length && (dBeat ? moveBlocks(bids, dBeat, dRow, o.tuning) : shiftBlocks(bids, dRow, o.tuning)));
    if (label && ids.length && !bids.length) c = { label: t("décaler {what} d'une corde", { what: what(ids.length, 0) }), apply: c.apply };
    if ((!ids.length && !bids.length) || !o.run(c)) return;
    const first = selected()[0] ?? geo(o.draft()).find((g) => bsel.has(g.b.id))?.notes[0];
    if (dRow && first) { o.pluck(first.string); cursorRow = rank[first.string]; }
    reveal(Math.min(notesRange(o.draft(), ids)?.start ?? Infinity, ...(o.draft().blocks ?? []).filter((b) => bsel.has(b.id)).map((b) => b.beat)));
  }
  const actions = {
    copy() { clipboard = copyClip(o.draft(), [...sel], [...bsel], o.tuning) ?? clipboard; },
    cut() {
      const clip = copyClip(o.draft(), [...sel], [...bsel], o.tuning);
      if (!clip) return;
      clipboard = clip;
      const c = chain(removeNotes([...sel]), removeBlocks([...bsel]));
      if (o.run({ label: t('couper {what}', { what: what(sel.size, bsel.size) }), apply: c.apply })) select([]);
    },
    paste() {
      if (!clipboard) return;
      const at = snap(o.playhead(), step());
      if (run(pasteClip(clipboard, at, editing() === null ? o.draft().uid : null))) reveal(at);
    },
    // Notes: a copy right after the selection. Blocks: a linked copy right after each one.
    duplicate() {
      if (!sel.size && !bsel.size) return;
      if (!run(chain(sel.size && duplicate([...sel]), bsel.size && repeatBlocks([...bsel], 2)))) return;
      const r = notesRange(o.draft(), [...sel]);
      if (r) reveal(r.start);
    },
    remove() { if ((sel.size || bsel.size) && o.run(chain(removeNotes([...sel]), removeBlocks([...bsel])))) select([]); },
    quantize() { if (sel.size) o.run(quantize([...sel], o.grid())); },
    strum(direction) { if (sel.size > 1) o.run(strum([...sel], direction, o.strumBeats(), o.tuning)); },
    // "Décaler vers l'aigu" (1) or "vers le grave" (-1): one string in pitch order, notes and blocks.
    shift(dir) { moveBy(0, dir, true); },
    selectAll() { select(o.draft().notes.map((n) => n.id), editing() === null ? (o.draft().blocks ?? []).map((b) => b.id) : []); },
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
    if (p.y < RULER || p.y >= H - foot) {
      drag.kind = 'seek';
      o.seek(Math.max(0, snap(beatAt(p.x), step(e))));
    } else if (p.y < TOP) {
      if (editing() !== null) { drag = null; return; } // The banner of the motif edit mode lies over the band.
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
      const hit = noteAt(p.x, p.y), blk = hit ? null : blockAt(p.x, p.y);
      if (blk) {
        // A block: its note or its frame chooses the whole block. Shift toggles it; a drag moves the selection.
        const note = blockNoteAt(blk, p.x, p.y);
        if (note) { o.pluck(note.string); cursorRow = rank[note.string]; }
        if (e.shiftKey) {
          const next = new Set(bsel);
          if (!next.delete(blk.b.id)) next.add(blk.b.id);
          select(sel, next);
          drag = null;
        } else {
          const was = bsel.has(blk.b.id);
          if (!was) select([], [blk.b.id]);
          Object.assign(drag, { kind: 'move', block: blk.b, ids: [...sel], bids: [...bsel], was });
        }
      } else if (!hit && o.tool() === 'pencil') {
        // Pencil tool: a new note at the pointer, the drag sets its length.
        const string = order[rowAt(p.y)];
        Object.assign(drag, { kind: 'draw', beat: cell(beatAt(p.x), step(e)), length: lastLength || o.grid(), rows: [rank[string]] });
        o.pluck(string);
        cursorRow = rank[string];
        newNotes();
      } else if (!hit) {
        Object.assign(drag, { kind: 'marquee', base: e.shiftKey ? new Set(sel) : new Set(), bbase: e.shiftKey ? new Set(bsel) : new Set() });
      } else if (e.shiftKey) {
        const next = new Set(sel);
        if (!next.delete(hit.note.id)) next.add(hit.note.id);
        select(next, bsel);
        drag = null;
      } else {
        const was = sel.has(hit.note.id);
        if (!was) select([hit.note.id]);
        Object.assign(drag, { kind: hit.edge ? 'resize' : 'move', anchor: hit.note, ids: [...sel], bids: [...bsel], was, string: hit.note.string });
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
    const notes = drag.rows.map((r, k) => withLayer({ string: order[r], beat: snap(drag.beat + k * spread, 0), length: drag.length }, layer()));
    drag.cmd = addNotes(notes, notes.length > 1 ? tn(notes.length, 'gratter {n} note', 'gratter {n} notes') : undefined);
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
      // The notes and the blocks of the selection move as one group: beat (snapped on the grabbed item) and rows.
      const a = drag.anchor ?? drag.block, db = snap(a.beat + beatAt(p.x) - beatAt(drag.x0), g) - a.beat, dr = rowAt(p.y) - rowAt(drag.y0);
      drag.cmd = chain(drag.ids.length && moveNotes(drag.ids, db, dr, o.tuning), drag.bids.length && moveBlocks(drag.bids, db, dr, o.tuning));
      drag.preview = drag.cmd.apply(d);
      const s = drag.anchor && drag.preview.notes.find((n) => n.id === a.id).string;
      if (s !== undefined && s !== drag.string) { drag.string = s; o.pluck(s); }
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
      const ids = new Set(drag.base), bids = new Set(drag.bbase);
      for (const n of d.notes) {
        const nx = xOf(n.beat), ny = yOf(rank[n.string]);
        if (nx < x1 && xOf(n.beat + n.length) > x0 && ny < y1 && ny + rowH > y0) ids.add(n.id);
      }
      if (editing() === null) {
        for (const b of geo(d)) {
          const f = box(b);
          if (f.x0 < x1 && f.x1 > x0 && f.y0 < y1 && f.y1 > y0) bids.add(b.b.id);
        }
      }
      sel = ids;
      bsel = bids;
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
      next = end > start ? [...list, { name: t('Passage {n}', { n: list.length + 1 }), startBeat: start, endBeat: end }] : null;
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
    const pin = editing() === null ? pinAt(p.x, p.y) : -1;
    if (pin !== hoverPin) { hoverPin = pin; dirty = true; }
    if (pin >= 0) { canvas.style.cursor = 'pointer'; return setHint(HINTS.pin); }
    if (p.y < RULER || p.y >= H - foot) { canvas.style.cursor = 'pointer'; return setHint(HINTS.ruler); }
    if (p.y < TOP) {
      const hit = sectionAt(p.x);
      canvas.style.cursor = hit?.edge ? 'ew-resize' : hit ? 'pointer' : 'copy';
      return setHint(hit?.edge ? HINTS.secedge : HINTS.band);
    }
    if (p.x < HEAD) { canvas.style.cursor = 'pointer'; return setHint(HINTS.head); }
    const tool = o.tool();
    if (tool === 'strum') { canvas.style.cursor = 'ns-resize'; return setHint(HINTS.strum); }
    const hit = noteAt(p.x, p.y), blk = hit ? null : blockAt(p.x, p.y);
    canvas.style.cursor = hit ? (hit.edge ? 'ew-resize' : 'grab') : blk ? 'grab' : tool === 'pencil' ? 'crosshair' : 'default';
    if (hit) setHint(hit.edge ? HINTS.edge : tool === 'pencil' ? HINTS.pencilNote : HINTS.note);
    else if (blk && !bsel.has(blk.b.id)) setHint(HINTS.blockHover);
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
      run(g.cmd);
      return;
    }
    if (!g.moved) {
      // Second click near the first one on empty space or on a block, within DOUBLE ms: a double click (or tap).
      const p = point(e), now = performance.now(), kind = g.block ? 'block' : g.kind, counts = kind === 'marquee' || kind === 'block';
      const twice = counts && lastClick.kind === kind && now - lastClick.t < DOUBLE && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 8;
      if (counts) lastClick = twice ? { t: 0, x: 0, y: 0, kind: '' } : { t: now, x: p.x, y: p.y, kind };
      if (g.kind === 'marquee') {
        if (twice) add(order[rowAt(p.y)], beatAt(p.x), e);
        else if (!g.shift) select([]);
      } else if (g.kind === 'move' && g.block && twice) {
        o.editMotif?.(g.block.id);
      } else if (g.kind === 'pin') {
        pinClick = g.k; // The editor opens on the click that follows, after the browser closes the open popovers.
      } else if (g.kind === 'section') {
        o.selectSection(o.section() === g.k ? -1 : g.k);
      } else if (g.kind === 'newsection') {
        o.selectSection(-1);
      } else if ((g.kind === 'move' || g.kind === 'resize') && g.was && sel.size + bsel.size > 1) {
        if (g.block) select([], [g.block.id]); else select([g.anchor.id]); // A click in a group selects this item only.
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
    if (!drag) setHint(sel.size || bsel.size ? hint : idleHint());
  });
  canvas.addEventListener('click', () => {
    const k = pinClick;
    pinClick = -1;
    if (k >= 0) o.editComment(k);
  });

  // The menu gets the section under the pointer when the right click is in the section band (-1 elsewhere).
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = point(e), hit = p.y >= TOP && p.x >= HEAD ? noteAt(p.x, p.y) : null, blk = !hit && p.y >= TOP && p.x >= HEAD ? blockAt(p.x, p.y) : null;
    if (hit && o.tool() === 'pencil') { o.run(removeNotes([hit.note.id])); return; }
    if (hit && !sel.has(hit.note.id)) select([hit.note.id]);
    if (blk && !bsel.has(blk.b.id)) select([], [blk.b.id]);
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
    else if (e.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) actions.shift(key === 'ArrowUp' ? 1 : -1);
    else if (e.shiftKey && digit) o.layerKey?.(digit);
    else if (key === 'Delete' || key === 'Backspace') actions.remove();
    else if (digit) o.setView({ tool: TOOLS[digit - 1] });
    else if (key === 'g') o.setView({ snap: !o.snap() });
    else if (key === 'q') actions.quantize();
    else if (key === 'n') o.clean();
    else if (key === 's') actions.strum(e.shiftKey ? 'down' : 'up');
    else if (key === 'Escape') {
      if (sel.size || bsel.size) select([]);
      else if (editing() !== null) o.endMotif?.();
      else return;
    }
    else if (key === ' ') o.play();
    else if (key === 'Home') { o.seek(0); setScroll(0); }
    else if (key === 'Enter') { add(order[cursorRow], o.playhead()); reveal(o.playhead()); }
    else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const dir = key === 'ArrowLeft' ? -1 : 1;
      if (!sel.size && !bsel.size) { const b = Math.max(0, snap(o.playhead() + dir * g, g)); o.seek(b); reveal(b); }
      else if (e.shiftKey) { if (sel.size) o.run(resizeNotes([...sel], dir * g)); }
      else moveBy(dir * g, 0);
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const dir = key === 'ArrowUp' ? 1 : -1;
      if (sel.size || bsel.size) moveBy(0, dir);
      else { cursorRow = Math.min(N - 1, Math.max(0, cursorRow + dir)); pluckRow(cursorRow); }
    } else return;
    e.preventDefault();
    e.stopPropagation();
    dirty = true;
  });
  canvas.addEventListener('focus', () => { dirty = true; });
  canvas.addEventListener('blur', () => { dirty = true; });

  /* ---------- Drawing ---------- */
  // The text cut to max px with an ellipsis (with the current font). Kept per text and width.
  const fitted = new Map();
  function fitText(text, max) {
    const k = `${text}|${Math.round(max)}`;
    if (!fitted.has(k)) {
      let v = text;
      if (ctx.measureText(v).width > max) {
        while (v && ctx.measureText(`${v}…`).width > max) v = v.slice(0, -1);
        v = v ? `${v.trimEnd()}…` : '';
      }
      if (fitted.size > 400) fitted.clear();
      fitted.set(k, v);
    }
    return fitted.get(k);
  }
  const mid = (row) => Math.round(yOf(row) + rowH / 2) + 0.5; // y of the string of a row, on a pixel centre.
  const capsule = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  // A string from the bridge to the right edge. a: amplitude of the vibration (px), k: wave number (rad per px).
  function stringLine(y, a, k) {
    ctx.beginPath(); ctx.moveTo(HEAD, y);
    if (a) for (let x = STEP; x < W - HEAD; x += STEP) ctx.lineTo(HEAD + x, y + a * Math.sin(k * x));
    ctx.lineTo(W, y); ctx.stroke();
  }

  // A broken line of lightning from (x1, y1) to (x2, y2): a random walk held at both ends, as in radial.js.
  function jag(x1, y1, x2, y2, amp, segs, seed) {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    let w = 0;
    for (let j = 1; j < segs; j++) {
      const v = j / segs;
      w = 0.5 * w + (hash(seed + j) - 0.5) * 2 * amp * Math.sin(Math.PI * v);
      ctx.lineTo(x1 + dx * v + nx * w, y1 + dy * v + ny * w);
    }
    ctx.lineTo(x2, y2); ctx.stroke();
  }

  // Electric flash of a plucked note, as a hit of the radial notes: warm light and a shock wave on its head, arcs with
  // a white core along the note, short bolts out of the head. q: 0 to 1 over FLASH ms. h: height of a note.
  function electric(n, q, h, flick) {
    const x = xOf(n.beat) + h * 0.35, y = mid(rank[n.string]), col = o.C[S[n.string].hand], e = 1 - q, core = rgba(col, 1, 0.9);
    const R = h * (1.2 + 2 * q);
    ctx.globalAlpha = 0.7 * e; ctx.drawImage(soft(o.C.glow), x - R, y - R, 2 * R, 2 * R);
    ctx.globalAlpha = e; ctx.strokeStyle = col; ctx.lineWidth = 2 * e;
    ctx.beginPath(); ctx.arc(x, y, h * (0.5 + 1.6 * q), 0, 2 * Math.PI); ctx.stroke();
    const end = Math.min(xOf(n.beat + n.length) - h * 0.35, W), segs = Math.min(200, Math.max(3, Math.round((end - x) / 10)));
    if (end > x + 8) {
      for (let i = 0; i < 2; i++) {
        const seed = n.id * 31 + i * 17 + flick;
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; jag(x, y, end, y, h * 0.45, segs, seed);
        ctx.strokeStyle = core; ctx.lineWidth = 0.8; jag(x, y, end, y, h * 0.45, segs, seed);
      }
    }
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const g = n.id * 13 + i, dir = Math.PI + (hash(g) - 0.5) * Math.PI * 1.6, d = h * (0.5 + 1.4 * (1 - e * e)), l = 7 * e;
      const cx = Math.cos(dir), cy = Math.sin(dir), r0 = Math.max(h * 0.4, d - l);
      ctx.strokeStyle = i % 2 ? core : col;
      jag(x + cx * r0, y + cy * r0, x + cx * d, y + cy * d, 1.5, 3, g + flick);
    }
  }

  function pluckedBy(n, now) {
    plucked[n.string] = now;
    const f = fx[fxNext];
    f.n = n; f.t = now;
    fxNext = (fxNext + 1) % MAX_FX;
    fxEnd = now + VIBRATE;
  }

  function draw(now) {
    if (!W) return;
    const playing = o.playing(), lit = flash.some((x) => now - x < 450), head = o.playhead();
    if (!dirty && !playing && !lit && now >= fxEnd && head === lastHead) return;
    const prev = wasPlaying && head >= lastHead ? lastHead : -1;
    dirty = false;
    lastHead = head;
    const L = o.lyrics?.() ?? null;
    if (L !== lyrL) { lyrL = L; lyrV = lyricMarks(L); }
    foot = L ? LYR : 0;
    rowH = Math.max(14, (H - TOP - foot) / N);
    wasPlaying = playing;
    const C = o.C, d = drag?.preview ?? o.preview() ?? o.draft(), g = o.grid(), bar = d.beatsPerBar, motion = !still?.matches;
    // Blocks. Motif edit mode: d is the motif seen in place (editable); the rest of the draft is dimmed behind it, the
    // blocks of the same motif less than the others.
    const edit = editing(), blocks = geo(edit === null ? d : base()), open = edit === null ? null : blocks.find((x) => x.b.id === edit);
    const kin = new Set(open ? blocks.filter((x) => x.b.motif === open.b.motif).map((x) => x.b.id) : []);
    const back = edit === null ? blocks.flatMap((x) => x.notes) : [...base().notes, ...blocks.filter((x) => x !== open).flatMap((x) => x.notes)];
    const dim = (n) => (edit === null ? 1 : n.from && kin.has(n.from.block) ? 0.5 : 0.22);
    const openIds = new Map(open?.notes.map((n) => [n.from.note, n.id])); // Motif note id -> expanded id (warnings).
    if (playing) { const x = xOf(head); if (x > W - 24 || x < HEAD) setScroll(head - 0.5); }
    if (playing && motion) {
      // Beats crossed since the last frame. A jump back or the start of playback counts the last CATCH beats, inside
      // the loop range: the notes that the studio plays.
      const from = prev >= 0 ? prev : Math.max(head - CATCH, o.loopRange()?.start ?? 0);
      for (const n of [...d.notes, ...back]) {
        if (n.beat < from || n.beat >= head) continue;
        const x = xOf(n.beat);
        if (x >= HEAD && x <= W) pluckedBy(n, now);
      }
    }
    const warn = o.warnIds(), focus = document.activeElement === canvas;
    const b0 = Math.max(0, Math.floor(scroll)), b1 = beatAt(W);
    const h = Math.max(10, Math.min(18, rowH * 0.5)), rad = h / 2; // Height of a note capsule.
    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.beginPath(); ctx.rect(HEAD, 0, W - HEAD, H); ctx.clip();

    // The keyboard row, when the roll has the focus: a light band in hand colour.
    if (focus) { ctx.fillStyle = C[S[order[cursorRow]].hand]; ctx.globalAlpha = 0.08; ctx.fillRect(HEAD, yOf(cursorRow), W - HEAD, rowH); }
    // Loop range.
    const loop = o.loopRange();
    if (loop) { ctx.fillStyle = C.bamboo; ctx.globalAlpha = 0.07; ctx.fillRect(xOf(loop.start), TOP, (loop.end - loop.start) * ppb, H - TOP); }
    // The range of the hovered comment pin, else of the comment in the editor: light over the rows (and a line at the
    // bottom of the band, drawn with the pins).
    const hc = d.comments[hoverPin], shown = hc ? { start: hc.startBeat, end: hc.endBeat } : o.commentRange();
    if (shown) { ctx.fillStyle = C.fg; ctx.globalAlpha = 0.05; ctx.fillRect(xOf(shown.start), TOP, (shown.end - shown.start) * ppb, H - TOP); }

    // Grid, vertical lines only (the strings are the rows): grid steps dotted (12 px apart at least), beats, bars.
    ctx.lineWidth = 1;
    if (g < 1 && g * ppb >= 12) {
      ctx.beginPath();
      for (let k = Math.ceil(scroll / g); k * g <= b1; k++) {
        if (!Number.isInteger(clean(k * g))) { const x = Math.round(xOf(k * g)) + 0.5; ctx.moveTo(x, TOP); ctx.lineTo(x, H); }
      }
      ctx.strokeStyle = C.line; ctx.globalAlpha = 0.8; ctx.setLineDash([1.5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    for (let b = b0; b <= b1; b++) {
      ctx.fillStyle = b % bar ? C.line : C.muted; ctx.globalAlpha = b % bar ? 0.8 : 0.45;
      ctx.fillRect(Math.round(xOf(b)), TOP, 1, H - TOP);
    }
    ctx.globalAlpha = 1;

    // Step entry cursor: one column at the playhead, one entry length wide, across the strings.
    const cur = o.cursor();
    if (cur) {
      const x = xOf(cur.beat), w = Math.max(3, cur.length * ppb - 1);
      ctx.fillStyle = C.bamboo; ctx.globalAlpha = 0.08; ctx.fillRect(x, TOP, w, H - TOP);
      ctx.strokeStyle = C.bamboo; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.strokeRect(x + 0.75, TOP + 0.75, w - 1.5, H - TOP - 1.5);
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }

    // Blocks: a light bamboo area over the rows and the span of their notes (the open block a little more).
    for (const x of blocks) {
      const f = x === open ? openBox(x, d.notes) : box(x);
      if (f.x1 < HEAD || f.x0 > W) continue;
      ctx.fillStyle = C.bamboo; ctx.globalAlpha = x === open ? 0.14 : edit === null ? 0.09 : 0.04;
      capsule(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0, 5); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Strings: a thin bamboo line over a fine shade line (light by day, dark by night). Low strings are thicker.
    // A string plucked by the playhead vibrates as a damped standing wave between the bridge and the right edge.
    const amp = Math.min(2.5, rowH * 0.07), k = (Math.PI * Math.max(1, Math.round((W - HEAD) / WAVE))) / (W - HEAD);
    for (let r = 0; r < N; r++) {
      const y = mid(r), lw = Math.max(1, 1.8 - 0.05 * r), a = motion ? amp * vibration(now - plucked[order[r]]) : 0;
      ctx.strokeStyle = C['on-accent']; ctx.globalAlpha = 0.85; ctx.lineWidth = 1; stringLine(y + lw / 2 + 0.6, a, k);
      ctx.strokeStyle = C.bamboo; ctx.globalAlpha = 0.75; ctx.lineWidth = lw; stringLine(y, a, k);
    }
    ctx.globalAlpha = 1;

    // Notes: capsules on their string in hand colour, the name inside when the note is 24 px wide or more. During
    // playback, the part of each note before the playhead is lighter (played). A note above the active layer is dimmed
    // (LAYER_DIM); a note of layer 2 or 3 has its layer number at its start when it is 14 px wide or more.
    const lite = playing ? { left: rgba(C.left, 1, PLAYED), right: rgba(C.right, 1, PLAYED) } : null;
    const nameFont = `600 ${h > 14 ? 12 : 10.5}px "Source Serif 4", serif`, numSize = h > 14 ? 11 : 9.5;
    const numFont = `700 ${numSize}px "Courier Prime", monospace`, numW = numSize * 0.6 + 4; // Monospace digit and a gap.
    ctx.font = nameFont; ctx.textAlign = 'left';
    const active = layer();
    // a: opacity (dimmed in motif edit mode), on: selected, warned: dashed outline.
    const note = (n, a, on, warned) => {
      const x0 = xOf(n.beat), x1 = xOf(n.beat + n.length);
      if (x1 < HEAD || x0 > W) return;
      const s = S[n.string], y = mid(rank[n.string]) - rad, w = Math.max(6, x1 - x0 - 1.5), r = Math.min(rad, w / 2);
      const k = n.layer ?? 1, num = k > 1 && w >= 14;
      let tx = x0 + Math.max(num ? 4 : 6, h * (num ? 0.3 : 0.42));
      ctx.globalAlpha = k > active ? a * LAYER_DIM : a;
      ctx.fillStyle = C[s.hand]; capsule(x0, y, w, h, r); ctx.fill();
      if (lite && head > n.beat) {
        const pw = Math.min(w, (head - n.beat) * ppb);
        ctx.fillStyle = lite[s.hand]; capsule(x0, y, pw, h, Math.min(r, pw / 2)); ctx.fill();
      }
      ctx.fillStyle = C['on-accent'];
      if (num) { ctx.font = numFont; ctx.fillText(String(k), tx, y + rad + 0.5); ctx.font = nameFont; tx += numW; }
      if (w >= (num ? 34 : 24)) ctx.fillText(s.name, tx, y + rad + 0.5);
      ctx.globalAlpha = a;
      if (on) { ctx.strokeStyle = C.fg; ctx.lineWidth = 2; capsule(x0 - 3, y - 3, w + 6, h + 6, r + 3); ctx.stroke(); }
      else if (warned) { ctx.strokeStyle = C.bamboo; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); capsule(x0 - 3, y - 3, w + 6, h + 6, r + 3); ctx.stroke(); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
    };
    for (const n of back) note(n, dim(n), false, edit === null && warn.has(n.id));
    for (const n of d.notes) note(n, 1, sel.has(n.id), warn.has(edit === null ? n.id : openIds.get(n.id)));
    // Frame of each block and its name tag: the motif name, the shift ("+2"), a dot in the colour of the motif (the
    // linked blocks share it). Selected or open: outline in ink.
    ctx.font = '600 10.5px "Source Serif 4", serif';
    for (const x of blocks) {
      const f = x === open ? openBox(x, d.notes) : box(x), on = x === open || bsel.has(x.b.id);
      if (f.x1 < HEAD || f.x0 > W) continue;
      const a = edit === null || x === open ? 1 : kin.has(x.b.id) ? 0.5 : 0.25;
      ctx.globalAlpha = on ? a : a * 0.6; ctx.strokeStyle = on ? C.fg : C.bamboo; ctx.lineWidth = on ? 2 : 1;
      capsule(f.x0 + 0.5, f.y0 + 0.5, f.x1 - f.x0 - 1, f.y1 - f.y0 - 1, 5); ctx.stroke();
      const label = x.name + (x.b.shift ? ` ${x.b.shift > 0 ? '+' : '-'}${Math.abs(x.b.shift)}` : '');
      x.tw = Math.max(TAGH, Math.min(ctx.measureText(label).width + 24, f.x1 - f.x0 - 2));
      ctx.globalAlpha = a; ctx.fillStyle = C['surface-2']; capsule(f.x0 + 1, f.ty, x.tw, TAGH, 4); ctx.fill();
      ctx.strokeStyle = on ? C.fg : C.bamboo; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = C[MARKS[x.mark % MARKS.length]]; ctx.beginPath(); ctx.arc(f.x0 + 9, f.ty + TAGH / 2, 3.5, 0, 2 * Math.PI); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.rect(f.x0 + 1, f.ty, x.tw - 3, TAGH); ctx.clip();
      ctx.fillStyle = C.fg; ctx.fillText(fitText(label, x.tw - 21), f.x0 + 16, f.ty + TAGH / 2 + 0.5); ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Preview of a result (arpeggio panel, motif dropped on the roll): light capsules with a dashed outline.
    const phantom = o.phantom?.();
    if (phantom) {
      ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
      for (const n of phantom) {
        const x0 = xOf(n.beat), w = Math.max(6, n.length * ppb - 1.5), y = mid(rank[n.string]) - rad, r = Math.min(rad, w / 2);
        ctx.fillStyle = C[S[n.string].hand]; ctx.globalAlpha = 0.35; capsule(x0, y, w, h, r); ctx.fill();
        ctx.strokeStyle = C.fg; ctx.globalAlpha = 0.7; ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    // The notes before "Nettoyer", as dashed outlines.
    const ghost = o.ghost();
    if (ghost) {
      ctx.strokeStyle = C.fg; ctx.lineWidth = 1; ctx.globalAlpha = 0.5; ctx.setLineDash([3, 3]);
      for (const n of ghost) {
        const x0 = xOf(n.beat), w = Math.max(6, n.length * ppb - 1.5);
        capsule(x0, mid(rank[n.string]) - rad, w, h, Math.min(rad, w / 2)); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.setLineDash([]);
    }
    // Flashes of the notes plucked by the playhead, over the strings only. Dark theme: they add their light.
    if (now < fxEnd) {
      const flick = Math.floor(now / 62.5) * 101; // The arcs change 16 times per second: they crackle.
      ctx.save();
      ctx.beginPath(); ctx.rect(HEAD, TOP, W - HEAD, H - TOP); ctx.clip();
      ctx.globalCompositeOperation = rgb(C.fg).reduce((m, v) => m + v, 0) / 3 > 128 ? 'lighter' : 'source-over';
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const f of fx) { const q = (now - f.t) / FLASH; if (f.n && q >= 0 && q < 1) electric(f.n, q, h, flick); }
      ctx.restore();
    }
    if (drag?.rect) {
      ctx.fillStyle = C.fg; ctx.globalAlpha = 0.06; ctx.fillRect(...drag.rect);
      ctx.globalAlpha = 0.6; ctx.strokeStyle = C.fg; ctx.lineWidth = 1; ctx.strokeRect(...drag.rect); ctx.globalAlpha = 1;
    }

    // Ruler: bar numbers, bar ticks and beat ticks.
    ctx.fillStyle = C['surface-2']; ctx.fillRect(HEAD, 0, W - HEAD, RULER);
    ctx.textAlign = 'left'; ctx.font = '700 11px "Courier Prime", monospace'; ctx.fillStyle = C.muted;
    const every = Math.max(1, Math.ceil(40 / (bar * ppb))); // Bar numbers 40 px apart at least.
    for (let b = b0 - (b0 % bar); b <= b1; b += bar) {
      if (b >= 0 && (b / bar) % every === 0) ctx.fillText(String(b / bar + 1), xOf(b) + 5, RULER / 2);
    }
    for (let b = b0; b <= b1; b++) {
      ctx.fillStyle = b % bar ? C.line : C.muted;
      ctx.fillRect(Math.round(xOf(b)), b % bar ? RULER - 6 : 4, 1, b % bar ? 6 : RULER - 4);
    }
    ctx.fillStyle = C.line; ctx.fillRect(HEAD, RULER - 1, W - HEAD, 1);
    // Section band: a thin bracket from the start to the end of each passage, and its name on a light tag.
    ctx.font = '600 11px "Source Serif 4", serif';
    const tagH = BAND - 13, yb = TOP - 7;
    d.sections.forEach((s, k) => {
      const x0 = xOf(s.startBeat), x1 = xOf(s.endBeat), on = k === o.section();
      if (x1 < HEAD || x0 > W) return;
      ctx.strokeStyle = C.bamboo; ctx.globalAlpha = on ? 1 : 0.5; ctx.lineWidth = on ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x0 + 1.5, RULER + 4); ctx.lineTo(x0 + 1.5, yb); ctx.lineTo(Math.max(x0 + 1.5, x1 - 2), yb); ctx.stroke();
      const name = s.name || t('Passage {n}', { n: k + 1 }), tw = Math.min(ctx.measureText(name).width + 12, x1 - x0 - 8);
      if (tw < 14) { ctx.globalAlpha = 1; return; }
      ctx.fillStyle = C.bamboo; ctx.globalAlpha = on ? 0.3 : 0.14; capsule(x0 + 5, RULER + 3, tw, tagH, 3); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = C.fg;
      ctx.save(); ctx.beginPath(); ctx.rect(x0 + 5, RULER, tw - 6, BAND); ctx.clip();
      ctx.fillText(name, x0 + 11, RULER + 3 + tagH / 2 + 0.5); ctx.restore();
    });
    // Comment pins: a small speech box right of the start of each comment. Hovered or open: full ink.
    const openC = o.commentRange();
    if (shown) { ctx.fillStyle = C.fg; ctx.globalAlpha = 0.5; ctx.fillRect(xOf(shown.start), TOP - 3, (shown.end - shown.start) * ppb, 2); ctx.globalAlpha = 1; }
    d.comments.forEach((c, k) => {
      const x = xOf(c.startBeat), y = RULER + 3;
      if (x + PIN < HEAD || x > W) return;
      const on = k === hoverPin || (openC && openC.start === c.startBeat && openC.end === c.endBeat);
      ctx.fillStyle = C.fg; ctx.globalAlpha = on ? 1 : 0.65;
      ctx.beginPath(); ctx.roundRect(x + 1, y, PIN, PIN - 2, 2); ctx.moveTo(x + 1, y + PIN - 4); ctx.lineTo(x + 1, y + PIN + 2); ctx.lineTo(x + 6, y + PIN - 2); ctx.fill();
      ctx.fillStyle = C.surface; ctx.fillRect(x + 4, y + 3, PIN - 6, 1); ctx.fillRect(x + 4, y + 6, PIN - 8, 1);
      ctx.globalAlpha = 1;
    });

    // Lyrics band under the rows: each syllable under its onset, its chord above it in small mono type. A syllable
    // stops before the next one.
    if (foot) {
      const y0 = H - foot;
      ctx.fillStyle = C.surface; ctx.fillRect(HEAD, y0, W - HEAD, foot);
      ctx.fillStyle = C.line; ctx.fillRect(HEAD, y0, W - HEAD, 1);
      ctx.textAlign = 'left';
      lyrV.forEach((m, k) => {
        const x = xOf(m.beat), x1 = k + 1 < lyrV.length ? xOf(lyrV[k + 1].beat) : W;
        if (x1 < HEAD || x > W) return;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y0, x1 - x - 3, foot); ctx.clip();
        if (m.chord) { ctx.font = '700 10px "Courier Prime", monospace'; ctx.fillStyle = C.muted; ctx.fillText(m.chord, x + 2, y0 + 8); }
        ctx.font = '400 12px "Source Serif 4", serif'; ctx.fillStyle = C.fg; ctx.fillText(m.text, x + 2, y0 + 21);
        ctx.restore();
      });
    }

    // Playhead: a thin line with a small triangle in the ruler.
    const px = xOf(head);
    ctx.fillStyle = C.fg; ctx.fillRect(Math.round(px) - 0.75, RULER - 8, 1.5, H - RULER + 8);
    ctx.beginPath(); ctx.moveTo(px - 6, RULER - 9); ctx.lineTo(px + 6, RULER - 9); ctx.lineTo(px, RULER - 1); ctx.closePath(); ctx.fill();
    ctx.restore();

    // Bridge column: each string ends on its bridge mark, with its note name and octave (hand colour) and its number.
    // light(i) gives a short warm glow on the bridge.
    ctx.fillStyle = C['surface-2']; ctx.fillRect(0, 0, HEAD, H);
    ctx.fillStyle = C.line; ctx.fillRect(HEAD - 1, 0, 1, H);
    ctx.fillRect(0, TOP - 1, W, 1);
    for (let r = 0; r < N; r++) {
      const i = order[r], s = S[i], y = mid(r), c = C[s.hand], f = Math.max(0, 1 - (now - flash[i]) / 450);
      if (focus && r === cursorRow) { ctx.fillStyle = c; ctx.globalAlpha = 0.12; ctx.fillRect(0, yOf(r), HEAD - 1, rowH); }
      if (f > 0) { ctx.globalAlpha = f; ctx.drawImage(soft(C.glow), BRIDGE - 14, y - 14, 28, 28); }
      ctx.globalAlpha = 1; ctx.fillStyle = C.bamboo;
      ctx.beginPath(); ctx.moveTo(BRIDGE - 6, y + 7); ctx.lineTo(BRIDGE + 6, y + 7); ctx.lineTo(BRIDGE + 3, y); ctx.lineTo(BRIDGE - 3, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = C.bamboo; ctx.globalAlpha = 0.75; ctx.lineWidth = Math.max(1, 1.8 - 0.05 * r);
      ctx.beginPath(); ctx.moveTo(BRIDGE - 3, y); ctx.lineTo(HEAD, y); ctx.stroke();
      ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.fillStyle = c;
      ctx.font = `700 ${Math.min(15, rowH * 0.55)}px "Source Serif 4", serif`;
      ctx.fillText(s.name, 8, y + 1);
      const w = ctx.measureText(s.name).width;
      ctx.font = `600 ${Math.min(10, rowH * 0.42)}px "Source Serif 4", serif`;
      ctx.fillText(s.octave, 9 + w, y + 5);
      ctx.textAlign = 'right'; ctx.fillStyle = C.muted; ctx.font = '400 11px "Courier Prime", monospace';
      ctx.fillText(String(i + 1), BRIDGE - 10, y + 1);
    }
    if (foot) {
      ctx.fillStyle = C.line; ctx.fillRect(0, H - foot, HEAD, 1);
      ctx.textAlign = 'left'; ctx.fillStyle = C.muted; ctx.font = '600 11px "Source Serif 4", serif';
      ctx.fillText(t('Paroles'), 8, H - foot / 2);
    }
  }

  setHint(HINTS.idle);
  return {
    draw,
    actions,
    // Call after each change of the draft: drops the ids that no longer exist.
    invalidate() {
      const d = o.draft(), ids = new Set(d.notes.map((n) => n.id)), bids = new Set(editing() === null ? (d.blocks ?? []).map((b) => b.id) : []);
      const kept = [...sel].filter((id) => ids.has(id)), bkept = [...bsel].filter((id) => bids.has(id));
      if (kept.length !== sel.size || bkept.length !== bsel.size) select(kept, bkept);
      dirty = true;
    },
    // A string that sounds (a click on a note or a bridge, a note played, a string heard): glow on its bridge, and
    // the string vibrates (not with reduced motion: draw keeps it still).
    light(i) { const now = performance.now(); flash[i] = plucked[i] = now; fxEnd = Math.max(fxEnd, now + VIBRATE); },
    get selection() { return [...sel]; },
    get blocks() { return [...bsel]; }, // The selected blocks (none in motif edit mode).
    get hasClip() { return clipboard !== null; },
    select(ids, bids = []) { select(ids, bids); },
    // Runs a command and selects what it adds (keep: the selection stays too).
    run,
    // Frame of the selected blocks in px of the canvas ({ x0, x1, y0, y1 } and top, the top of the rows), cut to the
    // view; null with no selected block, during a drag, in motif edit mode, or out of view.
    // Frame of the selected notes (2 or more, no block selected), as blockBox; null during a drag or out of view.
    noteBox() {
      const ns = drag || bsel.size ? [] : selected();
      if (ns.length < 2) return null;
      const rows = ns.map((n) => rank[n.string]);
      const r = { x0: Math.max(HEAD, xOf(Math.min(...ns.map((n) => n.beat)))), x1: Math.min(W, xOf(Math.max(...ns.map((n) => n.beat + n.length)))),
        y0: yOf(Math.max(...rows)), y1: yOf(Math.min(...rows)) + rowH, top: TOP, height: H };
      return r.x1 > r.x0 ? r : null;
    },
    blockBox() {
      if (drag || editing() !== null || !bsel.size) return null;
      const fs = geo(o.draft()).filter((g) => bsel.has(g.b.id)).map(box);
      if (!fs.length) return null;
      const r = { x0: Math.max(HEAD, Math.min(...fs.map((f) => f.x0))), x1: Math.min(W, Math.max(...fs.map((f) => f.x1))),
        y0: Math.min(...fs.map((f) => f.ty)), y1: Math.max(...fs.map((f) => f.y1)), top: TOP, height: H };
      return r.x1 > r.x0 ? r : null;
    },
    refreshHint() { if (!drag) selectionHint(); },
    zoom(f) { zoomAt(f); },
    canZoom(f) { return f > 1 ? ppb < ZOOM.max : ppb > ZOOM.min; },
    fit() {
      const end = Math.max(songEnd(base()), ...o.draft().sections.map((s) => s.endBeat), 4) + 1;
      ppb = Math.min(ZOOM.max, Math.max(ZOOM.min, (W - HEAD - 16) / end));
      setScroll(0);
      o.view?.();
    },
    reveal,
    // Beats in view, for the frame of the overview strip.
    get span() { return { start: scroll, end: scroll + (W - HEAD) / ppb }; },
    scrollTo(beat) { setScroll(beat); },
    // Beat and string under a client point, or null on the ruler, the bands and the bridges.
    at(clientX, clientY) {
      const r = canvas.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top;
      return x < HEAD || y < TOP || y >= H - foot ? null : { beat: beatAt(x), string: order[rowAt(y)] };
    },
    // Client point under the pin of a comment that starts at `beat`: where its editor opens.
    pinPoint(beat) {
      const r = canvas.getBoundingClientRect();
      return { x: r.left + Math.min(W - 16, Math.max(HEAD, xOf(beat))), y: r.top + TOP };
    },
    // A new draft: empty selection, start of the song, default zoom.
    reset() { sel = new Set(); bsel = new Set(); scroll = 0; ppb = ZOOM.start; drag = null; lastLength = 0; hoverPin = pinClick = -1; dirty = true; selectionHint(); },
  };
}
