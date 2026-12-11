import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, alignLyrics, lyricAt, bandAt, syllableNotes, syllableGrade, LYRIC_MAX, CHORD_MAX } from '../app/src/lyrics.js';

const shown = (text) => parseLine(text).map((s) => [s.text, s.chord, s.space, s.extend]);

test('parseLine: `-` cuts a word, `--` shows a hyphen, spaces between words', () => {
  assert.deepEqual(shown('  Ah !  vous   di-rai--je, ma-man,  '), [
    ['Ah !', null, false, false],
    ['vous', null, true, false],
    ['di', null, true, false],
    ['rai-', null, false, false],
    ['je,', null, false, false],
    ['ma', null, true, false],
    ['man,', null, false, false],
  ]);
  assert.deepEqual(parseLine(''), []);
  assert.deepEqual(parseLine(null), []);
});

test('parseLine: a chord goes on the syllable after it, also inside a word or alone as a word', () => {
  assert.deepEqual(shown('[Do]Frè-re Jac-ques, [Sol]dor-mez vous ?'), [
    ['Frè', 'Do', false, false],
    ['re', null, false, false],
    ['Jac', null, true, false],
    ['ques,', null, false, false],
    ['dor', 'Sol', true, false],
    ['mez', null, false, false],
    ['vous ?', null, true, false],
  ]);
  assert.deepEqual(shown('rai-[Sol]sonne [Fa] la'), [['rai', null, false, false], ['sonne', 'Sol', false, false], ['la', 'Fa', true, false]]);
  // A chord over CHORD_MAX characters is text.
  const long = 'x'.repeat(CHORD_MAX + 1);
  assert.deepEqual(shown(`[${long}]a`), [[`[${long}]a`, null, false, false]]);
});

test('parseLine: `_` extends, opening marks go with the syllable after them', () => {
  assert.deepEqual(shown('« Oh _ là »'), [
    ['« Oh', null, false, false],
    ['', null, true, true],
    ['là »', null, true, false],
  ]);
});

// 4 notes of layer 1 at 0, 1, 2, 3 s (the one at 1 s is a chord of two notes), one note of layer 2 at 1.5 s.
const notes = [
  { time: 0, layer: 1 }, { time: 1, layer: 1 }, { time: 1.02, layer: 1 }, { time: 1.5, layer: 2 },
  { time: 2, layer: 1 }, { time: 3 }, { time: 5, layer: 1 },
];
const beat = (b) => b; // One beat is one second.

test('alignLyrics: a chord is one onset, layer 2 is out, a line stops at the next one', () => {
  const [a, b] = alignLyrics([{ startBeat: 4, text: 'fin' }, { startBeat: 0, text: '[Do]un deux trois', translation: ' one ' }], notes, beat, 7);
  assert.deepEqual(a, {
    start: 0, end: 4, text: 'un deux trois', translation: 'one',
    syllables: [
      { text: 'un', chord: 'Do', space: false, start: 0, end: 1 },
      { text: 'deux', chord: null, space: true, start: 1, end: 2 },
      { text: 'trois', chord: null, space: true, start: 2, end: 3 },
    ],
  });
  assert.deepEqual(b.syllables, [{ text: 'fin', chord: null, space: false, start: 5, end: 7 }]);
});

test('alignLyrics: `_` takes one onset; a syllable with no onset has no time', () => {
  const [l] = alignLyrics([{ startBeat: 0, text: 'la _ li lo lu' }], notes, beat, 7);
  assert.deepEqual(l.syllables.map((s) => [s.text, s.start, s.end]), [
    ['la', 0, 2], ['li', 2, 3], ['lo', 3, 5], ['lu', 5, 7],
  ]);
  const [m] = alignLyrics([{ startBeat: 2, text: 'a b' }, { startBeat: 4, text: 'c' }], notes, beat, 7);
  assert.deepEqual(m.syllables.map((s) => [s.text, s.start, s.end]), [['a', 2, 3], ['b', 3, 4]]);
  const [n] = alignLyrics([{ startBeat: 2, text: 'a b c' }, { startBeat: 4, text: 'd' }], notes, beat, 7);
  assert.deepEqual(n.syllables.at(-1), { text: 'c', chord: null, space: true, start: null, end: null });
});

test('alignLyrics: bad lines are skipped, never throws', () => {
  assert.deepEqual(alignLyrics('non', notes, beat, 7), []);
  assert.deepEqual(alignLyrics(null, notes, beat, 7), []);
  const lines = [
    null, 'texte', { startBeat: -1, text: 'a' }, { startBeat: 'x', text: 'a' }, { startBeat: 7, text: 'a' },
    { startBeat: 0, text: '   ' }, { startBeat: 0, text: 'a'.repeat(LYRIC_MAX + 1) }, { startBeat: 0, text: '[Do] -' },
    { startBeat: 1, text: 'b', translation: 3 }, { startBeat: 1, text: 'autre' },
  ];
  const out = alignLyrics(lines, notes, beat, 7);
  assert.deepEqual(out.map((l) => [l.start, l.text, l.translation]), [[1, 'b', null]]);
});

test('lyricAt: the line and the syllable that hold t', () => {
  const al = alignLyrics([{ startBeat: 0, text: 'un deux' }, { startBeat: 2, text: 'trois quatre cinq six' }], notes, beat, 7);
  assert.deepEqual(lyricAt(al, -1), { line: -1, syllable: -1 });
  assert.deepEqual(lyricAt(al, 0), { line: 0, syllable: 0 });
  assert.deepEqual(lyricAt(al, 1.5), { line: 0, syllable: 1 });
  assert.deepEqual(lyricAt(al, 2), { line: 1, syllable: 0 });
  assert.deepEqual(lyricAt(al, 6), { line: 1, syllable: 2 }); // "cinq" holds 5 to 7, "six" has no onset.
  assert.deepEqual(lyricAt(al, 7), { line: -1, syllable: -1 });
  assert.deepEqual(lyricAt([], 1), { line: -1, syllable: -1 });
});

test('bandAt: the line that holds t, else the line to come, -1 after the last one', () => {
  const al = alignLyrics([{ startBeat: 1, text: 'un deux' }, { startBeat: 3, text: 'trois' }], notes, beat, 4);
  assert.deepEqual(bandAt(al, 0), { first: 0, line: -1, syllable: -1 }); // Before the first line: the first line.
  assert.deepEqual(bandAt(al, 2), { first: 0, line: 0, syllable: 1 });
  assert.deepEqual(bandAt(al, 3.5), { first: 1, line: 1, syllable: 0 });
  assert.equal(bandAt(al, 4).first, -1);
  assert.equal(bandAt([], 1).first, -1);
});

test('syllableNotes: the notes of layer 1 of the onset of each syllable', () => {
  const ids = notes.map((n, id) => ({ ...n, id }));
  const al = alignLyrics([{ startBeat: 0, text: 'un deux' }, { startBeat: 2, text: 'trois quatre cinq six' }], ids, beat, 7);
  const on = syllableNotes(al, ids).map((l) => l.map((s) => s.map((n) => n.id)));
  assert.deepEqual(on, [[[0], [1, 2]], [[4], [5], [6], []]]); // The note of layer 2 at 1.5 s is out.
  assert.deepEqual(syllableNotes([], ids), []);
});

test('syllableGrade: hit when all the notes are hit or passed, miss when one is a miss', () => {
  const g = (map) => (n) => map[n.id] ?? null;
  const two = [{ id: 1 }, { id: 2 }];
  assert.equal(syllableGrade(two, g({ 1: 'perfect', 2: 'good' })), 'hit');
  assert.equal(syllableGrade(two, g({ 1: 'perfect', 2: 'passed' })), 'hit');
  assert.equal(syllableGrade(two, g({ 1: 'perfect' })), null);
  assert.equal(syllableGrade(two, g({ 2: 'miss' })), 'miss');
  assert.equal(syllableGrade(two, g({ 1: 'good', 2: 'miss' })), 'miss');
  assert.equal(syllableGrade([], g({})), null);
});
