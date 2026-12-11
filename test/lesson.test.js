import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning, buildInstrument, defaultStrings } from '../app/src/tuning.js';
import {
  parseLesson, fitNotes, loadLesson, roman, commentAt, loadComments, saveComments, COMMENTS_KEY,
  trackLayer, layersOf, versionNames, splitVersion, loadVersions, saveVersions, versionFor, VERSIONS_KEY,
} from '../app/src/lesson.js';
import { createScorer } from '../app/src/score.js';

// app/vendor/package.json marks the UMD file as CommonJS.
const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');

const read = (path) => fs.readFileSync(new URL(`../app/${path}`, import.meta.url));
const tuning = buildTuning(JSON.parse(read('tunings/valiha-16.json')));
const path = JSON.parse(read('lessons/index.json')).path;
const load = (id) => parseLesson(JSON.parse(read(`lessons/${id}/lesson.json`)), read(`lessons/${id}/song.mid`), tuning, Midi);

test('the path has the 11 lessons', () => {
  assert.equal(path.length, 11);
  assert.equal(path[0], '01-cordes');
});

for (const id of path) {
  test(`lesson ${id} is playable`, () => {
    const meta = JSON.parse(read(`lessons/${id}/lesson.json`));
    const l = load(id);
    assert.equal(l.id, id);
    assert.deepEqual(l.unplayable, []);
    assert.ok(l.notes.length > 0);
    assert.equal(l.bpm, meta.bpm);
    assert.ok(l.sections.length >= 2 && l.sections.length <= 4);
    for (const s of l.sections) assert.ok(s.start >= 0 && s.start < s.end && s.end <= l.duration, s.name);
    assert.equal(l.notes[0].beat, 2);
    l.notes.forEach((n, i) => assert.equal(n.id, i));
  });
}

test('lesson 01: times, strings and duration', () => {
  const l = load('01-cordes');
  assert.equal(l.notes.length, 16);
  assert.deepEqual(l.notes.map((n) => n.string), [...Array(16).keys()]);
  assert.deepEqual(l.notes.slice(0, 2).map((n) => [n.time, n.hand]), [[2, 'left'], [3, 'right']]);
  assert.equal(l.duration, 19); // last note 17 s, 1 s long, plus 1 s
  assert.deepEqual(l.sections[1], { name: 'Cordes 9 à 16', start: 10, end: 18 });
  assert.equal(l.beat, 1); // 60 bpm
  assert.equal(l.beatsPerBar, 4); // no time signature in the file
});

test('lesson 09: one beat is 0.75 s at 80 bpm, one bar is 3 s', () => {
  const l = load('09-frere-jacques');
  assert.equal(l.beat, 0.75);
  assert.equal(l.beat * l.beatsPerBar, 3);
});

test('beatsPerBar comes from the first time signature', () => {
  const midi = new Midi();
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] });
  midi.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 480 });
  const l = parseLesson({ id: 'x', sections: [] }, midi.toArray(), tuning, Midi);
  assert.equal(l.beatsPerBar, 3);
  assert.equal(l.beat, 0.5); // 120 bpm
});

test('lesson 08: notes together are sorted by string', () => {
  const [a, b] = load('08-deux-cordes').notes;
  assert.equal(a.time, b.time);
  assert.deepEqual([a.midi, b.midi], [60, 64]);
});

test('lesson 08: nextGroup gives the two notes of each third', () => {
  const s = createScorer(load('08-deux-cordes').notes);
  assert.deepEqual(s.nextGroup().map((n) => n.midi), [60, 64]);
  s.hit(1, 2);
  s.hit(3, 2);
  assert.deepEqual(s.nextGroup(2).map((n) => n.midi), [62, 65]);
});

test('notes with no string are removed and listed', () => {
  const midi = new Midi();
  const track = midi.addTrack();
  track.addNote({ midi: 61, ticks: 0, durationTicks: 480 });
  track.addNote({ midi: 60, ticks: 480, durationTicks: 480 });
  track.addNote({ midi: 61, ticks: 960, durationTicks: 480 });
  const l = parseLesson({ id: 'x', sections: [] }, midi.toArray(), tuning, Midi);
  assert.equal(l.bpm, 120); // no tempo in the file
  assert.deepEqual(l.unplayable, [61]);
  assert.deepEqual(l.notes.map((n) => [n.midi, n.time]), [[60, 0.5]]);
});

test('roman numbers of the sleeves', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9, 10, 14, 19, 40, 49, 99].map(roman),
    ['I', 'II', 'III', 'IV', 'V', 'VIII', 'IX', 'X', 'XIV', 'XIX', 'XL', 'XLIX', 'XCIX']);
});

test('comments: seconds at base tempo, sorted by start, invalid entries skipped', () => {
  const midi = new Midi(); // 120 bpm: one beat is 0.5 s.
  midi.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 480 * 8 }); // Ends at 4 s, the lesson at 5 s.
  const comments = [
    { startBeat: 4, endBeat: 8, text: '  Plus lent ici.  ' },
    { startBeat: 0, endBeat: 2, text: 'Début.' },
    { startBeat: 1, endBeat: 3, text: '' },
    { startBeat: 1, endBeat: 3, text: 'x'.repeat(201) },
    { startBeat: 3, endBeat: 3, text: 'Vide.' },
    { startBeat: -1, endBeat: 3, text: 'Avant.' },
    { startBeat: 2, endBeat: 11, text: 'Après la fin.' },
    { startBeat: '2', endBeat: 4, text: 'Texte.' },
    null,
  ];
  const l = parseLesson({ id: 'x', comments }, midi.toArray(), tuning, Midi);
  assert.deepEqual(l.comments, [{ start: 0, end: 1, text: 'Début.' }, { start: 2, end: 4, text: 'Plus lent ici.' }]);
  assert.deepEqual(parseLesson({ id: 'x', comments: 'non' }, midi.toArray(), tuning, Midi).comments, []);
  assert.deepEqual(load('01-cordes').comments, []);
});

test('commentAt: the latest start wins, the end is out', () => {
  const list = [{ start: 0, end: 10, text: 'a' }, { start: 2, end: 4, text: 'b' }, { start: 3, end: 6, text: 'c' }];
  assert.equal(commentAt(list, 1).text, 'a');
  assert.equal(commentAt(list, 2.5).text, 'b');
  assert.equal(commentAt(list, 3.5).text, 'c');
  assert.equal(commentAt(list, 5).text, 'c');
  assert.equal(commentAt(list, 10), null);
  assert.equal(commentAt([], 0), null);
});

test('comments of the learner: never throw, bad entries go', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(loadComments(broken), {});
  assert.equal(saveComments({}, broken), false);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadComments(storage), {});
  const all = { '01-cordes': [{ start: 2, end: 4, text: 'Main gauche.' }] };
  assert.ok(saveComments(all, storage));
  assert.deepEqual(loadComments(storage), all);
  mem.set(COMMENTS_KEY, JSON.stringify({ a: [{ start: 3, end: 2, text: 'x' }, { start: 4, end: 5, text: ' ' }, { start: 1, end: 2, text: 'ok' }], b: 'x' }));
  assert.deepEqual(loadComments(storage), { a: [{ start: 1, end: 2, text: 'ok' }] });
  mem.set(COMMENTS_KEY, '{bad');
  assert.deepEqual(loadComments(storage), {});
});

/* ---------- A lesson in Sol (tuning valiha-16-sol) ---------- */
const sol = buildTuning(JSON.parse(read('tunings/valiha-16-sol.json')));
// sol 4, fa♯ 4, mi 4, fa♯ 5: one note per beat from beat 2, at 60 bpm.
function solSong() {
  const m = new Midi();
  m.header.setTempo(60);
  const t = m.addTrack();
  [67, 66, 64, 78].forEach((midi, i) => t.addNote({ midi, ticks: (2 + i) * m.header.ppq, durationTicks: m.header.ppq / 2 }));
  return m.toArray();
}
const solMeta = { id: 'sol', title: 'En Sol', instruction: 'x', tuning: 'valiha-16-sol', bpm: 60 };

test('a lesson in Sol reads with valiha-16-sol: fa♯ on the fa strings, the tuning id in the lesson', () => {
  const l = parseLesson(solMeta, solSong(), sol, Midi);
  assert.equal(l.tuning, 'valiha-16-sol');
  assert.deepEqual(l.unplayable, []);
  assert.deepEqual(l.notes.map((n) => [n.midi, n.string, n.hand]), [[67, 5, 'right'], [66, 4, 'left'], [64, 3, 'right'], [78, 11, 'right']]);
  assert.deepEqual(parseLesson(solMeta, solSong(), tuning, Midi).unplayable, [66, 78]); // valiha-16 has no fa♯.
  assert.equal(load('01-cordes').tuning, 'valiha-16');
});

test('a lesson in Sol on a valiha in Do keeps its strings (the hint says to tune the fa strings)', () => {
  const l = parseLesson(solMeta, solSong(), sol, Midi);
  for (const strings of [defaultStrings(16), defaultStrings(16, 'sol')]) {
    const r = fitNotes(l.notes, buildInstrument({ id: 'x', name: 'x', strings }));
    assert.deepEqual([r.moved, r.removed], [0, 0]);
    assert.deepEqual(r.notes.map((n) => n.string), [5, 4, 3, 11]);
  }
});

test('loadLesson: a function gives the reference tuning from the field tuning', async (t) => {
  const files = { 'b/lessons/sol/lesson.json': JSON.stringify(solMeta), 'b/lessons/sol/song.mid': solSong() };
  t.mock.method(globalThis, 'fetch', async (url) => new Response(files[url], { status: files[url] ? 200 : 404 }));
  globalThis.Midi = Midi; // The browser global of app/vendor/Midi.js.
  t.after(() => { delete globalThis.Midi; });
  const asked = [];
  const l = await loadLesson('b', 'sol', (id) => { asked.push(id); return sol; });
  assert.deepEqual(asked, ['valiha-16-sol']);
  assert.equal(l.notes.length, 4);
  await assert.rejects(loadLesson('b', 'none', sol));
});

/* ---------- Layers and versions ---------- */

test('trackLayer: "Palier 2" and "Palier 3" (trim, any case), else 1', () => {
  assert.deepEqual(['Palier 2', ' palier 3 ', 'PALIER2', 'Palier 1', 'Palier 4', 'Mélodie', '', undefined, null].map(trackLayer),
    [2, 3, 2, 1, 1, 1, 1, 1, 1]);
});

test('layersOf: the layers present, sorted; no note or no field gives [1]', () => {
  assert.deepEqual(layersOf([]), [1]);
  assert.deepEqual(layersOf([{}, {}]), [1]);
  assert.deepEqual(layersOf([{ layer: 3 }, {}, { layer: 3 }]), [1, 3]);
  assert.deepEqual(layersOf([{ layer: 3 }, { layer: 2 }]), [2, 3]);
});

test('versionNames: no choice for one layer, then Simple ... Complète', () => {
  assert.deepEqual(versionNames(0), []);
  assert.deepEqual(versionNames(1), []);
  assert.deepEqual(versionNames(2), ['Simple', 'Complète']);
  assert.deepEqual(versionNames(3), ['Simple', 'Enrichie', 'Complète']);
});

test('splitVersion: layers 1 and 3 give 2 versions; same objects, same order; the version is bounded', () => {
  const notes = [{ id: 0 }, { id: 1, layer: 3 }, { id: 2, layer: 1 }, { id: 3, layer: 3 }];
  const one = splitVersion(notes, 1);
  assert.deepEqual(one.played.map((n) => n.id), [0, 2]);
  assert.deepEqual(one.ghosts.map((n) => n.id), [1, 3]);
  assert.equal(one.played[0], notes[0]);
  assert.deepEqual(splitVersion(notes, 2), { played: notes, ghosts: [] });
  assert.deepEqual(splitVersion(notes, 9).ghosts, []);
  assert.deepEqual(splitVersion(notes, 0).ghosts.map((n) => n.id), [1, 3]);
  assert.deepEqual(splitVersion(notes, 0), splitVersion(notes, Number.NaN));
});

test('versions of the learner: a section, else the whole lesson, else 1; bad values go', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(loadVersions(broken), {});
  assert.equal(saveVersions({}, broken), false);
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadVersions(storage), {});
  const all = { a: { all: 2, 1: 3 } };
  assert.ok(saveVersions(all, storage));
  assert.deepEqual(loadVersions(storage), { a: { all: 2, 1: 3 } });
  assert.equal(versionFor(all, 'a', 1), 3);
  assert.equal(versionFor(all, 'a', 0), 2);
  assert.equal(versionFor(all, 'a', -1), 2);
  assert.equal(versionFor(all, 'a', 'custom'), 2);
  assert.equal(versionFor({ a: { 1: 3 } }, 'a', -1), 1);
  assert.equal(versionFor(all, 'b', 1), 1);
  mem.set(VERSIONS_KEY, JSON.stringify({ a: { all: 4, 0: 0, 1: 2.5, 2: '2', 3: 3, x: 2 }, b: { all: 0 }, c: 'x', d: [2] }));
  assert.deepEqual(loadVersions(storage), { a: { 3: 3 } });
  mem.set(VERSIONS_KEY, '{bad');
  assert.deepEqual(loadVersions(storage), {});
});

test('parseLesson: a note gets the layer of its track; lesson 10 has 3 layers', () => {
  assert.deepEqual(layersOf(load('01-cordes').notes), [1]);
  const l = load('10-ah-vous-dirai-je');
  assert.deepEqual(layersOf(l.notes), [1, 2, 3]);
  // Bar 1: C4 + C5 (layer 2), C4, G4 + G5 (layer 3), G4.
  assert.deepEqual(l.notes.slice(0, 6).map((n) => [n.beat, n.midi, n.layer]),
    [[2, 60, 1], [2, 72, 2], [3, 60, 1], [4, 67, 1], [4, 79, 3], [5, 67, 1]]);
  assert.equal(splitVersion(l.notes, 1).played.length, 42);
  assert.ok(fitNotes(l.notes, tuning).notes.every((n) => n.layer >= 1));
});

test('leadIn: whole bars, the count-in, the fall of the first note', async () => {
  const { leadIn } = await import('../app/src/lesson.js');
  const L = { beat: 0.5, beatsPerBar: 4 }; // 120 bpm: a bar is 2 s.
  assert.equal(leadIn(L, 0, 0, 2.6, 0), 4); // A note at 0 needs 2.6 s: 2 bars.
  assert.equal(leadIn(L, 0, 0, 2.6, 3), 6); // The count-in is longer.
  assert.equal(leadIn(L, 0, 3, 2.6, 0), 0); // An intro of 3 s: no lead-in.
  assert.equal(leadIn(L, 0, 3, 2.6, 1), 2); // The count-in only.
  assert.equal(leadIn(L, 8, 9, 2.6, 0), 2); // A section: from its start.
  assert.equal(leadIn(L, 0, null, 2.6, 0), 0); // No note.
  assert.equal(leadIn(L, 0, 0.6, 2.6, 0), 2); // 2.0 s exactly: one bar.
});

test('song card and lyrics (format 1.5): trimmed strings, a bad value gives null, lyrics on layer 1', () => {
  const midi = new Midi(); // 120 bpm: one beat is 0.5 s.
  const track = midi.addTrack();
  for (const b of [0, 1, 2]) track.addNote({ midi: 60, ticks: 480 * b, durationTicks: 480 });
  const meta = {
    id: 'x', artist: '  Traditionnel ', origin: 'France', recording: ' https://commons.wikimedia.org/wiki/File:A.ogg ',
    lyricsSource: ' Domaine public ', lyrics: [{ startBeat: 0, text: '[Do]Frè-re Jac' }, { startBeat: 9, text: 'trop tard' }],
    source: ' Mélodie traditionnelle ', licence: 'CC BY-SA 4.0',
  };
  const l = parseLesson(meta, midi.toArray(), tuning, Midi);
  assert.equal(l.artist, 'Traditionnel');
  assert.equal(l.origin, 'France');
  assert.equal(l.recording, 'https://commons.wikimedia.org/wiki/File:A.ogg');
  assert.equal(l.lyricsSource, 'Domaine public');
  assert.deepEqual([l.source, l.licence], ['Mélodie traditionnelle', 'CC BY-SA 4.0']);
  assert.deepEqual(l.lyrics, [{ start: 0, end: 2.5, text: 'Frère Jac', translation: null, syllables: [
    { text: 'Frè', chord: 'Do', space: false, start: 0, end: 0.5 },
    { text: 're', chord: null, space: false, start: 0.5, end: 1 },
    { text: 'Jac', chord: null, space: true, start: 1, end: 2.5 },
  ] }]);

  const bad = parseLesson({ id: 'x', artist: 'x'.repeat(81), origin: '  ', recording: 'http://a.org/b.ogg', lyricsSource: 3, lyrics: 'non' },
    midi.toArray(), tuning, Midi);
  assert.deepEqual([bad.artist, bad.origin, bad.recording, bad.lyricsSource, bad.lyrics], [null, null, null, null, []]);
  assert.equal(parseLesson({ id: 'x', recording: 'https:// a' }, midi.toArray(), tuning, Midi).recording, null);
  const none = load('01-cordes');
  assert.deepEqual([none.artist, none.origin, none.recording, none.lyricsSource, none.lyrics], [null, null, null, null, []]);
});

test('lesson 09: every syllable of the lyrics has a time', () => {
  const l = load('09-frere-jacques');
  assert.equal(l.lyrics.length, 4);
  assert.equal(l.lyrics[0].text, 'Frère Jacques, frère Jacques,');
  assert.ok(l.lyrics.every((line) => line.syllables.every((s) => s.start != null)));
});
