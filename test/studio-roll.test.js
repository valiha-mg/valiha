import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning } from '../app/src/tuning.js';
import { newDraft, createHistory, removeNotes, removeBlocks, makeMotif, moveNotes, shiftBlocks, draftToLesson } from '../app/src/studio-model.js';
import { vibration, chain, what, selText, repeatSpan, copyClip, pasteClip, movedIndex, withLayer, lyricMarks } from '../app/src/studio-roll.js';

const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));

test('vibration: full at the pluck, still before it and from 600 ms', () => {
  assert.equal(vibration(0), 1);
  for (const age of [-1, 600, 601, 5000, NaN]) assert.equal(vibration(age), 0);
});

test('vibration: the string swings to both sides, inside a damped envelope', () => {
  let low = 0;
  for (let age = 0; age < 600; age += 5) {
    const v = vibration(age);
    assert.ok(Math.abs(v) <= (1 - age / 600) ** 2 + 1e-12, `${v} at ${age} ms`);
    low = Math.min(low, v);
  }
  assert.ok(low < -0.3); // It swings to the other side, not only back to rest.
  assert.ok(Math.abs(vibration(550)) < 0.01); // Almost still at the end.
});

// Free notes 1 and 2 at beats 0 and 1; notes 3 and 4 become the motif "Appel" with one block at beat 4.
function draft() {
  const d = { ...newDraft(1), notes: [
    { id: 1, string: 4, beat: 0, length: 1 }, { id: 2, string: 5, beat: 1, length: 1 },
    { id: 3, string: 6, beat: 4, length: 1 }, { id: 4, string: 7, beat: 5, length: 1 },
  ] };
  return makeMotif([3, 4], 'Appel', 4, 2).apply(d);
}

test('labels: what and selText name the notes and the blocks', () => {
  assert.equal(what(1, 0), 'une note');
  assert.equal(what(3, 2), '3 notes et 2 blocs');
  assert.equal(what(0, 1), 'le bloc');
  assert.equal(selText(0, 0), '');
  assert.equal(selText(1, 0), '1 note sélectionnée');
  assert.equal(selText(2, 0), '2 notes sélectionnées');
  assert.equal(selText(0, 1), '1 bloc sélectionné');
  assert.equal(selText(2, 1), '2 notes et 1 bloc sélectionnés');
});

test('chain: one undo step, the label joins the commands that change the draft', () => {
  const h = createHistory(draft());
  const before = h.draft;
  assert.ok(h.push(chain(removeNotes([1]), null, removeNotes([99]), removeBlocks([1]))));
  assert.equal(h.draft.notes.length, 1);
  assert.equal(h.draft.blocks.length, 0);
  assert.equal(h.undoLabel, 'supprimer une note et supprimer le bloc');
  assert.ok(h.undo());
  assert.equal(h.draft, before);
  assert.equal(h.push(chain(removeNotes([99]), false)), false); // No change: no history step.
});

test('chain: notes and blocks shift by one string together', () => {
  const d = chain(moveNotes([1], 0, 1, tuning), shiftBlocks([1], 1, tuning)).apply(draft());
  assert.equal(d.notes.find((n) => n.id === 1).string, 5);
  assert.equal(d.blocks[0].shift, 1);
});

test('repeatSpan: from start to end rounded up to the grid step, one step at least', () => {
  assert.equal(repeatSpan(0, 2, 0.5), 2);
  assert.equal(repeatSpan(0.3, 2.3, 0.5), 2);
  assert.equal(repeatSpan(0, 2.1, 0.5), 2.5);
  assert.equal(repeatSpan(1, 1.1, 1), 1);
  assert.equal(repeatSpan(0, 1, 1 / 3), 1);
});

test('copyClip and pasteClip: a linked block in the same draft, plain notes elsewhere', () => {
  const d = draft();
  assert.equal(copyClip(d, [], [], tuning), null);
  const clip = copyClip(d, [2], [1], tuning);
  assert.deepEqual(clip.notes, [{ string: 5, beat: 0, length: 1 }]); // Beats from the first start (beat 1).
  assert.equal(clip.blocks[0].beat, 3);
  assert.deepEqual(clip.blocks[0].notes, [{ string: 6, beat: 0, length: 1 }, { string: 7, beat: 1, length: 1 }]);

  const same = pasteClip(clip, 8, d.uid), a = same.apply(d);
  assert.equal(same.label, 'coller une note et le bloc');
  assert.deepEqual(a.blocks.at(-1), { id: 2, motif: 'm-1', beat: 11, shift: 0 });
  assert.deepEqual(a.notes.at(-1), { id: 3, string: 5, beat: 8, length: 1 });

  const other = pasteClip(clip, 8, 'd-autre'), b = other.apply(d);
  assert.equal(other.label, 'coller 3 notes');
  assert.equal(b.blocks.length, 1);
  assert.deepEqual(b.notes.slice(2).map((n) => [n.string, n.beat]), [[5, 8], [6, 11], [7, 12]]);

  // The motif is gone: its notes come back as plain notes.
  const gone = { ...d, motifs: [], blocks: [] };
  assert.equal(pasteClip(clip, 0, d.uid).apply(gone).notes.length, 5);
});

test('withLayer: the key layer for layer 2 or 3 only', () => {
  const n = { string: 4, beat: 0, length: 1 };
  assert.equal(withLayer(n, 1), n);
  assert.equal(withLayer(n, undefined), n);
  assert.deepEqual(withLayer(n, 3), { ...n, layer: 3 });
});

test('copyClip and pasteClip keep the layer of each note', () => {
  const d = { ...newDraft(1), notes: [{ id: 1, string: 4, beat: 1, length: 1, layer: 2 }, { id: 2, string: 5, beat: 2, length: 1 }] };
  const clip = copyClip(d, [1, 2], [], tuning);
  assert.deepEqual(clip.notes, [{ string: 4, beat: 0, length: 1, layer: 2 }, { string: 5, beat: 1, length: 1 }]);
  const a = pasteClip(clip, 8, d.uid).apply(d);
  assert.deepEqual(a.notes.slice(2).map((n) => n.layer), [2, undefined]);
});

test('movedIndex: the place of each passage after one passage moves', () => {
  const order = (k, to) => [0, 1, 2, 3].map((i) => movedIndex(i, k, to));
  assert.deepEqual(order(0, 2), [2, 0, 1, 3]);
  assert.deepEqual(order(3, 1), [0, 2, 3, 1]);
  assert.deepEqual(order(1, 1), [0, 1, 2, 3]);
});

test('lyricMarks: each syllable at the beat of its note, with its chord; a syllable with no note has no place', () => {
  // Onsets of layer 1: beat 0 (a chord of 2 notes), 1 and 3. The note of layer 2 at beat 2 is not an onset.
  const d = {
    ...newDraft(1), bpm: 90,
    notes: [[1, 0], [3, 0], [2, 1], [4, 2, 2], [5, 3]].map(([string, beat, layer], k) => withLayer({ id: k + 1, string, beat, length: 1 }, layer ?? 1)),
    lyrics: [{ startBeat: 0, text: '[Do]Frè-re _ [Sol]Jac-ques', translation: '' }],
  };
  assert.deepEqual(lyricMarks(draftToLesson(d, tuning)), [{ beat: 0, text: 'Frè', chord: 'Do' }, { beat: 1, text: 're', chord: null }]);
  assert.deepEqual(lyricMarks(null), []);
});
