import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning } from '../app/src/tuning.js';
import { parseLesson } from '../app/src/lesson.js';
import {
  newDraft, slugify, createHistory, addNotes, removeNotes, moveNotes, resizeNotes, setMeta, setSections,
  snap, copyNotes, paste, duplicate, sectionsOverlap, validate, draftToLesson, loadStore, saveStore, nextId, STORE_KEY,
  quantize, strum, readView, cleanTake, cleanNotes, setComments, setLyrics, fmtRange, fmtAt, songEnd, expand, blockSpan, blocksIn,
  repeatNotes, repeatBlocks, shiftBlocks, moveBlocks, removeBlocks, makeMotif, placeMotif, motifFromTemplate, detachBlock,
  renameMotif, removeMotif, inMotif, repriseSection, moveSection, arpeggioNotes, addArpeggio, chordsToArpeggio,
  addTemplate, removeTemplate, renameTemplate, itemKey, readKey, findItem, toggleFav, pushRecent, pruneKeys, RECENT_MAX,
  setLayer, proposeLayers, applyLayers,
} from '../app/src/studio-model.js';
import { draftToMidi, lessonMeta } from '../app/src/studio-midi.js';

const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');
const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));

// String indexes of valiha-16: 0 G3, 1 C4, 2 D4, 3 E4, 4 F4, 5 G4 ... 15 C6 (tube order is also pitch order).
function draft() {
  return {
    ...newDraft(1),
    id: 'essai', title: 'Essai', instruction: 'Jouez.', bpm: 72, author: 'Valiha',
    sections: [{ name: 'Début', startBeat: 0, endBeat: 4 }, { name: 'Fin', startBeat: 4, endBeat: 6 }],
    notes: [
      { id: 1, string: 1, beat: 2, length: 1 },
      { id: 2, string: 3, beat: 2, length: 1 },
      { id: 3, string: 5, beat: 3, length: 0.5 },
      { id: 4, string: 15, beat: 4, length: 1 },
    ],
  };
}

test('slugify removes accents and keeps letters, digits and dashes', () => {
  assert.equal(slugify('Frère Jacques !'), 'frere-jacques');
  assert.equal(slugify('  Ah ! vous dirai-je, maman '), 'ah-vous-dirai-je-maman');
  assert.ok(slugify('a'.repeat(60)).length <= 40);
});

test('undo after a move restores beats and strings, redo moves again', () => {
  const h = createHistory(draft());
  const before = h.draft;
  assert.ok(h.push(moveNotes([1, 3], 1.5, 2, tuning)));
  assert.deepEqual(h.draft.notes.find((n) => n.id === 1), { id: 1, string: 3, beat: 3.5, length: 1 });
  assert.equal(h.undoLabel, 'déplacer 2 notes');
  h.undo();
  assert.equal(h.draft, before);
  assert.equal(h.redoLabel, 'déplacer 2 notes');
  h.redo();
  assert.equal(h.draft.notes.find((n) => n.id === 3).string, 7);
  assert.equal(h.canRedo, false);
});

test('a new push clears redo, and a command that changes nothing is not pushed', () => {
  const h = createHistory(draft());
  h.push(removeNotes([4]));
  h.undo();
  assert.ok(h.canRedo);
  h.push(resizeNotes([1], 1));
  assert.equal(h.canRedo, false);
  assert.equal(h.push(removeNotes([99])), false);
  assert.equal(h.size, 1);
});

test('history keeps 200 steps', () => {
  const h = createHistory(draft());
  for (let k = 0; k < 205; k++) h.push(setMeta('bpm', 60 + k));
  assert.equal(h.size, 200);
  let n = 0;
  while (h.undo()) n++;
  assert.equal(n, 200);
  assert.equal(h.draft.bpm, 64);
});

test('a move keeps the block inside the rows and at beat 0 or later', () => {
  const d = draft();
  const up = moveNotes([3, 4], 0, 5, tuning).apply(d);
  assert.deepEqual(up.notes.filter((n) => n.id >= 3).map((n) => n.string), [5, 15]); // already at the top row
  const left = moveNotes([1, 3], -10, 0, tuning).apply(d);
  assert.deepEqual(left.notes.filter((n) => n.id === 1 || n.id === 3).map((n) => n.beat), [0, 1]);
});

test('resize keeps 1/16 beat at least', () => {
  const d = resizeNotes([3], -5).apply(draft());
  assert.equal(d.notes.find((n) => n.id === 3).length, 0.0625);
  assert.equal(resizeNotes([3], 1).label, "changer la durée d'une note");
  assert.equal(resizeNotes([1, 3], 1).label, 'changer la durée de 2 notes');
});

test('the id follows the title until the teacher changes it', () => {
  let d = { ...newDraft(1) };
  d = setMeta('title', 'Ma leçon').apply(d);
  assert.equal(d.id, 'ma-lecon');
  d = setMeta('id', '11-ma-lecon').apply(d);
  d = setMeta('title', 'Autre titre').apply(d);
  assert.equal(d.id, '11-ma-lecon');
  assert.equal(setMeta('title', 'x').label, 'modifier le titre');
});

test('sections stay sorted; overlap is detected', () => {
  const d = setSections([{ name: 'B', startBeat: 4, endBeat: 8 }, { name: 'A', startBeat: 0, endBeat: 4 }]).apply(draft());
  assert.deepEqual(d.sections.map((s) => s.name), ['A', 'B']);
  assert.equal(sectionsOverlap(d.sections), false);
  assert.equal(sectionsOverlap([{ startBeat: 0, endBeat: 5 }, { startBeat: 4, endBeat: 8 }]), true);
});

test('snap to the grid', () => {
  assert.equal(snap(1.3, 0.5), 1.5);
  assert.equal(snap(1.3, 0), 1.3);
  assert.equal(snap(0.1 + 0.2, 0.125), 0.25);
  // Grid 0 (no snap): the beat rounds to one tick (1/480 beat).
  assert.equal(snap(1.0013, 0), 1.002083);
  assert.equal(snap(0.1 + 0.2, 0), 0.3);
  assert.equal(snap(0.3, 1 / 3), 0.333333);
});

test('quantize: start and length to the grid, one grid step at least, one undo step', () => {
  const d = { ...draft(), notes: [{ id: 1, string: 1, beat: 1.1, length: 0.3 }, { id: 2, string: 2, beat: 0.9, length: 0.05 }, { id: 3, string: 3, beat: 0.3, length: 0.7 }] };
  const q = quantize([1, 2], 0.25).apply(d);
  assert.deepEqual(q.notes.slice(0, 2).map((n) => [n.beat, n.length]), [[1, 0.25], [1, 0.25]]);
  assert.equal(q.notes[2], d.notes[2]);
  assert.equal(quantize([1, 2], 0.25).label, 'aligner 2 notes');
  assert.deepEqual(quantize([3], 1 / 3).apply(d).notes[2], { id: 3, string: 3, beat: 0.333333, length: 0.666667 });
  assert.equal(quantize([1, 2], 0.25).apply(q), q); // already aligned: same draft
  const h = createHistory(d);
  h.push(quantize([1, 2, 3], 0.5));
  h.undo();
  assert.equal(h.draft, d);
});

test('strum: a note within 0.25 beat of the previous one joins the group, pitch order up or down, the end stays', () => {
  // Strings in pitch order: 1 C4 < 3 E4 < 5 G4. Notes 1 to 3 are one group; note 4 starts 0.4 beat after note 3.
  const d = { ...draft(), notes: [
    { id: 1, string: 5, beat: 2, length: 1 },
    { id: 2, string: 1, beat: 2, length: 1 },
    { id: 3, string: 3, beat: 2.1, length: 1 },
    { id: 4, string: 2, beat: 2.5, length: 1 },
  ] };
  const ids = [1, 2, 3, 4], at = (x) => x.notes.map((n) => [n.id, n.beat, n.length]);
  const up = strum(ids, 'up', 0.1, tuning).apply(d);
  assert.deepEqual(at(up), [[1, 2.2, 0.8], [2, 2, 1], [3, 2.1, 1], [4, 2.5, 1]]);
  const down = strum(ids, 'down', 0.1, tuning).apply(d);
  assert.deepEqual(at(down), [[1, 2, 1], [2, 2.2, 0.8], [3, 2.1, 1], [4, 2.5, 1]]);
  assert.equal(strum(ids, 'up', 0.1, tuning).label, 'gratter 4 notes');
  // Strum again: the group starts at its smallest beat.
  assert.deepEqual(strum(ids, 'up', 0.1, tuning).apply(down), up);
  assert.equal(strum(ids, 'up', 0.1, tuning).apply(up), up);
});

test('strum: a long strum (7 strings, 0.29 beat) stays one group when strummed again', () => {
  const notes = [0, 1, 2, 3, 4, 5, 6].map((s, k) => ({ id: k + 1, string: s, beat: 4 + k * 0.048, length: 0.5 }));
  const d = { ...draft(), notes }, ids = notes.map((n) => n.id);
  const down = strum(ids, 'down', 0.048, tuning).apply(d);
  assert.equal(Math.min(...down.notes.map((n) => n.beat)), 4);
  assert.equal(down.notes.find((n) => n.string === 6).beat, 4); // The highest string starts the strum down.
});

test('strum keeps 1/16 beat at least and leaves single notes as they are', () => {
  const d = { ...draft(), notes: [{ id: 1, string: 2, beat: 4, length: 0.1 }, { id: 2, string: 0, beat: 4, length: 1 }, { id: 3, string: 5, beat: 6, length: 1 }] };
  const s = strum([1, 2], 'up', 0.2, tuning).apply(d);
  assert.deepEqual(s.notes[0], { id: 1, string: 2, beat: 4.0375, length: 0.0625 }); // end stays at 4.1
  assert.equal(s.notes[1], d.notes[1]);
  assert.equal(strum([3], 'up', 0.2, tuning).apply(d), d);
  assert.equal(strum([2, 3], 'down', 0.2, tuning).apply(d), d); // 2 beats apart: two single notes
});

test('copy, paste and duplicate keep relative beats and strings', () => {
  const d = draft();
  const clip = copyNotes(d, [1, 3]);
  assert.deepEqual(clip, [{ string: 1, beat: 0, length: 1 }, { string: 5, beat: 1, length: 0.5 }]);
  const first = nextId(d);
  const p = paste(clip, 8).apply(d);
  assert.deepEqual(p.notes.filter((n) => n.id >= first).map((n) => [n.id, n.string, n.beat]), [[5, 1, 8], [6, 5, 9]]);
  assert.equal(paste(clip, 8).label, 'coller 2 notes');
  const dup = duplicate([1, 3]).apply(d);
  // Selection from beat 2 to 3.5: the copy starts at 3.5.
  assert.deepEqual(dup.notes.slice(-2).map((n) => [n.string, n.beat]), [[1, 3.5], [5, 4.5]]);
  assert.equal(addNotes([{ string: 2, beat: 1, length: 1 }]).label, 'ajouter une note');
});

test('validate: errors block, warnings point to notes', () => {
  assert.deepEqual(validate(draft(), tuning), { errors: [], warnings: [] });
  const bad = { ...draft(), title: ' ', id: 'Mon Id', bpm: 300, instruction: 'x'.repeat(161), notes: [],
    sections: [{ name: '', startBeat: 4, endBeat: 2 }, { name: 'B', startBeat: 1, endBeat: 6 }] };
  const fields = validate(bad, tuning).errors.map((e) => e.field);
  assert.deepEqual(fields, ['title', 'id', 'bpm', 'instruction', 'notes', 'section-0', 'section-0', 'sections']);
  assert.equal(validate(bad, tuning).errors[1].text, 'Utilisez des lettres minuscules, des chiffres et des tirets.');

  // Last note ends at beat 5; 1 s at 72 bpm is 1.2 beats: a section can end at 6.2, not 7.
  const late = { ...draft(), sections: [{ name: 'Tout', startBeat: 0, endBeat: 7 }] };
  assert.deepEqual(validate(late, tuning).errors.map((e) => e.field), ['section-0']);

  // Three left-hand notes (G3, D4, F4) at beat 0.5.
  const heavy = { ...draft(), notes: [...draft().notes,
    { id: 5, string: 0, beat: 0.5, length: 1 }, { id: 6, string: 2, beat: 0.5, length: 1 }, { id: 7, string: 4, beat: 0.5, length: 1 },
    { id: 8, string: 15, beat: 4.5, length: 1 }] };
  const w = validate(heavy, tuning).warnings;
  assert.deepEqual(w.map((x) => x.beat), [0.5, 0.5, 4.5]);
  assert.equal(w[0].text, 'Trop de notes pour la main gauche au temps 0,5 : une main joue deux cordes au plus.');
  assert.deepEqual(w[0].ids, [5, 6, 7]);
  assert.equal(w[1].text, "La première note arrive tôt : l'élève a peu de temps pour se préparer.");
  assert.deepEqual(w[2].ids, [4, 8]); // overlap on string 16
});

test('draftToLesson equals parseLesson of the exported song.mid', () => {
  const d = draft();
  const mine = draftToLesson(d, tuning);
  const theirs = parseLesson(lessonMeta(d), draftToMidi(d, tuning, Midi), tuning, Midi);
  assert.equal(mine.notes.length, theirs.notes.length);
  mine.notes.forEach((n, k) => {
    const o = theirs.notes[k];
    assert.equal(n.string, o.string);
    assert.equal(n.midi, o.midi);
    assert.ok(Math.abs(n.time - o.time) < 0.001);
    assert.ok(Math.abs(n.duration - o.duration) < 0.001);
  });
  assert.equal(mine.bpm, theirs.bpm);
  assert.ok(Math.abs(mine.duration - theirs.duration) < 0.001);
  mine.sections.forEach((s, k) => {
    assert.equal(s.name, theirs.sections[k].name);
    assert.ok(Math.abs(s.start - theirs.sections[k].start) < 0.001 && Math.abs(s.end - theirs.sections[k].end) < 0.001);
  });
});

test('storage: never throws, keeps the drafts and the open draft', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(loadStore(broken), { drafts: [], open: null, view: readView(), templates: [], favs: [], recents: [] });
  assert.equal(saveStore({ drafts: [] }, broken), false);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadStore(storage), { drafts: [], open: null, view: { tool: 'select', layer: 1, grid: 0.5, snap: true, strumMs: 40, preview: true, panel: true, zoom: false, lyrics: true, arrival: null, chip: 'lessons', sort: 'recent', arp: { size: 3, figure: 'up', step: 0.5, bars: 1 } }, templates: [], favs: [], recents: [] });
  assert.ok(saveStore({ drafts: [draft()], open: 'd-1' }, storage));
  const back = loadStore(storage);
  assert.deepEqual(back.drafts[0], draft());
  assert.equal(back.open, 'd-1');
  const kept = { tool: 'strum', layer: 2, grid: 1 / 3, snap: false, strumMs: 60, preview: false, panel: true, zoom: true, lyrics: false, arrival: 'in', chip: 'favs', sort: 'name', arp: { size: 4, figure: 'alberti', step: 1 / 3, bars: 4 } };
  saveStore({ drafts: [], open: null, view: kept }, storage);
  assert.deepEqual(loadStore(storage).view, kept);
  assert.deepEqual(readView({ tool: 'gomme', grid: 0.3, snap: 'non', strumMs: 50, preview: 'non', panel: 0, zoom: 1, lyrics: 'oui', arrival: 'haut', chip: 'tout', sort: 'date' }), readView());
  assert.equal(readView({ arrival: 'fall' }).arrival, 'fall');
  assert.equal(readView({ layer: 3 }).layer, 3);
  assert.equal(readView({ layer: 4 }).layer, 1);
  assert.deepEqual(readView({ arp: { size: 5, figure: 'zigzag', step: 0.2, bars: 3 } }).arp, readView().arp);
  assert.deepEqual(readView({ arp: { size: 4, figure: 'down', step: 0.25, bars: 2 } }).arp, { size: 4, figure: 'down', step: 0.25, bars: 2 });
  mem.set(STORE_KEY, '{bad');
  assert.deepEqual(loadStore(storage).drafts, []);
});

// cleanTake returns the notes by id, to compare without the order.
const byId = (notes) => Object.fromEntries(notes.map((n) => [n.id, { string: n.string, beat: n.beat, length: n.length }]));

test('cleanTake: a second note on the same string less than 1/8 beat later is a double detection', () => {
  const out = byId(cleanTake([
    { id: 1, string: 3, beat: 1.02, length: 0.48 },
    { id: 2, string: 3, beat: 1.1, length: 0.4 }, // 0.08 beat after note 1: removed.
    { id: 3, string: 3, beat: 2.3, length: 0.5 }, // Far after: kept.
  ], 0.5, tuning));
  assert.deepEqual(out, { 1: { string: 3, beat: 1, length: 0.5 }, 3: { string: 3, beat: 2.5, length: 0.5 } });
});

test('cleanTake: a strum group keeps its inner spread, its start goes to the grid', () => {
  const out = byId(cleanTake([
    { id: 1, string: 1, beat: 2.03, length: 0.45 }, // Up: strings 1, 3, 5.
    { id: 2, string: 3, beat: 2.08, length: 0.45 },
    { id: 3, string: 5, beat: 2.13, length: 0.45 },
    { id: 4, string: 5, beat: 4.1, length: 0.6 }, // Down: strings 5, 3, 1.
    { id: 5, string: 3, beat: 4.15, length: 0.6 },
    { id: 6, string: 1, beat: 4.2, length: 0.6 },
  ], 0.5, tuning));
  assert.deepEqual(out, {
    1: { string: 1, beat: 2, length: 0.5 }, 2: { string: 3, beat: 2.05, length: 0.5 }, 3: { string: 5, beat: 2.1, length: 0.5 },
    4: { string: 5, beat: 4, length: 0.5 }, 5: { string: 3, beat: 4.05, length: 0.5 }, 6: { string: 1, beat: 4.1, length: 0.5 },
  });
});

test('cleanTake: notes out of a strum group start on the nearest grid step, lengths one step at least', () => {
  const out = byId(cleanTake([
    { id: 1, string: 1, beat: 0, length: 0.3 }, // Group up: strings 1 and 5.
    { id: 2, string: 5, beat: 0.1, length: 0.3 },
    { id: 3, string: 3, beat: 0.2, length: 0.1 }, // Goes down after an up step: not in the group.
    { id: 4, string: 7, beat: 0.9, length: 0.6 }, // Alone.
  ], 0.25, tuning));
  assert.deepEqual(out, {
    1: { string: 1, beat: 0, length: 0.25 }, 2: { string: 5, beat: 0.1, length: 0.25 },
    3: { string: 3, beat: 0.25, length: 0.25 }, 4: { string: 7, beat: 1, length: 0.5 },
  });
});

test('cleanTake: grid 0 (snap off) uses 1/4 beat', () => {
  assert.deepEqual(byId(cleanTake([{ id: 1, string: 2, beat: 0.6, length: 0.2 }], 0, tuning)), { 1: { string: 2, beat: 0.5, length: 0.25 } });
});

test('cleanNotes: one command on the chosen notes, undo restores them', () => {
  const d = { ...draft(), notes: [
    { id: 1, string: 3, beat: 1.02, length: 0.48 }, { id: 2, string: 3, beat: 1.1, length: 0.4 }, { id: 3, string: 9, beat: 3.07, length: 1 },
  ] };
  const h = createHistory(d);
  assert.ok(h.push(cleanNotes([1, 2], 0.5, tuning)));
  assert.equal(h.undoLabel, 'nettoyer 2 notes');
  assert.deepEqual(h.draft.notes, [{ id: 1, string: 3, beat: 1, length: 0.5 }, { id: 3, string: 9, beat: 3.07, length: 1 }]);
  assert.equal(h.push(cleanNotes([1], 0.5, tuning)), false); // Clean already: no history step.
  h.undo();
  assert.deepEqual(h.draft, d);
});

test('setComments: one command, sorted by start, undo restores the list', () => {
  const h = createHistory(draft());
  assert.ok(h.push(setComments([{ startBeat: 4, endBeat: 6, text: 'B' }, { startBeat: 0, endBeat: 4.0000001, text: 'A' }])));
  assert.equal(h.undoLabel, 'modifier les commentaires');
  assert.deepEqual(h.draft.comments, [{ startBeat: 0, endBeat: 4, text: 'A' }, { startBeat: 4, endBeat: 6, text: 'B' }]);
  assert.equal(h.push(setComments(h.draft.comments)), false); // No change, no undo step.
  h.undo();
  assert.deepEqual(h.draft.comments, []);
});

test('validate: comments with no text, too long, start not before end, end after the song', () => {
  const ok = { ...draft(), comments: [{ startBeat: 0, endBeat: 6, text: 'Main gauche plus légère ici.' }, { startBeat: 2, endBeat: 4, text: 'x'.repeat(200) }] };
  assert.deepEqual(validate(ok, tuning).errors, []);
  // Last note ends at beat 5; 1 s at 72 bpm is 1.2 beats: a comment can end at 6.2, not 7.
  const bad = { ...draft(), comments: [
    { startBeat: 0, endBeat: 2, text: '  ' },
    { startBeat: 0, endBeat: 2, text: 'x'.repeat(201) },
    { startBeat: 3, endBeat: 3, text: 'A' },
    { startBeat: 1, endBeat: 7, text: 'B' },
  ] };
  assert.deepEqual(validate(bad, tuning).errors, [
    { field: 'comment-0', text: 'Écrivez le texte du commentaire 1.' },
    { field: 'comment-1', text: 'Le commentaire 2 dépasse 200 caractères.' },
    { field: 'comment-2', text: 'La fin du commentaire 3 doit venir après son début.' },
    { field: 'comment-3', text: 'Le commentaire 4 finit après la fin du morceau.' },
  ]);
});

test('comments: draftToLesson in seconds, old drafts read as no comment, range in bars and beats', () => {
  const d = { ...draft(), comments: [{ startBeat: 2.4, endBeat: 4.8, text: ' Plus fort. ' }, { startBeat: 1, endBeat: 1, text: 'x' }] };
  assert.deepEqual(draftToLesson(d, tuning).comments, [{ start: 2, end: 4, text: 'Plus fort.' }]); // 72 bpm
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const { comments, ...old } = draft();
  saveStore({ drafts: [old], open: null }, storage);
  assert.deepEqual(loadStore(storage).drafts[0].comments, []);
  assert.equal(fmtRange(8, 13.5, 4), 'Mesure 3, temps 1 à mesure 4, temps 2,5');
  assert.equal(fmtRange(0, 3, 3), 'Mesure 1, temps 1 à mesure 2, temps 1');
});

test('lyrics: new and old drafts, setLyrics, draftToLesson as parseLesson, validate, reprise and passage order', () => {
  assert.deepEqual(['artist', 'origin', 'recording', 'lyricsSource', 'lyrics'].map((k) => newDraft(1)[k]), ['', '', '', '', []]);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const { lyrics, artist, ...old } = draft();
  saveStore({ drafts: [old], open: null }, storage);
  const read = loadStore(storage).drafts[0];
  assert.deepEqual([read.lyrics, read.artist], [[], '']);

  // Onsets of layer 1 in draft(): beat 2 (a chord of 2 notes), 3 and 4.
  const d = { ...draft(), artist: ' Traditionnel ', origin: 'France', recording: 'https://example.org/a.ogg', lyricsSource: 'Domaine public' };
  const h = createHistory(d);
  assert.ok(h.push(setLyrics([{ startBeat: 4, text: 'dor', translation: '' }, { startBeat: 2, text: '[Do]Frè-re', translation: 'Brother' }])));
  assert.equal(h.undoLabel, 'modifier les paroles');
  assert.deepEqual(h.draft.lyrics.map((l) => l.startBeat), [2, 4]);
  assert.equal(h.push(setLyrics(h.draft.lyrics)), false);
  const l = draftToLesson(h.draft, tuning);
  assert.deepEqual([l.artist, l.origin, l.recording, l.lyricsSource], ['Traditionnel', 'France', 'https://example.org/a.ogg', 'Domaine public']);
  assert.deepEqual(l.lyrics.map((x) => [x.text, x.translation, x.syllables.map((s) => [s.text, s.chord, Math.round(s.start / l.beat)])]),
    [['Frère', 'Brother', [['Frè', 'Do', 2], ['re', null, 3]]], ['dor', null, [['dor', null, 4]]]]);
  assert.deepEqual(draftToLesson(draft(), tuning).lyrics, []);
  assert.equal(draftToLesson({ ...draft(), recording: 'http://example.org' }, tuning).recording, null);
  assert.deepEqual(validate(h.draft, tuning).errors, []);

  const errs = (x) => validate({ ...h.draft, ...x }, tuning).errors.map((e) => [e.field, e.text]);
  assert.deepEqual(errs({ lyricsSource: ' ' }), [['lyricsSource', 'Indiquez la source des paroles et leur licence.']]);
  assert.deepEqual(errs({ recording: 'http://example.org' }), [['recording', "L'adresse de l'enregistrement commence par https://."]]);
  assert.deepEqual(errs({ artist: 'a'.repeat(81) }).map((e) => e[0]), ['artist']);
  assert.deepEqual(errs({ lyrics: [{ startBeat: 2, text: 'Frè-re Jac', translation: '' }, { startBeat: 3, text: 'ques', translation: '' }] }),
    [['lyric-0', 'Ligne 1 des paroles : trop de syllabes pour les notes de cette ligne.']]);
  assert.deepEqual(errs({ lyrics: [{ startBeat: 2, text: ' ', translation: '' }] }), [['lyric-0', 'Écrivez le texte de la ligne 1 des paroles.']]);
  assert.deepEqual(errs({ lyrics: [{ startBeat: 2, text: 'a', translation: '' }, { startBeat: 2, text: 'b', translation: '' }] }).map((e) => e[0]), ['lyric-1']);
  assert.deepEqual(errs({ lyrics: [{ startBeat: 7, text: 'a', translation: '' }] }), [['lyric-0', 'La ligne 1 des paroles commence après la fin du morceau.']]);
  assert.deepEqual(errs({ lyrics: [{ startBeat: 2, text: '?', translation: '' }] }), [['lyric-0', "La ligne 1 des paroles n'a pas de syllabe."]]);
  assert.deepEqual(errs({ lyricsSource: '', lyrics: [] }), []);

  // A reprise of "Début" (0 to 4) moves the line at 4 by 4 beats; the passage order moves the lines with their passage.
  assert.deepEqual(repriseSection(0).apply(h.draft).lyrics.map((x) => x.startBeat), [2, 8]);
  assert.deepEqual(moveSection(1, 0).apply(h.draft).lyrics.map((x) => x.startBeat), [0, 4]);
  assert.equal(fmtAt(9.5, 4), 'Mesure 3, temps 2,5');
});

/* ---------- Motifs and blocks ---------- */

// Motif "Appel": strings 4 and 5 (rows 4 and 5), 2 beats. Block 1 at beat 8, block 2 at beat 12 one row higher.
function withBlocks() {
  return {
    ...draft(),
    motifs: [{ id: 'm-1', name: 'Appel', length: 2, notes: [{ id: 1, string: 4, beat: 0, length: 0.5 }, { id: 2, string: 5, beat: 1, length: 0.5 }] }],
    blocks: [{ id: 1, motif: 'm-1', beat: 8, shift: 0 }, { id: 2, motif: 'm-1', beat: 12, shift: 1 }],
  };
}
const blockNotes = (d) => expand(d, tuning).notes.filter((n) => n.from).map((n) => [n.id, n.string, n.beat]);

// Pushes the command, checks the label, undoes and checks that the draft is the same object again.
function undoable(d, c, label) {
  const h = createHistory(d);
  assert.ok(h.push(c));
  assert.equal(h.undoLabel, label);
  const after = h.draft;
  h.undo();
  assert.equal(h.draft, d);
  return after;
}

test('expand: free notes and block notes with ids, shift and from; out of the strings dropped', () => {
  const d = withBlocks();
  const x = expand(d, tuning);
  assert.deepEqual(x.motifs, []);
  assert.deepEqual(x.blocks, []);
  assert.deepEqual(x.notes.slice(0, 4), d.notes);
  assert.deepEqual(x.notes[4], { id: 1001001, string: 4, beat: 8, length: 0.5, from: { block: 1, note: 1 } });
  assert.deepEqual(blockNotes(d), [[1001001, 4, 8], [1001002, 5, 9], [1002001, 5, 12], [1002002, 6, 13]]);
  const top = { ...d, blocks: [{ id: 3, motif: 'm-1', beat: 0, shift: 10 }] }; // rows 14 and 15: string 16 is the last
  assert.deepEqual(blockNotes(top), [[1003001, 14, 0], [1003002, 15, 1]]);
  assert.deepEqual(blockNotes({ ...d, blocks: [{ id: 3, motif: 'm-1', beat: 0, shift: 11 }] }), [[1003001, 15, 0]]);
});

test('songEnd counts the motif length and the last note of each block; blockSpan and blocksIn', () => {
  const d = withBlocks();
  assert.equal(songEnd(d), 14); // block 2: 12 + 2
  const long = { ...d, motifs: [{ ...d.motifs[0], length: 1 }] };
  assert.equal(songEnd(long), 13.5); // block 2: last note ends at 12 + 1.5
  assert.deepEqual(blockSpan(d, d.blocks[0]), { start: 8, end: 10 });
  assert.deepEqual(blocksIn(d, 9, 12).map((b) => b.id), [1]);
  assert.deepEqual(blocksIn(d, 0, 20).map((b) => b.id), [1, 2]);
});

test('draftToLesson and validate read the blocks as notes', () => {
  const d = withBlocks();
  assert.equal(draftToLesson(d, tuning).notes.length, 8);
  assert.deepEqual(draftToLesson(d, tuning), draftToLesson(expand(d, tuning), tuning));
  assert.deepEqual(validate({ ...d, notes: [] }, tuning).errors, []);
  const bad = { ...d, motifs: [{ ...d.motifs[0], name: ' ' }], blocks: [...d.blocks, { id: 3, motif: 'm-9', beat: 0, shift: 0 }] };
  assert.deepEqual(validate(bad, tuning).errors, [
    { field: 'motif-m-1', text: 'Donnez un nom au motif 1.' },
    { field: 'block-3', text: "Le bloc du temps 0 pose un motif qui n'existe pas." },
  ]);
  const big = { ...d, motifs: [{ ...d.motifs[0], notes: Array.from({ length: 1000 }, (_, k) => ({ id: k + 1, string: 4, beat: k, length: 1 })) }] };
  assert.deepEqual(validate(big, tuning).errors.map((e) => e.text), ['Le motif « Appel » a plus de 999 notes.']);
  const out = { ...d, blocks: [{ id: 3, motif: 'm-1', beat: 6, shift: 11 }] };
  assert.deepEqual(validate(out, tuning).warnings, [{ ids: [1003001], beat: 6, block: 3,
    text: 'Notes de bloc hors des cordes au temps 6 : le décalage retire une note du motif « Appel ».' }]);
});

test('repeatNotes: copies at span * k, new ids, no change for count 1', () => {
  const d = draft();
  const after = undoable(d, repeatNotes([1, 3], 3, 4), 'répéter 2 notes');
  assert.deepEqual(after.notes.slice(4).map((n) => [n.id, n.string, n.beat]), [[5, 1, 6], [6, 5, 7], [7, 1, 10], [8, 5, 11]]);
  assert.equal(repeatNotes([1, 3], 1, 4).apply(d), d);
  assert.equal(repeatNotes([99], 2, 4).apply(d), d);
});

test('repeatBlocks: linked copies at motif length * k', () => {
  const d = withBlocks();
  const after = undoable(d, repeatBlocks([1], 3), 'répéter le bloc');
  assert.deepEqual(after.blocks.slice(2), [{ id: 3, motif: 'm-1', beat: 10, shift: 0 }, { id: 4, motif: 'm-1', beat: 12, shift: 0 }]);
  assert.equal(repeatBlocks([1, 2], 2).label, 'répéter 2 blocs');
  assert.equal(repeatBlocks([1], 1).apply(d), d);
});

test('shiftBlocks and moveBlocks: shift in rows, beat 0 or later, refuse when a block leaves the strings', () => {
  const d = withBlocks();
  const up = undoable(d, shiftBlocks([1], 1, tuning), "décaler le bloc d'une corde");
  assert.deepEqual(up.blocks[0], { id: 1, motif: 'm-1', beat: 8, shift: 1 });
  assert.equal(shiftBlocks([1, 2], -1, tuning).label, "décaler 2 blocs d'une corde");
  const high = { ...d, blocks: [{ id: 1, motif: 'm-1', beat: 8, shift: 10 }] };
  assert.equal(shiftBlocks([1], 1, tuning).apply(high).blocks[0].shift, 11); // one note stays
  const higher = shiftBlocks([1], 1, tuning).apply(high);
  assert.equal(shiftBlocks([1], 1, tuning).apply(higher), higher); // both notes would leave
  const moved = undoable(d, moveBlocks([1, 2], -20, -1, tuning), 'déplacer 2 blocs');
  assert.deepEqual(moved.blocks.map((b) => [b.beat, b.shift]), [[0, -1], [4, 0]]);
  assert.equal(moveBlocks([1], 0, 0, tuning).apply(d), d);
});

test('removeBlocks, makeMotif, placeMotif, detachBlock', () => {
  const d = withBlocks();
  assert.deepEqual(undoable(d, removeBlocks([2]), 'supprimer le bloc').blocks.map((b) => b.id), [1]);
  assert.equal(removeBlocks([9]).apply(d), d);

  const made = undoable(d, makeMotif([1, 3], 'Montée', 2, 2), 'créer le motif « Montée »');
  assert.deepEqual(made.notes.map((n) => n.id), [2, 4]);
  assert.deepEqual(made.motifs[1], { id: 'm-2', name: 'Montée', length: 2,
    notes: [{ id: 1, string: 1, beat: 0, length: 1 }, { id: 2, string: 5, beat: 1, length: 0.5 }] });
  assert.deepEqual(made.blocks[2], { id: 3, motif: 'm-2', beat: 2, shift: 0 });
  assert.equal(makeMotif([99], 'X', 0, 2).apply(d), d);

  const c = placeMotif('m-1', 16, 2);
  assert.deepEqual(undoable(d, c, 'poser le motif « Appel »').blocks[2], { id: 3, motif: 'm-1', beat: 16, shift: 2 });
  assert.equal(placeMotif('m-9', 0).apply(d), d);

  const free = undoable(d, detachBlock(2, tuning), 'détacher le bloc');
  assert.deepEqual(free.blocks.map((b) => b.id), [1]);
  assert.deepEqual(free.notes.slice(4), [{ id: 5, string: 5, beat: 12, length: 0.5 }, { id: 6, string: 6, beat: 13, length: 0.5 }]);
  assert.deepEqual(expand(free, tuning).notes.map((n) => [n.string, n.beat]).sort(), expand(d, tuning).notes.map((n) => [n.string, n.beat]).sort());
  assert.equal(detachBlock(9, tuning).apply(d), d);
});

test('templates: motifFromTemplate, addTemplate, removeTemplate, kept by loadStore and saveStore', () => {
  const d = withBlocks(), t = { id: 't-1', name: 'Appel', length: 2, notes: d.motifs[0].notes };
  const after = undoable(d, motifFromTemplate(t, 4), 'poser le modèle « Appel »');
  assert.deepEqual(after.motifs[1], { id: 'm-2', name: 'Appel 2', length: 2, notes: t.notes });
  assert.deepEqual(after.blocks[2], { id: 3, motif: 'm-2', beat: 4, shift: 0 });
  assert.equal(motifFromTemplate(t, 0).apply(after).motifs[2].name, 'Appel 3');

  let store = addTemplate({ drafts: [], open: null }, d.motifs[0]);
  store = addTemplate(store, { ...d.motifs[0], name: 'Écho' });
  assert.deepEqual(store.templates.map((x) => [x.id, x.name]), [['t-1', 'Appel'], ['t-2', 'Écho']]);
  assert.deepEqual(removeTemplate(store, 't-1').templates.map((x) => x.id), ['t-2']);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveStore({ ...store, drafts: [d], templates: [...store.templates, { id: 't-9', name: 'Vide', length: 0, notes: [] }, null] }, storage);
  const back = loadStore(storage);
  assert.deepEqual(back.templates, store.templates);
  assert.deepEqual(back.drafts[0], d);
  const { motifs, blocks, ...old } = draft();
  saveStore({ drafts: [old] }, storage);
  assert.deepEqual([loadStore(storage).drafts[0].motifs, loadStore(storage).drafts[0].blocks], [[], []]);
});

test('favourites and recent items: keys, toggle, push, prune, and the old store shape', () => {
  const d = { ...draft(), uid: 'd-1', motifs: [{ id: 'm-1', name: 'Appel', length: 2, notes: [] }] };
  const store = { drafts: [d], open: 'd-1', view: readView(), templates: [{ id: 't-1', name: 'Appel', length: 2, notes: [] }], favs: [], recents: [] };
  const lesson = itemKey('lesson', 'd-1'), tpl = itemKey('template', 't-1'), motif = itemKey('motif', 'm-1', 'd-1');
  assert.deepEqual([lesson, tpl, motif], ['lesson:d-1', 'template:t-1', 'motif:d-1:m-1']);
  assert.deepEqual(readKey(motif), { kind: 'motif', id: 'm-1', uid: 'd-1' });
  assert.deepEqual(readKey(tpl), { kind: 'template', id: 't-1' });
  assert.equal(findItem(store, lesson), d);
  assert.equal(findItem(store, tpl).name, 'Appel');
  assert.equal(findItem(store, motif).name, 'Appel');
  assert.equal(findItem(store, itemKey('motif', 'm-1', 'd-9')), null);

  // A new favourite goes first; a second toggle removes it.
  let s = toggleFav(toggleFav(store, lesson), motif);
  assert.deepEqual(s.favs, [motif, lesson]);
  assert.deepEqual(toggleFav(s, lesson).favs, [motif]);
  assert.deepEqual(store.favs, []); // Pure.

  // Newest first, no double, RECENT_MAX at most.
  s = pushRecent(pushRecent(pushRecent(store, lesson), tpl), lesson);
  assert.deepEqual(s.recents, [lesson, tpl]);
  for (let k = 0; k < 10; k++) s = pushRecent(s, `lesson:d-x${k}`);
  assert.equal(s.recents.length, RECENT_MAX);
  assert.equal(s.recents[0], 'lesson:d-x9');

  // The keys of items that no longer exist go.
  const gone = { ...store, favs: [lesson, 'lesson:d-9', motif, 'motif:d-1:m-7', 'template:t-5'], recents: [tpl, 'template:t-5'] };
  assert.deepEqual(pruneKeys(gone).favs, [lesson, motif]);
  assert.deepEqual(pruneKeys(gone).recents, [tpl]);

  // loadStore keeps them, prunes, and reads a store saved before the favourites.
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveStore({ ...gone, favs: [...gone.favs, 5, lesson], recents: Array.from({ length: 9 }, () => tpl) }, storage);
  assert.deepEqual(loadStore(storage).favs, [lesson, motif]);
  assert.deepEqual(loadStore(storage).recents, [tpl]);
  saveStore({ drafts: [d], open: 'd-1', view: { tool: 'pencil' } }, storage);
  assert.deepEqual([loadStore(storage).favs, loadStore(storage).recents, loadStore(storage).view.chip], [[], [], 'lessons']);

  assert.deepEqual(renameTemplate(store, 't-1', 'Écho').templates[0], { id: 't-1', name: 'Écho', length: 2, notes: [] });
  assert.equal(store.templates[0].name, 'Appel');
});

test('renameMotif and removeMotif (with its blocks)', () => {
  const d = withBlocks();
  assert.equal(undoable(d, renameMotif('m-1', 'Écho'), 'renommer le motif').motifs[0].name, 'Écho');
  assert.equal(renameMotif('m-1', 'Appel').apply(d), d);
  const gone = undoable(d, removeMotif('m-1'), 'supprimer le motif « Appel »');
  assert.deepEqual([gone.motifs, gone.blocks], [[], []]);
  assert.equal(removeMotif('m-9').apply(d), d);
});

test('inMotif: addNotes, moveNotes and removeNotes change every block of the motif', () => {
  const d = withBlocks();
  // Block 2 is one row higher: string 7 there is string 6 in the motif. Beat 13.5 there is 1.5 in the motif.
  const add = undoable(d, inMotif(addNotes([{ string: 7, beat: 13.5, length: 1 }]), 2, tuning), 'ajouter une note');
  assert.deepEqual(add.motifs[0].notes[2], { id: 3, string: 6, beat: 1.5, length: 1 });
  assert.equal(add.motifs[0].length, 2.5);
  assert.deepEqual(blockNotes(add).filter(([id]) => id % 1000 === 3), [[1001003, 6, 9.5], [1002003, 7, 13.5]]);

  const move = undoable(d, inMotif(moveNotes([1], 0.5, 2, tuning), 1, tuning), 'déplacer une note');
  assert.deepEqual(move.motifs[0].notes[0], { id: 1, string: 6, beat: 0.5, length: 0.5 });
  assert.deepEqual(blockNotes(move)[2], [1002001, 7, 12.5]);
  const early = inMotif(moveNotes([1, 2], -20, 0, tuning), 2, tuning).apply(d);
  assert.deepEqual(early.motifs[0].notes.map((n) => n.beat), [0, 0]); // a relative beat under 0 goes to 0

  const rm = undoable(d, inMotif(removeNotes([2]), 1, tuning), 'supprimer une note');
  assert.deepEqual(blockNotes(rm), [[1001001, 4, 8], [1002001, 5, 12]]);
  assert.equal(inMotif(removeNotes([9]), 1, tuning).apply(d), d);
  assert.equal(inMotif(removeNotes([1]), 9, tuning).apply(d), d);

  // A note out of the strings in this block stays in the motif; a new note takes the smallest free id.
  const top = { ...d, blocks: [{ id: 3, motif: 'm-1', beat: 0, shift: 11 }] }; // note 2 is out of the strings
  const t = inMotif(removeNotes([1]), 3, tuning).apply(top);
  assert.deepEqual(t.motifs[0].notes, [d.motifs[0].notes[1]]);
  const t2 = inMotif(addNotes([{ string: 15, beat: 1, length: 1 }]), 3, tuning).apply(t);
  assert.deepEqual(t2.motifs[0].notes.map((n) => [n.id, n.string]), [[1, 4], [2, 5]]);
});

test('repriseSection: free notes become a motif, later content moves, a reprise block and section', () => {
  const d = { ...draft(), comments: [{ startBeat: 4, endBeat: 6, text: 'Fin' }, { startBeat: 0, endBeat: 2, text: 'Début' }] };
  const after = undoable(d, repriseSection(0), 'reprendre le passage « Début »');
  assert.deepEqual(after.motifs, [{ id: 'm-1', name: 'Début', length: 4, notes: [
    { id: 1, string: 1, beat: 2, length: 1 }, { id: 2, string: 3, beat: 2, length: 1 }, { id: 3, string: 5, beat: 3, length: 0.5 }] }]);
  assert.deepEqual(after.blocks, [{ id: 1, motif: 'm-1', beat: 0, shift: 0 }, { id: 2, motif: 'm-1', beat: 4, shift: 0 }]);
  assert.deepEqual(after.notes, [{ id: 4, string: 15, beat: 8, length: 1 }]);
  assert.deepEqual(after.sections, [{ name: 'Début', startBeat: 0, endBeat: 4 }, { name: 'Début (reprise)', startBeat: 4, endBeat: 8 },
    { name: 'Fin', startBeat: 8, endBeat: 10 }]);
  assert.deepEqual(after.comments, [{ startBeat: 8, endBeat: 10, text: 'Fin' }, { startBeat: 0, endBeat: 2, text: 'Début' }]);
  assert.deepEqual(validate(after, tuning).errors, []);
  // A second reprise copies the block of the section, no new motif.
  const again = repriseSection(0).apply(after);
  assert.equal(again.motifs.length, 1);
  assert.deepEqual(again.blocks.map((b) => b.beat), [0, 8, 4]);
  assert.equal(repriseSection(5).apply(d), d);
});

test('moveSection: A B C to B A C with notes, blocks, comments; content before the first section stays', () => {
  const d = {
    ...draft(),
    sections: [{ name: 'A', startBeat: 1, endBeat: 3 }, { name: 'B', startBeat: 4, endBeat: 6 }, { name: 'C', startBeat: 6, endBeat: 7 }],
    notes: [{ id: 1, string: 0, beat: 0, length: 1 }, { id: 2, string: 1, beat: 1, length: 1 }, { id: 3, string: 2, beat: 4, length: 1 },
      { id: 4, string: 3, beat: 6, length: 3 }],
    comments: [{ startBeat: 4.5, endBeat: 5, text: 'B' }],
    motifs: withBlocks().motifs,
    blocks: [{ id: 1, motif: 'm-1', beat: 2, shift: 0 }],
  };
  // Segments: A [1, 4), B [4, 6), C [6, 9) (the song ends at 9). New order B A C from beat 1.
  const after = undoable(d, moveSection(0, 1), 'déplacer le passage « A »');
  assert.deepEqual(after.sections, [{ name: 'B', startBeat: 1, endBeat: 3 }, { name: 'A', startBeat: 3, endBeat: 5 }, { name: 'C', startBeat: 6, endBeat: 7 }]);
  assert.deepEqual(after.notes.map((n) => n.beat), [0, 3, 1, 6]);
  assert.deepEqual(after.blocks[0].beat, 4);
  assert.deepEqual(after.comments, [{ startBeat: 1.5, endBeat: 2, text: 'B' }]);
  assert.equal(moveSection(1, 1).apply(d), d);
  assert.equal(moveSection(0, 3).apply(d), d);
});

test('arpeggioNotes: each figure, sizes 3 and 4, tones out of the strings dropped', () => {
  const strings = (o) => arpeggioNotes({ root: 1, step: 0.5, beats: 4, ...o }, tuning).map((n) => n.string);
  // Root string 1 (do 4): chord rows 1, 3, 5 and 8 (do 5).
  assert.deepEqual(strings({ size: 3, figure: 'up' }), [1, 3, 5, 1, 3, 5, 1, 3]);
  assert.deepEqual(strings({ size: 3, figure: 'down' }), [5, 3, 1, 5, 3, 1, 5, 3]);
  assert.deepEqual(strings({ size: 3, figure: 'updown' }), [1, 3, 5, 3, 1, 3, 5, 3]);
  assert.deepEqual(strings({ size: 3, figure: 'alberti' }), [1, 5, 3, 5, 1, 5, 3, 5]);
  assert.deepEqual(strings({ size: 4, figure: 'up' }), [1, 3, 5, 8, 1, 3, 5, 8]);
  assert.deepEqual(strings({ size: 4, figure: 'updown' }), [1, 3, 5, 8, 5, 3, 1, 3]);
  assert.deepEqual(strings({ size: 4, figure: 'alberti' }), [1, 8, 3, 8, 5, 8, 1, 8]);
  assert.deepEqual(strings({ size: 4, figure: 'up', root: 10 }), [10, 12, 14, 10, 12, 14, 10, 12]); // row 17 is out
  const third = arpeggioNotes({ root: 1, size: 3, figure: 'up', step: 1 / 3, beats: 1 }, tuning);
  assert.deepEqual(third, [{ id: 1, string: 1, beat: 0, length: 0.333333 }, { id: 2, string: 3, beat: 0.333333, length: 0.333333 },
    { id: 3, string: 5, beat: 0.666667, length: 0.333333 }]);
});

test('addArpeggio: a motif named after the root and one block', () => {
  const d = draft(), opts = { root: 1, size: 3, figure: 'up', step: 0.25, beats: 2 };
  const after = undoable(d, addArpeggio(opts, 8, tuning), 'ajouter un arpège');
  assert.deepEqual(after.motifs[0], { id: 'm-1', name: 'Arpège do 4', length: 2, notes: arpeggioNotes(opts, tuning) });
  assert.deepEqual(after.blocks, [{ id: 1, motif: 'm-1', beat: 8, shift: 0 }]);
  assert.equal(expand(after, tuning).notes.length, 4 + 8);
});

test('chordsToArpeggio: each chord fills until the next start, single notes stay', () => {
  const d = { ...draft(), notes: [
    { id: 1, string: 5, beat: 0, length: 2 }, { id: 2, string: 1, beat: 0.03, length: 1 }, { id: 3, string: 3, beat: 0, length: 1 },
    { id: 4, string: 7, beat: 2, length: 1 },
    { id: 5, string: 2, beat: 3, length: 1 }, { id: 6, string: 6, beat: 3, length: 1 },
  ] };
  const after = undoable(d, chordsToArpeggio([1, 2, 3, 4, 5, 6], 'up', 0.5, tuning), 'arpéger 2 accords');
  assert.deepEqual(after.notes.map((n) => [n.id, n.string, n.beat, n.length]), [
    [4, 7, 2, 1],
    [5, 1, 0, 0.5], [6, 3, 0.5, 0.5], [7, 5, 1, 0.5], [8, 1, 1.5, 0.5], // first chord: until the single note at 2
    [9, 2, 3, 0.5], [10, 6, 3.5, 0.5], // last chord: its longest note, 1 beat
  ]);
  assert.equal(chordsToArpeggio([4, 5], 'up', 0.5, tuning).apply(d), d);
});

test('chordsToArpeggio: the figure keeps the lowest layer of its chord', () => {
  const d = { ...draft(), notes: [{ id: 1, string: 5, beat: 0, length: 1, layer: 3 }, { id: 2, string: 3, beat: 0, length: 1, layer: 2 }] };
  assert.deepEqual(chordsToArpeggio([1, 2], 'up', 0.5, tuning).apply(d).notes.map((n) => n.layer), [2, 2]);
});

test('inMotif keeps the label that a command sets in apply', () => {
  const d = { ...withBlocks(), motifs: [{ id: 'm-1', name: 'Accords', length: 2,
    notes: [{ id: 1, string: 1, beat: 0, length: 2 }, { id: 2, string: 3, beat: 0, length: 2 }] }] };
  const after = undoable(d, inMotif(chordsToArpeggio([1, 2], 'up', 0.5, tuning), 1, tuning), 'arpéger un accord');
  assert.deepEqual(after.motifs[0].notes.map((n) => [n.id, n.string, n.beat]), [[1, 1, 0], [2, 3, 0.5], [3, 1, 1], [4, 3, 1.5]]);
});

test('key of a draft: Do by default; a draft with no tuning or an unknown one reads in Do; Sol stays', () => {
  assert.equal(newDraft(1).tuning, 'valiha-16');
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const { tuning: _, ...old } = draft();
  saveStore({ drafts: [old, { ...draft(), uid: 'd-2', tuning: 'valiha-12' }, { ...draft(), uid: 'd-3', tuning: 'valiha-16-sol' }], open: null }, storage);
  assert.deepEqual(loadStore(storage).drafts.map((d) => d.tuning), ['valiha-16', 'valiha-16', 'valiha-16-sol']);
});

test('key switch: setMeta tuning is one command, the notes stay on their strings, undo restores Do', () => {
  const d = draft(), h = createHistory(d), cmd = setMeta('tuning', 'valiha-16-sol');
  assert.equal(cmd.label, "modifier l'accord");
  assert.ok(h.push(cmd));
  assert.equal(h.draft.tuning, 'valiha-16-sol');
  assert.equal(h.draft.notes, d.notes);
  assert.ok(!h.push(setMeta('tuning', 'valiha-16-sol'))); // Same key: no command.
  assert.ok(h.undo());
  assert.equal(h.draft, d);
  assert.equal(lessonMeta(h.draft).tuning, 'valiha-16');
});

/* ---------- Layers ---------- */

test('setLayer: an undoable command on the free notes; layer 1 has no key; no change gives the same draft', () => {
  const h = createHistory(draft());
  assert.ok(h.push(setLayer([1, 3, 99], 2)));
  assert.equal(h.undoLabel, 'palier 2 pour 2 notes');
  assert.deepEqual(h.draft.notes.map((n) => n.layer), [2, undefined, 2, undefined]);
  assert.equal(h.push(setLayer([1], 2)), false);
  assert.ok(h.push(setLayer([1, 2], 1)));
  assert.equal(h.undoLabel, 'palier 1 pour une note');
  assert.equal('layer' in h.draft.notes[0], false);
  h.undo();
  h.undo();
  assert.deepEqual(h.draft, draft());
});

test('proposeLayers: rules 1 to 6 on a small song (4 beats per bar)', () => {
  // valiha-16 strings: 1 C4, 2 D4, 3 E4, 4 F4, 5 G4, 6 A4, 8 C5, 9 D5.
  const notes = [
    // The notes alone (ids 3, 4, 5, 10, 11, 12) have the median pitch 64.5: the melody is near E4 and F4.
    [1, 1, 0], [2, 8, 0], // bar 1, first beat: C4 is the lead note (layer 1), the octave C5 is layer 2 (rule 5).
    [3, 5, 1], // on a beat (rule 3).
    [4, 3, 1.5], // half beat (rule 5).
    [5, 4, 1.25], // other (rule 6).
    [6, 2, 2], [7, 6, 2.03], // one group (less than 1/16 beat apart): D4 lead (rule 3), A4 other (rule 6).
    [8, 9, 4.5], [9, 1, 4.5], [10, 3, 5.25], // bar 2 has no note on a beat: C4 lead of its first group (rule 4).
    [11, 3, 9.25], [12, 5, 9.5], // bar 3: E4 first group (rule 4), G4 half beat (rule 5).
  ].map(([id, string, beat]) => ({ id, string, beat, length: 0.25 }));
  const layers = proposeLayers(notes, 4, tuning);
  assert.deepEqual([...layers].sort((a, b) => a[0] - b[0]).map((x) => x[1]), [1, 2, 1, 2, 3, 1, 3, 3, 1, 3, 1, 2]);
  // No note alone: the lead note is the highest note.
  const chordsOnly = [[1, 1, 0], [2, 8, 0]].map(([id, string, beat]) => ({ id, string, beat, length: 1 }));
  assert.deepEqual([...proposeLayers(chordsOnly, 4, tuning)].sort((a, b) => a[0] - b[0]).map((x) => x[1]), [2, 1]);
  assert.deepEqual([...proposeLayers([], 4, tuning)], []);
});

test('applyLayers: proposeLayers on the chosen free notes, or all; no change gives the same draft', () => {
  const h = createHistory(draft());
  assert.ok(h.push(applyLayers([], tuning)));
  assert.equal(h.undoLabel, 'proposer les paliers');
  // Beat 2: C4 and E4 together, E4 is the top note; C4 goes to layer 3.
  assert.deepEqual(h.draft.notes.map((n) => n.layer ?? 1), [3, 1, 1, 1]);
  assert.equal(h.push(applyLayers(undefined, tuning)), false);
  assert.ok(h.push(setLayer([2], 3)));
  assert.ok(h.push(applyLayers([1], tuning))); // C4 alone: top of its group on a beat.
  assert.deepEqual(h.draft.notes.map((n) => n.layer ?? 1), [1, 3, 1, 1]);
});

test('layers: expand, draftToLesson and the note commands keep the layer', () => {
  const d = { ...draft(), notes: [{ id: 1, string: 1, beat: 2, length: 1, layer: 3 }, { id: 2, string: 3, beat: 3, length: 1 }],
    motifs: [{ id: 'm-1', name: 'M', length: 1, notes: [{ id: 1, string: 5, beat: 0, length: 1, layer: 2 }] }],
    blocks: [{ id: 1, motif: 'm-1', beat: 4, shift: 1 }] };
  assert.deepEqual(expand(d, tuning).notes.map((n) => n.layer ?? 1), [3, 1, 2]);
  assert.deepEqual(draftToLesson(d, tuning).notes.map((n) => n.layer), [3, 1, 2]);
  const layers = (x) => x.notes.map((n) => n.layer ?? 1);
  assert.deepEqual(layers(paste(copyNotes(d, [1, 2]), 8).apply(d)), [3, 1, 3, 1]);
  assert.deepEqual(layers(duplicate([1]).apply(d)), [3, 1, 3]);
  assert.deepEqual(layers(repeatNotes([1], 2, 4).apply(d)), [3, 1, 3]);
  assert.deepEqual(layers(moveNotes([1], 1, 1, tuning).apply(d)), [3, 1]);
  assert.deepEqual(layers(detachBlock(1, tuning).apply(d)), [3, 1, 2]);
  const m = makeMotif([1, 2], 'N', 2, 2).apply(d);
  assert.deepEqual(m.motifs[1].notes.map((n) => n.layer ?? 1), [3, 1]);
  // A move inside the motif keeps the layer of the motif note.
  const x = inMotif(moveNotes([1], 1, 0, tuning), 1, tuning).apply(d);
  assert.deepEqual(x.motifs[0].notes.map((n) => [n.beat, n.layer]), [[1, 2]]);
});

test('validate: a warning when no note is in layer 1', () => {
  const d = { ...draft(), notes: draft().notes.map((n) => ({ ...n, layer: 2 })) };
  const w = validate(d, tuning).warnings;
  assert.deepEqual(w, [{ ids: [], beat: 0, text: "Le palier 1 est vide : la version Simple n'a pas de note." }]);
  assert.deepEqual(validate({ ...d, notes: [...d.notes.slice(1), { ...d.notes[0], layer: undefined }] }, tuning).warnings, []);
});
