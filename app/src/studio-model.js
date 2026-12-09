// Studio model: drafts, edit commands, undo history, clipboard, validation, storage. Pure, no DOM.
// A draft holds beats (quarter notes) and string indexes, not ticks, seconds or MIDI numbers.
import { COMMENT_MAX, readComments } from './lesson.js';

export const STORE_KEY = 'valiha.studio.v1';
export const PREVIEW_KEY = 'valiha.preview.v1';
export const MIN_LENGTH = 1 / 16;
export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const ID_MAX = 40;
export const INSTRUCTION_MAX = 160;
export const BPM_MIN = 30;
export const BPM_MAX = 240;
export const TICK = 1 / 480; // Beat resolution of song.mid. Free placement rounds to it.
export const GRIDS = [1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 3, 1 / 6, 1 / 12];
export const TOOLS = ['select', 'pencil', 'strum'];
export const STRUM_MS = [20, 40, 60, 90];
export const ARRIVALS = ['fall', 'out', 'in']; // Arrival of the notes in the learner preview (as the learner app).
export const STRUM_GAP = 0.25; // A note that starts less than this many beats after the previous note of a group joins the group.

// Removes float noise (0.1 + 0.2), so that beats compare and export cleanly.
export const clean = (x) => Math.round(x * 1e6) / 1e6;
export const fmtBeat = (b) => String(clean(b)).replace('.', ',');
const many = (n) => (n === 1 ? 'une note' : `${n} notes`);

export function newDraft(now = Date.now()) {
  return {
    uid: `d-${now}`,
    id: '', title: '', instruction: '', bpm: 72, beatsPerBar: 4,
    tuning: 'valiha-16', author: '', source: 'Exercice original', licence: 'CC BY-SA 4.0',
    sections: [], comments: [], notes: [],
    updated: new Date(now).toISOString(),
  };
}

// "Frère Jacques !" gives "frere-jacques".
export function slugify(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, ID_MAX).replace(/-+$/, '');
}

// Strings in pitch order, low to high: order[row] = string index, rank[string index] = row.
export function pitchOrder(tuning) {
  const order = [...tuning.strings].sort((a, b) => a.midi - b.midi).map((s) => s.index);
  const rank = [];
  order.forEach((s, r) => { rank[s] = r; });
  return { order, rank };
}

export const songEnd = (d) => d.notes.reduce((m, n) => Math.max(m, n.beat + n.length), 0);
export const nextId = (d) => d.notes.reduce((m, n) => Math.max(m, n.id), 0) + 1;

// Range in beats of some notes: { start, end }, or null when there is no note.
export function notesRange(d, ids) {
  const set = new Set(ids), sel = d.notes.filter((n) => set.has(n.id));
  if (!sel.length) return null;
  return { start: Math.min(...sel.map((n) => n.beat)), end: Math.max(...sel.map((n) => n.beat + n.length)) };
}

/* ---------- Undo history ---------- */

// A command is { label, apply(draft) } and returns a new draft (or the same draft when it changes nothing).
// The history keeps the drafts before each command, so undo restores the previous state exactly.
export function createHistory(draft, max = 200) {
  let cur = draft;
  const undos = [], redos = [];
  const step = (from, to) => {
    const e = from.pop();
    if (!e) return false;
    to.push({ label: e.label, draft: cur });
    cur = e.draft;
    return true;
  };
  return {
    get draft() { return cur; },
    get canUndo() { return undos.length > 0; },
    get canRedo() { return redos.length > 0; },
    get undoLabel() { return undos.at(-1)?.label ?? null; },
    get redoLabel() { return redos.at(-1)?.label ?? null; },
    get size() { return undos.length; },
    push(cmd) {
      const next = cmd.apply(cur);
      if (next === cur) return false;
      undos.push({ label: cmd.label, draft: cur });
      if (undos.length > max) undos.shift();
      redos.length = 0;
      cur = next;
      return true;
    },
    undo: () => step(undos, redos),
    redo: () => step(redos, undos),
  };
}

/* ---------- Commands ---------- */

const cmd = (label, apply) => ({ label, apply });
const withNotes = (d, notes) => ({ ...d, notes });

// notes: [{ string, beat, length }]. The new ids are nextId(draft), nextId(draft) + 1, ...
export function addNotes(notes, label = `ajouter ${many(notes.length)}`) {
  return cmd(label, (d) => {
    if (!notes.length) return d;
    const id = nextId(d);
    return withNotes(d, [...d.notes, ...notes.map((n, k) => ({
      id: id + k, string: n.string, beat: clean(Math.max(0, n.beat)), length: clean(Math.max(MIN_LENGTH, n.length)),
    }))]);
  });
}

export function removeNotes(ids, label = `supprimer ${many(ids.length)}`) {
  const set = new Set(ids);
  return cmd(label, (d) => {
    const notes = d.notes.filter((n) => !set.has(n.id));
    return notes.length === d.notes.length ? d : withNotes(d, notes);
  });
}

// Moves the notes as one block (dRow in pitch order rows). The block stays inside the rows and at beat 0 or later.
export function moveNotes(ids, dBeat, dRow, tuning) {
  const set = new Set(ids);
  return cmd(`déplacer ${many(set.size)}`, (d) => {
    const sel = d.notes.filter((n) => set.has(n.id));
    if (!sel.length) return d;
    const { order, rank } = pitchOrder(tuning);
    const rows = sel.map((n) => rank[n.string]);
    const dr = Math.min(order.length - 1 - Math.max(...rows), Math.max(-Math.min(...rows), dRow));
    const db = Math.max(-Math.min(...sel.map((n) => n.beat)), dBeat);
    if (!dr && !clean(db)) return d;
    return withNotes(d, d.notes.map((n) => (set.has(n.id)
      ? { ...n, string: order[rank[n.string] + dr], beat: clean(n.beat + db) } : n)));
  });
}

// Applies fn(note) -> { beat, length } to the notes in set. Returns the same draft when no note changes.
function editNotes(d, set, fn) {
  let changed = false;
  const notes = d.notes.map((n) => {
    if (!set.has(n.id)) return n;
    const v = { ...n, ...fn(n) };
    if (v.beat === n.beat && v.length === n.length) return n;
    changed = true;
    return v;
  });
  return changed ? withNotes(d, notes) : d;
}

export function resizeNotes(ids, dLength) {
  const set = new Set(ids);
  return cmd(`changer la durée ${set.size === 1 ? "d'une note" : `de ${set.size} notes`}`,
    (d) => editNotes(d, set, (n) => ({ length: clean(Math.max(MIN_LENGTH, n.length + dLength)) })));
}

// Start and length go to the nearest grid step. The length keeps one grid step at least.
export function quantize(ids, grid) {
  const set = new Set(ids);
  return cmd(`aligner ${many(set.size)}`,
    (d) => editNotes(d, set, (n) => ({ beat: snap(n.beat, grid), length: Math.max(clean(grid), snap(n.length, grid)) })));
}

// Strum: in each group of 2 notes or more (see STRUM_GAP), the k-th note in pitch order starts k * spread
// beats after the group start (its first note). direction 'up' starts on the lowest string, 'down' on the highest.
// The end of each note does not move; a note keeps MIN_LENGTH at least.
export function strum(ids, direction, spread, tuning) {
  const set = new Set(ids);
  return cmd(`gratter ${many(set.size)}`, (d) => {
    const { rank } = pitchOrder(tuning), side = direction === 'down' ? -1 : 1, next = new Map();
    const groups = [];
    for (const n of d.notes.filter((x) => set.has(x.id)).sort((a, b) => a.beat - b.beat)) {
      const g = groups.at(-1);
      if (g && n.beat - g.at(-1).beat < STRUM_GAP) g.push(n); else groups.push([n]);
    }
    for (const g of groups) {
      if (g.length < 2) continue;
      const start = g[0].beat;
      g.sort((a, b) => side * (rank[a.string] - rank[b.string])).forEach((n, k) => {
        const end = n.beat + n.length, beat = snap(Math.min(start + k * spread, end - MIN_LENGTH), 0);
        next.set(n.id, { beat, length: clean(Math.max(MIN_LENGTH, end - beat)) });
      });
    }
    return editNotes(d, new Set(next.keys()), (n) => next.get(n.id));
  });
}

export const DOUBLE_GAP = 1 / 8; // Beats. A note this near after a note of the same string is a double detection.
export const CLEAN_GRID = 1 / 4; // Beats. The grid of cleanTake when snap is off (grid 0).

// Cleans the notes of a take played on the real valiha. Returns the notes that stay, with the same ids:
// 1. A note is removed when the same string has another note of the set that starts less than DOUBLE_GAP before it.
// 2. Strum groups (2 notes or more on different strings, each one less than STRUM_GAP after the previous one,
//    in pitch order up or down) keep their inner spread: only the group start goes to the grid.
// 3. The other notes start on the nearest grid step.
// 4. Lengths go to the nearest grid step, one step at least.
export function cleanTake(notes, grid, tuning) {
  const g = grid > 0 ? grid : CLEAN_GRID, { rank } = pitchOrder(tuning), last = new Map();
  const sorted = [...notes].sort((a, b) => a.beat - b.beat || rank[a.string] - rank[b.string] || a.id - b.id);
  const kept = sorted.filter((n) => {
    const prev = last.get(n.string);
    last.set(n.string, n);
    return !(prev && n.beat - prev.beat < DOUBLE_GAP);
  });
  const groups = [];
  for (const n of kept) {
    const grp = groups.at(-1), p = grp?.at(-1);
    const dir = grp?.length > 1 ? Math.sign(rank[grp[1].string] - rank[grp[0].string]) : 0;
    const step = p ? Math.sign(rank[n.string] - rank[p.string]) : 0;
    const joins = p && n.beat - p.beat < STRUM_GAP && !grp.some((x) => x.string === n.string) && (!dir || step === dir);
    if (joins) grp.push(n); else groups.push([n]);
  }
  const length = (n) => Math.max(clean(g), snap(n.length, g));
  return groups.flatMap((grp) => {
    if (grp.length === 1) return [{ ...grp[0], beat: snap(grp[0].beat, g), length: length(grp[0]) }];
    const shift = snap(grp[0].beat, g) - grp[0].beat;
    return grp.map((n) => ({ ...n, beat: Math.max(0, snap(n.beat + shift, 0)), length: length(n) }));
  });
}

// The command of cleanTake on the notes `ids`. Notes keep their place in the list.
export function cleanNotes(ids, grid, tuning) {
  const set = new Set(ids);
  return cmd(`nettoyer ${many(set.size)}`, (d) => {
    const done = new Map(cleanTake(d.notes.filter((n) => set.has(n.id)), grid, tuning).map((n) => [n.id, n]));
    let changed = false;
    const notes = d.notes.flatMap((n) => {
      if (!set.has(n.id)) return [n];
      const v = done.get(n.id);
      if (!v) { changed = true; return []; }
      if (v.beat === n.beat && v.length === n.length) return [n];
      changed = true;
      return [v];
    });
    return changed ? withNotes(d, notes) : d;
  });
}

const FIELDS = {
  title: 'le titre', id: "l'identifiant", instruction: 'la consigne', bpm: 'le tempo',
  beatsPerBar: 'les temps par mesure', author: "l'auteur", source: 'la source',
};

// A new title also changes the id while the id still follows the title.
export function setMeta(key, value) {
  return cmd(`modifier ${FIELDS[key] ?? key}`, (d) => {
    if (d[key] === value) return d;
    const next = { ...d, [key]: value };
    if (key === 'title' && d.id === slugify(d.title)) next.id = slugify(value);
    return next;
  });
}

export function setSections(list) {
  return cmd('modifier les passages', (d) => {
    const sections = [...list].sort((a, b) => a.startBeat - b.startBeat)
      .map((s) => ({ name: s.name, startBeat: clean(s.startBeat), endBeat: clean(s.endBeat) }));
    return JSON.stringify(sections) === JSON.stringify(d.sections) ? d : { ...d, sections };
  });
}

// list: [{ startBeat, endBeat, text }]. Sorted by start; overlap is allowed.
export function setComments(list) {
  return cmd('modifier les commentaires', (d) => {
    const comments = [...list].sort((a, b) => a.startBeat - b.startBeat)
      .map((c) => ({ startBeat: clean(c.startBeat), endBeat: clean(c.endBeat), text: c.text }));
    return JSON.stringify(comments) === JSON.stringify(d.comments) ? d : { ...d, comments };
  });
}

// "mesure 3, temps 1,5": a beat as bar and beat in the bar, both from 1.
export function barBeat(beat, perBar) {
  const bar = Math.floor(clean(beat / perBar) + 1e-9);
  return `mesure ${bar + 1}, temps ${fmtBeat(beat - bar * perBar + 1)}`;
}
// "Mesure 3, temps 1 à mesure 5, temps 1".
export const fmtRange = (start, end, perBar) => {
  const a = barBeat(start, perBar);
  return `${a[0].toUpperCase()}${a.slice(1)} à ${barBeat(end, perBar)}`;
};

// Grid 0 means free placement: the beat rounds to one tick.
export const snap = (beat, grid) => {
  const g = grid > 0 ? grid : TICK;
  return clean(Math.round(beat / g) * g);
};

// Clipboard: the notes with beats relative to the first note.
export function copyNotes(d, ids) {
  const r = notesRange(d, ids), set = new Set(ids);
  if (!r) return [];
  return d.notes.filter((n) => set.has(n.id)).map((n) => ({ string: n.string, beat: clean(n.beat - r.start), length: n.length }));
}

export const paste = (clip, atBeat) => addNotes(clip.map((n) => ({ ...n, beat: n.beat + atBeat })), `coller ${many(clip.length)}`);

// The copy starts at the end of the selection.
export function duplicate(ids) {
  const set = new Set(ids);
  return cmd(`dupliquer ${many(set.size)}`, (d) => {
    const r = notesRange(d, ids);
    if (!r) return d;
    const copy = d.notes.filter((n) => set.has(n.id)).map((n) => ({ ...n, beat: n.beat + r.end - r.start }));
    return addNotes(copy).apply(d);
  });
}

// True when two sections overlap. Sections touch at one beat without overlap.
export function sectionsOverlap(list) {
  const s = [...list].sort((a, b) => a.startBeat - b.startBeat);
  return s.some((x, k) => k > 0 && s[k - 1].endBeat > x.startBeat + 1e-6);
}

/* ---------- Validation ---------- */

// errors block the export: [{ field, text }]. warnings do not: [{ ids, beat, text }], sorted by beat.
// field: 'title' | 'id' | 'bpm' | 'instruction' | 'author' | 'source' | 'notes' | 'sections' | 'section-<k>' | 'comment-<k>'.
export function validate(d, tuning) {
  const errors = [], warnings = [];
  const err = (field, text) => errors.push({ field, text });
  if (!d.title.trim()) err('title', 'Ajoutez un titre.');
  if (!ID_PATTERN.test(d.id) || d.id.length > ID_MAX) err('id', 'Utilisez des lettres minuscules, des chiffres et des tirets.');
  const bpmOk = Number.isInteger(d.bpm) && d.bpm >= BPM_MIN && d.bpm <= BPM_MAX;
  if (!bpmOk) err('bpm', `Le tempo de base est un nombre entier de ${BPM_MIN} à ${BPM_MAX} bpm.`);
  if (d.instruction.length > INSTRUCTION_MAX) err('instruction', `La consigne dépasse ${INSTRUCTION_MAX} caractères.`);
  if (!d.author.trim()) err('author', "Indiquez l'auteur de la leçon.");
  if (!d.source.trim()) err('source', "Indiquez la source de la musique.");
  if (!d.notes.length) err('notes', 'Ajoutez au moins une note.');
  // The lesson ends 1 second after the last note.
  const last = songEnd(d) + (bpmOk ? d.bpm / 60 : 0);
  d.sections.forEach((s, k) => {
    const name = s.name.trim() || `Passage ${k + 1}`;
    if (!s.name.trim()) err(`section-${k}`, `Donnez un nom au passage ${k + 1}.`);
    if (!(s.startBeat < s.endBeat)) err(`section-${k}`, `La fin du passage « ${name} » doit venir après son début.`);
    else if (d.notes.length && s.endBeat > last + 1e-6) err(`section-${k}`, `Le passage « ${name} » finit après la fin du morceau.`);
  });
  if (sectionsOverlap(d.sections)) err('sections', 'Les passages ne doivent pas se chevaucher.');
  d.comments.forEach((c, k) => {
    const text = c.text.trim();
    if (!text) err(`comment-${k}`, `Écrivez le texte du commentaire ${k + 1}.`);
    else if (text.length > COMMENT_MAX) err(`comment-${k}`, `Le commentaire ${k + 1} dépasse ${COMMENT_MAX} caractères.`);
    if (!(c.startBeat < c.endBeat)) err(`comment-${k}`, `La fin du commentaire ${k + 1} doit venir après son début.`);
    else if (d.notes.length && c.endBeat > last + 1e-6) err(`comment-${k}`, `Le commentaire ${k + 1} finit après la fin du morceau.`);
  });

  // A hand plays two strings at once at most.
  const groups = new Map();
  for (const n of d.notes) {
    const key = `${n.beat}|${tuning.strings[n.string].hand}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    const hand = tuning.strings[list[0].string].hand === 'left' ? 'gauche' : 'droite';
    warnings.push({ ids: list.map((n) => n.id), beat: list[0].beat,
      text: `Trop de notes pour la main ${hand} au temps ${fmtBeat(list[0].beat)} : une main joue deux cordes au plus.` });
  }
  if (d.notes.length) {
    const first = Math.min(...d.notes.map((n) => n.beat));
    if (first < 1) warnings.push({ ids: d.notes.filter((n) => n.beat === first).map((n) => n.id), beat: first,
      text: "La première note arrive tôt : l'élève a peu de temps pour se préparer." });
  }
  const byString = [...d.notes].sort((a, b) => a.string - b.string || a.beat - b.beat);
  byString.forEach((b, k) => {
    const a = byString[k - 1];
    if (a && a.string === b.string && a.beat + a.length > b.beat + 1e-6) {
      warnings.push({ ids: [a.id, b.id], beat: b.beat,
        text: `Deux notes se chevauchent sur la corde ${b.string + 1} au temps ${fmtBeat(b.beat)}.` });
    }
  });
  warnings.sort((a, b) => a.beat - b.beat);
  return { errors, warnings };
}

/* ---------- Learner view of a draft ---------- */

// Same shape as parseLesson in lesson.js, so that the lanes view draws a draft as the learner sees it.
export function draftToLesson(d, tuning) {
  const sec = 60 / d.bpm;
  const notes = d.notes.map((n) => {
    const s = tuning.strings[n.string];
    return { time: n.beat * sec, beat: n.beat, midi: s.midi, string: n.string, hand: s.hand, duration: n.length * sec };
  }).sort((a, b) => a.time - b.time || a.string - b.string);
  notes.forEach((n, id) => { n.id = id; });
  const end = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0);
  return {
    id: d.id, title: d.title, instruction: d.instruction, bpm: d.bpm,
    beat: sec, beatsPerBar: d.beatsPerBar, // seconds per beat, beats per bar
    duration: end + 1,
    notes,
    sections: d.sections.map((s) => ({ name: s.name, start: s.startBeat * sec, end: s.endBeat * sec })),
    comments: readComments(d.comments, (b) => b * sec, end + 1),
    unplayable: [],
  };
}

/* ---------- Storage ---------- */

// Options of the page: tool, grid step, snap to grid, strum spread in ms, and the two parts of the right column
// (learner preview, lesson panel) from 1280 px. Invalid values give the default.
export function readView(v) {
  const view = { tool: 'select', grid: 0.5, snap: true, strumMs: 40, preview: true, panel: true, arrival: null };
  if (TOOLS.includes(v?.tool)) view.tool = v.tool;
  if (GRIDS.includes(v?.grid)) view.grid = v.grid;
  if (typeof v?.snap === 'boolean') view.snap = v.snap;
  if (STRUM_MS.includes(v?.strumMs)) view.strumMs = v.strumMs;
  for (const k of ['preview', 'panel']) if (typeof v?.[k] === 'boolean') view[k] = v[k];
  if (ARRIVALS.includes(v?.arrival)) view.arrival = v.arrival; // null: the arrival of the learner settings.
  return view;
}

// { drafts: [draft], open: uid | null, view }. Never throws: no storage gives an empty store.
export function loadStore(storage) {
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(STORE_KEY));
    if (v && Array.isArray(v.drafts)) {
      const drafts = v.drafts.filter((d) => d && typeof d.uid === 'string' && Array.isArray(d.notes) && Array.isArray(d.sections))
        .map((d) => ({ ...newDraft(0), ...d, comments: Array.isArray(d.comments) ? d.comments : [] }));
      return { drafts, open: typeof v.open === 'string' ? v.open : null, view: readView(v.view) };
    }
  } catch { /* No storage or bad JSON: start empty. */ }
  return { drafts: [], open: null, view: readView() };
}

// Returns false when the storage refuses the write (full, blocked).
export function saveStore(store, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}
