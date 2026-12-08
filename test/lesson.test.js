import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning } from '../app/src/tuning.js';
import { parseLesson, roman, shortTitle } from '../app/src/lesson.js';
import { createScorer } from '../app/src/score.js';

// app/vendor/package.json marks the UMD file as CommonJS.
const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');

const read = (path) => fs.readFileSync(new URL(`../app/${path}`, import.meta.url));
const tuning = buildTuning(JSON.parse(read('tunings/valiha-16.json')));
const path = JSON.parse(read('lessons/index.json')).path;
const load = (id) => parseLesson(JSON.parse(read(`lessons/${id}/lesson.json`)), read(`lessons/${id}/song.mid`), tuning, Midi);

test('the path has the 10 lessons', () => {
  assert.equal(path.length, 10);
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

test('shortTitle: before the comma, whole words up to max, no small word at the end', () => {
  assert.equal(shortTitle('Ah ! vous dirai-je, maman', 20), 'Ah ! vous dirai-je');
  assert.equal(shortTitle('Découvrir les cordes', 20), 'Découvrir les cordes');
  assert.equal(shortTitle('Alternance des mains', 19), 'Alternance');
  assert.equal(shortTitle('Deux cordes ensemble', 17), 'Deux cordes');
  assert.equal(shortTitle('Arpèges', 3), 'Arpèges');
});
