// Studio model: drafts, edit commands, undo history, clipboard, validation, storage. Pure, no DOM.
// A draft holds beats (quarter notes) and string indexes, not ticks, seconds or MIDI numbers.
import { COMMENT_MAX, CREDIT_MAX, readComments } from './lesson.js';
import { alignLyrics, LYRIC_MAX } from './lyrics.js';
import { KEYS, noteLabel } from './tuning.js';
import { t, tn, lang } from './i18n.js';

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
export const fmtBeat = (b) => (lang === 'fr' ? String(clean(b)).replace('.', ',') : String(clean(b))); // 1,5 in French, 1.5 in English.
const many = (n) => tn(n, 'une note', '{n} notes');
// The layer key of a note: { layer: 2 } or { layer: 3 }, else nothing (layer 1 has no key).
const layerKey = (n) => (n.layer === 2 || n.layer === 3 ? { layer: n.layer } : {});

export function newDraft(now = Date.now()) {
  return {
    uid: `d-${now}`,
    id: '', title: '', instruction: '', bpm: 72, beatsPerBar: 4,
    tuning: 'valiha-16', author: '', source: t('Exercice original'), licence: 'CC BY-SA 4.0',
    sections: [], comments: [], notes: [], motifs: [], blocks: [],
    artist: '', origin: '', recording: '', lyricsSource: '', lyrics: [],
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

// The end of the last free note or block (see blockSpan).
export const songEnd = (d) => blocksOf(d).reduce((m, b) => Math.max(m, blockSpan(d, b).end),
  d.notes.reduce((m, n) => Math.max(m, n.beat + n.length), 0));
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

// notes: [{ string, beat, length, layer? }]. The new ids are nextId(draft), nextId(draft) + 1, ...
export function addNotes(notes, label = t('ajouter {notes}', { notes: many(notes.length) })) {
  return cmd(label, (d) => {
    if (!notes.length) return d;
    const id = nextId(d);
    return withNotes(d, [...d.notes, ...notes.map((n, k) => ({
      id: id + k, string: n.string, beat: clean(Math.max(0, n.beat)), length: clean(Math.max(MIN_LENGTH, n.length)), ...layerKey(n),
    }))]);
  });
}

export function removeNotes(ids, label = t('supprimer {notes}', { notes: many(ids.length) })) {
  const set = new Set(ids);
  return cmd(label, (d) => {
    const notes = d.notes.filter((n) => !set.has(n.id));
    return notes.length === d.notes.length ? d : withNotes(d, notes);
  });
}

// Moves the notes as one block (dRow in pitch order rows). The block stays inside the rows and at beat 0 or later.
export function moveNotes(ids, dBeat, dRow, tuning) {
  const set = new Set(ids);
  return cmd(t('déplacer {notes}', { notes: many(set.size) }), (d) => {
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
  return cmd(tn(set.size, "changer la durée d'une note", "changer la durée de {n} notes"),
    (d) => editNotes(d, set, (n) => ({ length: clean(Math.max(MIN_LENGTH, n.length + dLength)) })));
}

// Start and length go to the nearest grid step. The length keeps one grid step at least.
export function quantize(ids, grid) {
  const set = new Set(ids);
  return cmd(t('aligner {notes}', { notes: many(set.size) }),
    (d) => editNotes(d, set, (n) => ({ beat: snap(n.beat, grid), length: Math.max(clean(grid), snap(n.length, grid)) })));
}

// Strum: in each group of 2 notes or more (see STRUM_GAP), the k-th note in pitch order starts k * spread
// beats after the group start (its first note). direction 'up' starts on the lowest string, 'down' on the highest.
// The end of each note does not move; a note keeps MIN_LENGTH at least.
export function strum(ids, direction, spread, tuning) {
  const set = new Set(ids);
  return cmd(t('gratter {notes}', { notes: many(set.size) }), (d) => {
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
  return cmd(t('nettoyer {notes}', { notes: many(set.size) }), (d) => {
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
  title: t('le titre'), id: t("l'identifiant"), instruction: t('la consigne'), bpm: t('le tempo'),
  beatsPerBar: t('les temps par mesure'), author: t("l'auteur"), source: t('la source'), tuning: t("l'accord"),
  artist: t("l'artiste"), origin: t("l'origine"), recording: t("l'enregistrement d'origine"), lyricsSource: t('la source des paroles'),
};

// A new title also changes the id while the id still follows the title.
export function setMeta(key, value) {
  return cmd(t('modifier {field}', { field: FIELDS[key] ?? key }), (d) => {
    if (d[key] === value) return d;
    const next = { ...d, [key]: value };
    if (key === 'title' && d.id === slugify(d.title)) next.id = slugify(value);
    return next;
  });
}

export function setSections(list) {
  return cmd(t('modifier les passages'), (d) => {
    const sections = [...list].sort((a, b) => a.startBeat - b.startBeat)
      .map((s) => ({ name: s.name, startBeat: clean(s.startBeat), endBeat: clean(s.endBeat) }));
    return JSON.stringify(sections) === JSON.stringify(d.sections) ? d : { ...d, sections };
  });
}

// list: [{ startBeat, endBeat, text }]. Sorted by start; overlap is allowed.
export function setComments(list) {
  return cmd(t('modifier les commentaires'), (d) => {
    const comments = [...list].sort((a, b) => a.startBeat - b.startBeat)
      .map((c) => ({ startBeat: clean(c.startBeat), endBeat: clean(c.endBeat), text: c.text }));
    return JSON.stringify(comments) === JSON.stringify(d.comments) ? d : { ...d, comments };
  });
}

// list: [{ startBeat, text, translation }], the lines of the lyrics. Sorted by start.
export function setLyrics(list) {
  return cmd(t('modifier les paroles'), (d) => {
    const lyrics = [...list].sort((a, b) => a.startBeat - b.startBeat)
      .map((l) => ({ startBeat: clean(l.startBeat), text: l.text, translation: l.translation ?? '' }));
    return JSON.stringify(lyrics) === JSON.stringify(d.lyrics) ? d : { ...d, lyrics };
  });
}

// "mesure 3, temps 1,5": a beat as bar and beat in the bar, both from 1.
export function barBeat(beat, perBar) {
  const bar = Math.floor(clean(beat / perBar) + 1e-9);
  return t('mesure {bar}, temps {beat}', { bar: bar + 1, beat: fmtBeat(beat - bar * perBar + 1) });
}
// "Mesure 3, temps 1".
export const fmtAt = (beat, perBar) => { const a = barBeat(beat, perBar); return `${a[0].toUpperCase()}${a.slice(1)}`; };
// "Mesure 3, temps 1 à mesure 5, temps 1".
export const fmtRange = (start, end, perBar) => t('{start} à {end}', { start: fmtAt(start, perBar), end: barBeat(end, perBar) });

// Grid 0 means free placement: the beat rounds to one tick.
export const snap = (beat, grid) => {
  const g = grid > 0 ? grid : TICK;
  return clean(Math.round(beat / g) * g);
};

// Clipboard: the notes with beats relative to the first note.
export function copyNotes(d, ids) {
  const r = notesRange(d, ids), set = new Set(ids);
  if (!r) return [];
  return d.notes.filter((n) => set.has(n.id)).map((n) => ({ string: n.string, beat: clean(n.beat - r.start), length: n.length, ...layerKey(n) }));
}

export const paste = (clip, atBeat) => addNotes(clip.map((n) => ({ ...n, beat: n.beat + atBeat })), t('coller {notes}', { notes: many(clip.length) }));

// The copy starts at the end of the selection.
export function duplicate(ids) {
  const set = new Set(ids);
  return cmd(t('dupliquer {notes}', { notes: many(set.size) }), (d) => {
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

/* ---------- Motifs and blocks ---------- */

// A motif is a list of notes with beats from its start. A block places all the notes of a motif at its beat,
// moved by `shift` rows in pitch order. The expanded id of a block note is BLOCK_BASE + block id * 1000 + note id,
// so a motif has MOTIF_MAX notes at most (ids 1 to 999).
export const MOTIF_MAX = 999;
const BLOCK_BASE = 1e6;
const motifsOf = (d) => d.motifs ?? [];
const blocksOf = (d) => d.blocks ?? [];
const motifOf = (d, id) => motifsOf(d).find((m) => m.id === id);
const nextBlockId = (d) => blocksOf(d).reduce((m, b) => Math.max(m, b.id), 0) + 1;
// 'm-3' after 'm-1' and 'm-2'.
const nextKey = (items, prefix) =>
  `${prefix}-${items.reduce((m, x) => Math.max(m, Number(String(x.id).slice(prefix.length + 1)) || 0), 0) + 1}`;
// "Appel", then "Appel 2", "Appel 3" when the name exists.
const freeName = (d, name) => {
  let s = name;
  for (let k = 2; motifsOf(d).some((m) => m.name === s); k++) s = `${name} ${k}`;
  return s;
};
const manyBlocks = (n) => tn(n, 'le bloc', '{n} blocs');
const sectionName = (s, k) => s.name.trim() || t('Passage {n}', { n: k + 1 });

// The notes of a block at their place. string is undefined when the shift takes the note out of the strings.
function placed(d, b, order, rank) {
  return (motifOf(d, b.motif)?.notes ?? []).map((n) => ({
    id: BLOCK_BASE + b.id * 1000 + n.id, string: order[rank[n.string] + b.shift],
    beat: clean(b.beat + n.beat), length: n.length, ...layerKey(n), from: { block: b.id, note: n.id },
  }));
}

// The draft as plain notes: the free notes and the notes of each block (with `from`), no motif, no block.
export function expand(d, tuning) {
  const { order, rank } = pitchOrder(tuning);
  const notes = blocksOf(d).flatMap((b) => placed(d, b, order, rank)).filter((n) => n.string !== undefined);
  return { ...d, notes: [...d.notes, ...notes], motifs: [], blocks: [] };
}

// { start, end } in beats: the end is the later of the motif length and the end of its last note.
export function blockSpan(d, b) {
  const m = motifOf(d, b.motif);
  const end = m ? m.notes.reduce((e, n) => Math.max(e, n.beat + n.length), m.length) : 0;
  return { start: b.beat, end: clean(b.beat + end) };
}

// The blocks whose span overlaps [start, end).
export const blocksIn = (d, start, end) => blocksOf(d).filter((b) => {
  const s = blockSpan(d, b);
  return s.start < end && s.end > start;
});

const addBlock = (d, motif, beat, shift = 0) =>
  ({ ...d, blocks: [...blocksOf(d), { id: nextBlockId(d), motif, beat: clean(Math.max(0, beat)), shift }] });

// Adds the motif { name, length, notes } with a new id, and one block of it at beat.
function withMotif(d, m, beat) {
  const id = nextKey(motifsOf(d), 'm');
  return addBlock({ ...d, motifs: [...motifsOf(d), { id, name: m.name, length: m.length, notes: m.notes }] }, id, beat);
}

// count occurrences in all (2 = one copy). Copy k starts span * k beats later.
export function repeatNotes(ids, count, span) {
  const set = new Set(ids);
  return cmd(t('répéter {notes}', { notes: many(set.size) }), (d) => {
    const sel = d.notes.filter((n) => set.has(n.id));
    if (!sel.length || count < 2 || !(span > 0)) return d;
    const copies = [];
    for (let k = 1; k < count; k++) copies.push(...sel.map((n) => ({ ...n, beat: n.beat + span * k })));
    return addNotes(copies).apply(d);
  });
}

// Linked copies: copy k of a block starts motif length * k beats later.
export function repeatBlocks(blockIds, count) {
  const set = new Set(blockIds);
  return cmd(t('répéter {blocks}', { blocks: manyBlocks(set.size) }), (d) => {
    const sel = blocksOf(d).filter((b) => set.has(b.id) && motifOf(d, b.motif));
    if (!sel.length || count < 2) return d;
    let id = nextBlockId(d);
    const copies = sel.flatMap((b) => Array.from({ length: count - 1 },
      (_, k) => ({ ...b, id: id++, beat: clean(b.beat + motifOf(d, b.motif).length * (k + 1)) })));
    return { ...d, blocks: [...blocksOf(d), ...copies] };
  });
}

// Beat (0 or later) and shift. The shift does not change when it takes every note of a block out of the strings.
export function moveBlocks(blockIds, dBeat, dRow, tuning) {
  const set = new Set(blockIds);
  return cmd(t('déplacer {blocks}', { blocks: manyBlocks(set.size) }), (d) => {
    const sel = blocksOf(d).filter((b) => set.has(b.id));
    if (!sel.length) return d;
    const { order, rank } = pitchOrder(tuning);
    const keeps = (b) => {
      const notes = motifOf(d, b.motif)?.notes ?? [];
      return !notes.length || notes.some((n) => order[rank[n.string] + b.shift + dRow] !== undefined);
    };
    const dr = sel.every(keeps) ? dRow : 0;
    const db = Math.max(-Math.min(...sel.map((b) => b.beat)), dBeat);
    if (!dr && !clean(db)) return d;
    return { ...d, blocks: blocksOf(d).map((b) => (set.has(b.id) ? { ...b, beat: clean(b.beat + db), shift: b.shift + dr } : b)) };
  });
}

export function shiftBlocks(blockIds, dRow, tuning) {
  const blocks = manyBlocks(new Set(blockIds).size);
  const label = tn(Math.abs(dRow), "décaler {blocks} d'une corde", "décaler {blocks} de {n} cordes", { blocks });
  return { ...moveBlocks(blockIds, 0, dRow, tuning), label };
}

export function removeBlocks(blockIds) {
  const set = new Set(blockIds);
  return cmd(t('supprimer {blocks}', { blocks: manyBlocks(set.size) }), (d) => {
    const blocks = blocksOf(d).filter((b) => !set.has(b.id));
    return blocks.length === blocksOf(d).length ? d : { ...d, blocks };
  });
}

// The free notes `ids` become a motif (beats from `start`, length `span`) and one block at `start`.
// start is the first note start at most, so that no motif note starts before 0.
export function makeMotif(ids, name, start, span) {
  const set = new Set(ids);
  return cmd(t('créer le motif « {name} »', { name }), (d) => {
    const sel = d.notes.filter((n) => set.has(n.id));
    if (!sel.length || !(span > 0)) return d;
    const s = Math.min(start, ...sel.map((n) => n.beat));
    const notes = sel.map((n, k) => ({ id: k + 1, string: n.string, beat: clean(n.beat - s), length: n.length, ...layerKey(n) }));
    return withMotif(withNotes(d, d.notes.filter((n) => !set.has(n.id))), { name, length: clean(span), notes }, s);
  });
}

// A command whose label names a motif or a section of the draft sets its label in apply.
// createHistory reads the label after apply.
export function placeMotif(motifId, beat, shift = 0) {
  const c = cmd(t('poser le motif'), (d) => {
    const m = motifOf(d, motifId);
    if (!m) return d;
    c.label = t('poser le motif « {name} »', { name: m.name });
    return addBlock(d, m.id, beat, shift);
  });
  return c;
}

// A copy of the template (new id, name made unique) and one block at beat.
export const motifFromTemplate = (m, beat) =>
  cmd(t('poser le modèle « {name} »', { name: m.name }), (d) => withMotif(d, { name: freeName(d, m.name), length: m.length, notes: m.notes }, beat));

// The block becomes free notes (new ids). Notes out of the strings are lost.
export function detachBlock(blockId, tuning) {
  return cmd(t('détacher le bloc'), (d) => {
    const b = blocksOf(d).find((x) => x.id === blockId);
    if (!b) return d;
    const { order, rank } = pitchOrder(tuning);
    const notes = placed(d, b, order, rank).filter((n) => n.string !== undefined);
    return addNotes(notes).apply({ ...d, blocks: blocksOf(d).filter((x) => x !== b) });
  });
}

export function renameMotif(id, name) {
  return cmd(t('renommer le motif'), (d) => {
    const m = motifOf(d, id);
    return !m || m.name === name ? d : { ...d, motifs: motifsOf(d).map((x) => (x === m ? { ...m, name } : x)) };
  });
}

// Removes the motif and its blocks.
export function removeMotif(id) {
  const c = cmd(t('supprimer le motif'), (d) => {
    const m = motifOf(d, id);
    if (!m) return d;
    c.label = t('supprimer le motif « {name} »', { name: m.name });
    return { ...d, motifs: motifsOf(d).filter((x) => x !== m), blocks: blocksOf(d).filter((b) => b.motif !== id) };
  });
  return c;
}

// Runs a notes command on the motif of a block, seen at the place of the block (beat and shift).
// Notes of the motif that this block puts out of the strings stay as they are. The result goes back to the motif:
// beats from the block beat (0 at least), rows minus the shift (the nearest string when out), new notes get the
// smallest free ids, the motif length grows to the end of its last note. Every block of the motif shows the change.
// The label is the label of c (read when the history needs it, so a label set in apply shows).
export function inMotif(c, blockId, tuning) {
  return { get label() { return c.label; }, apply: (d) => {
    const b = blocksOf(d).find((x) => x.id === blockId), m = b && motifOf(d, b.motif);
    if (!m) return d;
    const { order, rank } = pitchOrder(tuning), top = order.length - 1, seen = [], hidden = [];
    for (const n of m.notes) {
      const string = order[rank[n.string] + b.shift];
      if (string === undefined) hidden.push(n); else seen.push({ ...n, string, beat: clean(b.beat + n.beat) });
    }
    const view = withNotes(d, seen), out = c.apply(view);
    if (out === view) return d;
    const old = new Set(seen.map((n) => n.id));
    const used = new Set([...hidden, ...out.notes.filter((n) => old.has(n.id))].map((n) => n.id));
    let free = 1;
    const fresh = () => { while (used.has(free)) free++; used.add(free); return free; };
    const notes = [...out.notes.map((n) => ({
      id: old.has(n.id) ? n.id : fresh(),
      string: order[Math.min(top, Math.max(0, rank[n.string] - b.shift))],
      beat: clean(Math.max(0, n.beat - b.beat)), length: n.length, ...layerKey(n),
    })), ...hidden];
    const length = notes.reduce((e, n) => Math.max(e, clean(n.beat + n.length)), m.length);
    return { ...d, motifs: motifsOf(d).map((x) => (x === m ? { ...m, length, notes } : x)) };
  } };
}

/* ---------- Passages ---------- */

// A linked repeat of section k right after it (L = its length):
// 1. The free notes that start in the section become one motif named as the section, with one block at its start.
// 2. Every free note, block, section, comment and line of the lyrics that starts at the section end or later moves L
//    beats later.
// 3. Each block that starts in the section gets a copy L beats later, and the section "<name> (reprise)" covers the copy.
export function repriseSection(k) {
  const c = cmd(t('reprendre le passage'), (d) => {
    const s = d.sections[k];
    if (!s || !(s.endBeat > s.startBeat)) return d;
    const name = sectionName(s, k), start = s.startBeat, end = s.endBeat, L = clean(end - start);
    c.label = t('reprendre le passage « {name} »', { name });
    const inside = (beat) => beat > start - 1e-6 && beat < end - 1e-6;
    const later = (beat) => beat > end - 1e-6;
    const x = makeMotif(d.notes.filter((n) => inside(n.beat)).map((n) => n.id), freeName(d, name), start, L).apply(d);
    let id = nextBlockId(x);
    const copies = blocksOf(x).filter((b) => inside(b.beat)).map((b) => ({ ...b, id: id++, beat: clean(b.beat + L) }));
    const range = (r) => (later(r.startBeat) ? { ...r, startBeat: clean(r.startBeat + L), endBeat: clean(r.endBeat + L) } : r);
    return {
      ...x,
      notes: x.notes.map((n) => (later(n.beat) ? { ...n, beat: clean(n.beat + L) } : n)),
      blocks: [...blocksOf(x).map((b) => (later(b.beat) ? { ...b, beat: clean(b.beat + L) } : b)), ...copies],
      sections: [...x.sections.map(range), { name: t('{name} (reprise)', { name }), startBeat: end, endBeat: clean(end + L) }]
        .sort((a, b) => a.startBeat - b.startBeat),
      comments: x.comments.map(range),
      lyrics: (x.lyrics ?? []).map((l) => (later(l.startBeat) ? { ...l, startBeat: clean(l.startBeat + L) } : l)),
    };
  });
  return c;
}

// The passage order. Sections by start make segments: segment i is [start i, start i+1), the last one ends at
// the later of its end and the song end. Segment k goes to place `to`, then the segments follow one another from
// the first start, with their free notes, blocks, comments and lines of the lyrics (by their start). Content before
// the first start stays.
export function moveSection(k, to) {
  const c = cmd(t('déplacer le passage'), (d) => {
    const secs = [...d.sections].sort((a, b) => a.startBeat - b.startBeat), n = secs.length;
    if (!(k >= 0 && k < n && to >= 0 && to < n) || k === to) return d;
    c.label = t('déplacer le passage « {name} »', { name: sectionName(secs[k], k) });
    const starts = secs.map((s) => s.startBeat);
    const ends = [...starts.slice(1), Math.max(secs[n - 1].endBeat, songEnd(d))];
    const seq = secs.map((_, i) => i);
    seq.splice(to, 0, ...seq.splice(k, 1));
    const shift = [];
    let at = starts[0];
    for (const i of seq) { shift[i] = at - starts[i]; at += ends[i] - starts[i]; }
    const move = (beat) => {
      if (beat < starts[0] - 1e-6) return beat;
      let i = 0;
      while (i + 1 < n && beat > starts[i + 1] - 1e-6) i++;
      return clean(beat + shift[i]);
    };
    const range = (r) => { const s = move(r.startBeat); return { ...r, startBeat: s, endBeat: clean(r.endBeat + s - r.startBeat) }; };
    return {
      ...d,
      notes: d.notes.map((x) => ({ ...x, beat: move(x.beat) })),
      blocks: blocksOf(d).map((b) => ({ ...b, beat: move(b.beat) })),
      sections: secs.map((s, i) => ({ ...s, startBeat: clean(s.startBeat + shift[i]), endBeat: clean(s.endBeat + shift[i]) }))
        .sort((a, b) => a.startBeat - b.startBeat),
      comments: d.comments.map(range).sort((a, b) => a.startBeat - b.startBeat),
      lyrics: (d.lyrics ?? []).map((l) => ({ ...l, startBeat: move(l.startBeat) })).sort((a, b) => a.startBeat - b.startBeat),
    };
  });
  return c;
}

/* ---------- Arpeggios ---------- */

export const FIGURES = ['up', 'down', 'updown', 'alberti'];
export const ARP_STEPS = [1 / 2, 1 / 3, 1 / 4]; // Beats: "Croches", "Triolets", "Doubles".
export const ARP_BARS = [1, 2, 4]; // Measures of the arpeggio panel.

// One turn of a figure over tones low to high: up c0 c1 c2, down c2 c1 c0, updown c0 c1 c2 c1,
// alberti c0 c2 c1 c2 (4 tones: c0 c3 c1 c3 c2 c3).
function turn(tones, figure) {
  if (tones.length < 2) return tones;
  if (figure === 'down') return [...tones].reverse();
  if (figure === 'updown') return [...tones, ...tones.slice(1, -1).reverse()];
  if (figure === 'alberti') return tones.slice(0, -1).flatMap((t) => [t, tones.at(-1)]);
  return tones;
}

// The figure from beat 0, one note per step, `beats` beats in all (one note at least).
const figureNotes = (tones, figure, step, beats) => {
  const t = turn(tones, figure);
  return Array.from({ length: Math.max(1, Math.round(beats / step)) },
    (_, k) => ({ string: t[k % t.length], beat: clean(k * step), length: clean(step) }));
};

// Motif notes (ids 1 to n) of an arpeggio on the chord of `root` (a string): the rows r, r+2, r+4 in pitch order,
// and r+7 (the octave) for size 4. Tones out of the strings are dropped.
export function arpeggioNotes({ root, size, figure, step, beats }, tuning) {
  const { order, rank } = pitchOrder(tuning);
  const tones = [0, 2, 4, 7].slice(0, size === 4 ? 4 : 3).map((r) => order[rank[root] + r]).filter((s) => s !== undefined);
  return figureNotes(tones, figure, step, beats).map((n, k) => ({ id: k + 1, ...n }));
}

// A new motif "Arpège do 4" (length `beats`) and one block at beat.
export const addArpeggio = (opts, beat, tuning) => cmd(t('ajouter un arpège'), (d) => {
  const s = tuning.strings[opts.root];
  return withMotif(d, { name: freeName(d, t('Arpège {note}', { note: noteLabel(Math.round(s.pitch ?? s.midi)) })), length: clean(opts.beats), notes: arpeggioNotes(opts, tuning) }, beat);
});

// Notes in groups by start: a note joins a group when it starts less than 1/16 beat after the group start.
function chordGroups(notes) {
  const groups = [];
  for (const n of [...notes].sort((a, b) => a.beat - b.beat)) {
    const g = groups.at(-1);
    if (g && n.beat - g[0].beat < MIN_LENGTH - 1e-9) g.push(n); else groups.push([n]);
  }
  return groups;
}

// The chosen free notes by start (see chordGroups).
// Each group of 2 notes or more becomes the figure over its strings, as free notes, from the group start to the
// next group start (the last one: the group start plus its longest note). Single notes stay.
export function chordsToArpeggio(ids, figure, step, tuning) {
  const set = new Set(ids);
  const c = cmd(t('arpéger'), (d) => {
    const { rank } = pitchOrder(tuning), groups = chordGroups(d.notes.filter((x) => set.has(x.id)));
    const chords = groups.map((g, k) => {
      const start = g[0].beat, end = groups[k + 1]?.[0].beat ?? start + Math.max(...g.map((n) => n.length));
      const tones = [...new Set(g.map((n) => n.string))].sort((a, b) => rank[a] - rank[b]);
      const layer = Math.min(...g.map((n) => n.layer ?? 1)); // The figure keeps the lowest layer of its chord.
      return { g, notes: figureNotes(tones, figure, step, end - start).map((n) => ({ ...n, beat: start + n.beat, ...layerKey({ layer }) })) };
    }).filter((x) => x.g.length > 1);
    if (!chords.length) return d;
    c.label = tn(chords.length, 'arpéger un accord', 'arpéger {n} accords');
    const gone = new Set(chords.flatMap((x) => x.g.map((n) => n.id)));
    return addNotes(chords.flatMap((x) => x.notes)).apply(withNotes(d, d.notes.filter((n) => !gone.has(n.id))));
  });
  return c;
}

/* ---------- Layers ---------- */
// A note is in layer 1 (no key), 2 or 3. Version k of the lesson plays the layers 1 to k (see FORMAT.md, "Layers").

// Sets layerOf(note) (1, 2 or 3) on the free notes in set. Returns { draft, count }: count is the number of notes that
// change; the same draft when no note changes.
function putLayers(d, set, layerOf) {
  let count = 0;
  const notes = d.notes.map((n) => {
    const layer = set.has(n.id) ? layerOf(n) : undefined;
    if (layer === undefined || layer === (n.layer ?? 1)) return n;
    count++;
    const { layer: _, ...rest } = n;
    return layer > 1 ? { ...rest, layer } : rest;
  });
  return { draft: count ? withNotes(d, notes) : d, count };
}

export function setLayer(ids, layer) {
  const set = new Set(ids);
  const c = cmd(t('palier {layer} pour {notes}', { layer, notes: many(set.size) }), (d) => {
    const r = putLayers(d, set, () => layer);
    c.label = t('palier {layer} pour {notes}', { layer, notes: many(r.count) });
    return r.draft;
  });
  return c;
}

// A layer for each note: Map(id -> 1, 2 or 3). notes: [{ id, string, beat, length }]. Groups: see chordGroups. The lead
// note of a group is its note nearest in pitch to the melody: the median pitch of the notes alone in their group (the
// higher note on a tie). With no note alone, the lead note is the highest note. So an octave over the melody is not
// taken for the melody.
// 1. Layer 1: the lead note of each group on a beat (whole beat).
// 2. A bar with notes and no layer 1 note: the lead note of its first group goes to layer 1.
// 3. Layer 2: the lead note of each group on a half beat; the other notes of the groups on the first beat of a bar.
// 4. Layer 3: all the other notes.
export function proposeLayers(notes, beatsPerBar, tuning) {
  const whole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
  const pitch = (n) => tuning.strings[n.string].midi;
  const layers = new Map(notes.map((n) => [n.id, 3]));
  const chords = chordGroups(notes);
  const alone = chords.filter((g) => g.length === 1).map((g) => pitch(g[0])).sort((a, b) => a - b);
  const ref = alone.length ? (alone[(alone.length - 1) >> 1] + alone[alone.length >> 1]) / 2 : Infinity;
  const far = (n) => Math.abs(pitch(n) - ref);
  const lead = (g) => g.reduce((a, b) => (far(b) < far(a) || (far(b) === far(a) && pitch(b) > pitch(a)) ? b : a));
  const groups = chords.map((g) => {
    const beat = g[0].beat, r = beat % beatsPerBar;
    return { g, beat, top: lead(g), onBeat: whole(beat),
      bar: Math.floor(clean(beat / beatsPerBar) + 1e-9), barStart: r < 1e-6 || beatsPerBar - r < 1e-6 };
  });
  const bars = new Map(); // bar -> { first group, has a layer 1 note }
  for (const x of groups) {
    if (!bars.has(x.bar)) bars.set(x.bar, { first: x, ok: false });
    if (x.onBeat) { layers.set(x.top.id, 1); bars.get(x.bar).ok = true; }
  }
  for (const b of bars.values()) if (!b.ok) layers.set(b.first.top.id, 1);
  for (const x of groups) {
    if (!x.onBeat && whole(x.beat * 2) && layers.get(x.top.id) !== 1) layers.set(x.top.id, 2);
    if (x.barStart) for (const n of x.g) if (n !== x.top) layers.set(n.id, 2);
  }
  return layers;
}

// Sets the layers of proposeLayers on the free notes `ids` (no id: all the free notes).
export function applyLayers(ids, tuning) {
  return cmd(t('proposer les paliers'), (d) => {
    const set = new Set(ids?.length ? ids : d.notes.map((n) => n.id));
    const map = proposeLayers(d.notes.filter((n) => set.has(n.id)), d.beatsPerBar, tuning);
    return putLayers(d, set, (n) => map.get(n.id)).draft;
  });
}

/* ---------- Validation ---------- */

// errors block the export: [{ field, text }]. warnings do not: [{ ids, beat, text }], sorted by beat. Warnings on block
// notes use their expanded ids; the warning of notes out of the strings also has `block` (the block id).
// field: 'title' | 'id' | 'bpm' | 'instruction' | 'author' | 'source' | 'artist' | 'origin' | 'recording' | 'lyricsSource'
// | 'notes' | 'sections' | 'section-<k>' | 'comment-<k>' | 'lyric-<k>' | 'motif-<motif id>' | 'block-<block id>'.
export function validate(d, tuning) {
  const errors = [], warnings = [];
  const err = (field, text) => errors.push({ field, text });
  if (!d.title.trim()) err('title', t('Ajoutez un titre.'));
  if (!ID_PATTERN.test(d.id) || d.id.length > ID_MAX) err('id', t('Utilisez des lettres minuscules, des chiffres et des tirets.'));
  const bpmOk = Number.isInteger(d.bpm) && d.bpm >= BPM_MIN && d.bpm <= BPM_MAX;
  if (!bpmOk) err('bpm', t('Le tempo de base est un nombre entier de {min} à {max} bpm.', { min: BPM_MIN, max: BPM_MAX }));
  if (d.instruction.length > INSTRUCTION_MAX) err('instruction', t('La consigne dépasse {max} caractères.', { max: INSTRUCTION_MAX }));
  if (!d.author.trim()) err('author', t("Indiquez l'auteur de la leçon."));
  if (!d.source.trim()) err('source', t('Indiquez la source de la musique.'));
  if ((d.artist ?? '').trim().length > CREDIT_MAX) err('artist', t("L'artiste dépasse {max} caractères.", { max: CREDIT_MAX }));
  if ((d.origin ?? '').trim().length > CREDIT_MAX) err('origin', t("L'origine dépasse {max} caractères.", { max: CREDIT_MAX }));
  const rec = (d.recording ?? '').trim();
  if (rec && !RECORDING.test(rec)) err('recording', t("L'adresse de l'enregistrement commence par https://."));
  if (d.lyrics?.length && !(d.lyricsSource ?? '').trim()) err('lyricsSource', t('Indiquez la source des paroles et leur licence.'));
  const sung = d.lyrics?.length ? draftToLesson(d, tuning) : null; // The lyrics on the notes, as the learner gets them.
  motifsOf(d).forEach((m, k) => {
    if (!m.name.trim()) err(`motif-${m.id}`, t('Donnez un nom au motif {n}.', { n: k + 1 }));
    if (m.notes.length > MOTIF_MAX || m.notes.some((n) => !(n.id >= 1 && n.id <= MOTIF_MAX))) {
      err(`motif-${m.id}`, t('Le motif « {name} » a plus de {max} notes.', { name: m.name.trim() || k + 1, max: MOTIF_MAX }));
    }
  });
  const { order, rank } = pitchOrder(tuning);
  for (const b of blocksOf(d)) {
    const m = motifOf(d, b.motif);
    if (!m) { err(`block-${b.id}`, t("Le bloc du temps {beat} pose un motif qui n'existe pas.", { beat: fmtBeat(b.beat) })); continue; }
    const all = placed(d, b, order, rank), kept = all.filter((n) => n.string !== undefined);
    if (kept.length < all.length) warnings.push({ ids: kept.map((n) => n.id), beat: b.beat, block: b.id,
      text: t('Notes de bloc hors des cordes au temps {beat} : le décalage retire {notes} du motif « {name} ».', { beat: fmtBeat(b.beat), notes: many(all.length - kept.length), name: m.name }) });
  }
  // The other checks read the notes of the lesson: free notes and block notes.
  d = expand(d, tuning);
  if (!d.notes.length) err('notes', t('Ajoutez au moins une note.'));
  // The lesson ends 1 second after the last note.
  const last = songEnd(d) + (bpmOk ? d.bpm / 60 : 0);
  d.sections.forEach((s, k) => {
    const name = sectionName(s, k);
    if (!s.name.trim()) err(`section-${k}`, t('Donnez un nom au passage {n}.', { n: k + 1 }));
    if (!(s.startBeat < s.endBeat)) err(`section-${k}`, t('La fin du passage « {name} » doit venir après son début.', { name }));
    else if (d.notes.length && s.endBeat > last + 1e-6) err(`section-${k}`, t('Le passage « {name} » finit après la fin du morceau.', { name }));
  });
  if (sectionsOverlap(d.sections)) err('sections', t('Les passages ne doivent pas se chevaucher.'));
  d.comments.forEach((c, k) => {
    const text = c.text.trim();
    if (!text) err(`comment-${k}`, t('Écrivez le texte du commentaire {n}.', { n: k + 1 }));
    else if (text.length > COMMENT_MAX) err(`comment-${k}`, t('Le commentaire {n} dépasse {max} caractères.', { n: k + 1, max: COMMENT_MAX }));
    if (!(c.startBeat < c.endBeat)) err(`comment-${k}`, t('La fin du commentaire {n} doit venir après son début.', { n: k + 1 }));
    else if (d.notes.length && c.endBeat > last + 1e-6) err(`comment-${k}`, t('Le commentaire {n} finit après la fin du morceau.', { n: k + 1 }));
  });
  (d.lyrics ?? []).forEach((l, k) => {
    const n = k + 1, text = l.text.trim(), at = (x) => Math.abs(x - l.startBeat) < 1e-6, before = errors.length;
    if (!text) err(`lyric-${k}`, t('Écrivez le texte de la ligne {n} des paroles.', { n }));
    else if (text.length > LYRIC_MAX) err(`lyric-${k}`, t('La ligne {n} des paroles dépasse {max} caractères.', { n, max: LYRIC_MAX }));
    if ((l.translation ?? '').trim().length > LYRIC_MAX) err(`lyric-${k}`, t('La traduction de la ligne {n} dépasse {max} caractères.', { n, max: LYRIC_MAX }));
    if (d.lyrics.slice(0, k).some((x) => at(x.startBeat))) err(`lyric-${k}`, t('La ligne {n} des paroles commence au même temps que la ligne avant elle.', { n }));
    if (!(l.startBeat >= 0) || (d.notes.length && l.startBeat > last - 1e-6)) err(`lyric-${k}`, t('La ligne {n} des paroles commence après la fin du morceau.', { n }));
    if (errors.length > before) return;
    const line = sung.lyrics.find((x) => at(x.start / sung.beat));
    if (!line) err(`lyric-${k}`, t("La ligne {n} des paroles n'a pas de syllabe.", { n }));
    else if (line.syllables.some((s) => s.start === null)) err(`lyric-${k}`, t('Ligne {n} des paroles : trop de syllabes pour les notes de cette ligne.', { n }));
  });

  // A hand plays two strings at once at most.
  const groups = new Map();
  for (const n of d.notes) {
    const key = `${n.beat}|${tuning.strings[n.string].hand}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    const beat = fmtBeat(list[0].beat);
    warnings.push({ ids: list.map((n) => n.id), beat: list[0].beat,
      text: tuning.strings[list[0].string].hand === 'left'
        ? t('Trop de notes pour la main gauche au temps {beat} : une main joue deux cordes au plus.', { beat })
        : t('Trop de notes pour la main droite au temps {beat} : une main joue deux cordes au plus.', { beat }) });
  }
  if (d.notes.length) {
    const first = Math.min(...d.notes.map((n) => n.beat));
    if (first < 1) warnings.push({ ids: d.notes.filter((n) => n.beat === first).map((n) => n.id), beat: first,
      text: t("La première note arrive tôt : l'élève a peu de temps pour se préparer.") });
  }
  if (d.notes.length && !d.notes.some((n) => (n.layer ?? 1) === 1)) {
    warnings.push({ ids: [], beat: 0, text: t("Le palier 1 est vide : la version Simple n'a pas de note.") });
  }
  const byString = [...d.notes].sort((a, b) => a.string - b.string || a.beat - b.beat);
  byString.forEach((b, k) => {
    const a = byString[k - 1];
    if (a && a.string === b.string && a.beat + a.length > b.beat + 1e-6) {
      warnings.push({ ids: [a.id, b.id], beat: b.beat,
        text: t('Deux notes se chevauchent sur la corde {n} au temps {beat}.', { n: b.string + 1, beat: fmtBeat(b.beat) }) });
    }
  });
  warnings.sort((a, b) => a.beat - b.beat);
  return { errors, warnings };
}

/* ---------- Learner view of a draft ---------- */

const RECORDING = /^https:\/\/\S+$/; // The URL of an original recording (FORMAT.md 1.5), as parseLesson.
// A text of the draft as parseLesson reads it: trimmed, null when empty or over `max` characters.
const text = (v, max = Infinity) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : null;
};

// Same shape as parseLesson in lesson.js, so that the lanes view draws a draft as the learner sees it.
export function draftToLesson(d, tuning) {
  const sec = 60 / d.bpm;
  const notes = expand(d, tuning).notes.map((n) => {
    const s = tuning.strings[n.string];
    return { time: n.beat * sec, beat: n.beat, midi: s.midi, string: n.string, hand: s.hand, duration: n.length * sec,
      layer: n.layer ?? 1 };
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
    artist: text(d.artist, CREDIT_MAX),
    origin: text(d.origin, CREDIT_MAX),
    recording: RECORDING.test(text(d.recording) ?? '') ? text(d.recording) : null,
    lyricsSource: text(d.lyricsSource),
    source: text(d.source), licence: text(d.licence), // The song card.
    lyrics: alignLyrics(d.lyrics, notes, (b) => b * sec, end + 1), // On the onsets of layer 1.
    unplayable: [],
  };
}

/* ---------- Storage ---------- */

export const CHIPS = ['lessons', 'motifs', 'templates', 'favs']; // Chips of the explorer.
export const SORTS = ['recent', 'name']; // Sort of the explorer.

// Options of the page: tool, grid step, snap to grid, strum spread in ms, the two parts of the right column
// (learner preview, lesson panel) from 1280 px, the big learner preview (zoom), the lyrics band of the roll, the chip and
// the sort of the explorer, and the last choices of the arpeggio panel. Invalid values give the default.
export function readView(v) {
  const view = { tool: 'select', layer: 1, grid: 0.5, snap: true, strumMs: 40, preview: true, panel: true, zoom: false, lyrics: true, arrival: null,
    chip: 'lessons', sort: 'recent', arp: { size: 3, figure: 'up', step: 1 / 2, bars: 1 } };
  if (TOOLS.includes(v?.tool)) view.tool = v.tool;
  if ([1, 2, 3].includes(v?.layer)) view.layer = v.layer;
  if (GRIDS.includes(v?.grid)) view.grid = v.grid;
  if (typeof v?.snap === 'boolean') view.snap = v.snap;
  if (STRUM_MS.includes(v?.strumMs)) view.strumMs = v.strumMs;
  for (const k of ['preview', 'panel', 'zoom', 'lyrics']) if (typeof v?.[k] === 'boolean') view[k] = v[k];
  if (CHIPS.includes(v?.chip)) view.chip = v.chip;
  if (SORTS.includes(v?.sort)) view.sort = v.sort;
  if (ARRIVALS.includes(v?.arrival)) view.arrival = v.arrival; // null: the arrival of the learner settings.
  const a = v?.arp;
  if (a?.size === 4) view.arp.size = 4;
  if (FIGURES.includes(a?.figure)) view.arp.figure = a.figure;
  if (ARP_STEPS.includes(a?.step)) view.arp.step = a.step;
  if (ARP_BARS.includes(a?.bars)) view.arp.bars = a.bars;
  return view;
}

const list = (v) => (Array.isArray(v) ? v : []);
const isTemplate = (t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.length > 0 && Array.isArray(t.notes);
const keys = (v) => [...new Set(list(v).filter((k) => typeof k === 'string'))];

// { drafts: [draft], open: uid | null, view, templates: [template], favs: [key], recents: [key] }. Never throws: no
// storage gives an empty store. A store saved before the favourites reads with no favourite and no recent item. A draft
// with no tuning or an unknown one is in Do ('valiha-16').
export function loadStore(storage) {
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(STORE_KEY));
    if (v && Array.isArray(v.drafts)) {
      const drafts = v.drafts.filter((d) => d && typeof d.uid === 'string' && Array.isArray(d.notes) && Array.isArray(d.sections))
        .map((d) => ({ ...newDraft(0), ...d, comments: list(d.comments), motifs: list(d.motifs), blocks: list(d.blocks), lyrics: list(d.lyrics),
          tuning: KEYS.some((k) => k.tuning === d.tuning) ? d.tuning : 'valiha-16' }));
      return pruneKeys({ drafts, open: typeof v.open === 'string' ? v.open : null, view: readView(v.view),
        templates: list(v.templates).filter(isTemplate), favs: keys(v.favs), recents: keys(v.recents).slice(0, RECENT_MAX) });
    }
  } catch { /* No storage or bad JSON: start empty. */ }
  return { drafts: [], open: null, view: readView(), templates: [], favs: [], recents: [] };
}

/* ---------- Favourites and recent items ---------- */
// The quick access and the explorer name an item by a key: 'lesson:<draft uid>', 'template:<template id>', or
// 'motif:<draft uid>:<motif id>' (a motif belongs to its lesson). All return a new store.
export const RECENT_MAX = 6;
export const itemKey = (kind, id, uid) => (kind === 'motif' ? `motif:${uid}:${id}` : `${kind}:${id}`);
// { kind, id, uid } of a key. uid: the draft of a motif.
export function readKey(key) {
  const i = key.indexOf(':'), kind = key.slice(0, i), rest = key.slice(i + 1);
  if (kind !== 'motif') return { kind, id: rest };
  const j = rest.lastIndexOf(':');
  return { kind, id: rest.slice(j + 1), uid: rest.slice(0, j) };
}
// The item of a key in the store, or null.
export function findItem(store, key) {
  const { kind, id, uid } = readKey(key);
  if (kind === 'lesson') return store.drafts.find((d) => d.uid === id) ?? null;
  if (kind === 'template') return (store.templates ?? []).find((t) => t.id === id) ?? null;
  if (kind === 'motif') return store.drafts.find((d) => d.uid === uid)?.motifs?.find((m) => m.id === id) ?? null;
  return null;
}
// A new favourite goes first.
export const toggleFav = (store, key) => {
  const favs = store.favs ?? [];
  return { ...store, favs: favs.includes(key) ? favs.filter((k) => k !== key) : [key, ...favs] };
};
// The item goes first, once; RECENT_MAX items at most.
export const pushRecent = (store, key) => ({ ...store, recents: [key, ...(store.recents ?? []).filter((k) => k !== key)].slice(0, RECENT_MAX) });
// Drops the keys whose item no longer exists. loadStore runs it, so that "Annuler" after a delete in the session finds
// the favourite again. ponytail: a new motif can get the id of a deleted one (nextKey), and with it its star; a
// unique motif id per draft would fix it.
export const pruneKeys = (store) => {
  const ok = (k) => findItem(store, k) !== null;
  return { ...store, favs: (store.favs ?? []).filter(ok), recents: (store.recents ?? []).filter(ok) };
};

// Templates: motif models shared by all drafts. Both return a new store.
export const addTemplate = (store, m) => {
  const templates = store.templates ?? [];
  return { ...store, templates: [...templates, { id: nextKey(templates, 't'), name: m.name, length: m.length, notes: m.notes }] };
};
export const removeTemplate = (store, id) => ({ ...store, templates: (store.templates ?? []).filter((t) => t.id !== id) });
export const renameTemplate = (store, id, name) => ({ ...store, templates: (store.templates ?? []).map((t) => (t.id === id ? { ...t, name } : t)) });

// Returns false when the storage refuses the write (full, blocked).
export function saveStore(store, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}
