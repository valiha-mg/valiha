import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning } from '../app/src/tuning.js';
import { parseLesson } from '../app/src/lesson.js';
import {
  newDraft, slugify, createHistory, addNotes, removeNotes, moveNotes, resizeNotes, setMeta, setSections,
  snap, copyNotes, paste, duplicate, sectionsOverlap, validate, draftToLesson, loadStore, saveStore, nextId, STORE_KEY,
  quantize, strum, readView, cleanTake, cleanNotes, setComments, fmtRange,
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
  assert.deepEqual(loadStore(broken), { drafts: [], open: null, view: readView() });
  assert.equal(saveStore({ drafts: [] }, broken), false);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadStore(storage), { drafts: [], open: null, view: { tool: 'select', grid: 0.5, snap: true, strumMs: 40, preview: true, panel: true, arrival: null } });
  assert.ok(saveStore({ drafts: [draft()], open: 'd-1' }, storage));
  const back = loadStore(storage);
  assert.deepEqual(back.drafts[0], draft());
  assert.equal(back.open, 'd-1');
  const kept = { tool: 'strum', grid: 1 / 3, snap: false, strumMs: 60, preview: false, panel: true, arrival: 'in' };
  saveStore({ drafts: [], open: null, view: kept }, storage);
  assert.deepEqual(loadStore(storage).view, kept);
  assert.deepEqual(readView({ tool: 'gomme', grid: 0.3, snap: 'non', strumMs: 50, preview: 'non', panel: 0, arrival: 'haut' }), readView());
  assert.equal(readView({ arrival: 'fall' }).arrival, 'fall');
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
