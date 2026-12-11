import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_S, clockText, takeTitle, fileName, trimBounds, takeNotes } from '../app/src/record.js';
import { keepNotes } from '../app/src/keep.js';

test('clock: minutes and seconds, 10 minutes at most', () => {
  assert.equal(MAX_S, 600);
  assert.deepEqual([0, 0.99, 42, 65, 600].map(clockText), ['0:00', '0:00', '0:42', '1:05', '10:00']);
  assert.equal(clockText(-1), '0:00');
});

test('title of the take: date and time, local time', () => {
  assert.equal(takeTitle(new Date(2026, 11, 11, 21, 30)), 'Prise du 11 déc. à 21 h 30');
  assert.equal(takeTitle(new Date(2026, 4, 3, 9, 5)), 'Prise du 3 mai à 9 h 05');
});

test('file name: slug of the title, no accents, date and time', () => {
  const d = new Date(2026, 11, 11, 21, 30);
  assert.equal(fileName('Leçon 4 : Ny fitiavana', d, 'wav'), 'valiha-lecon-4-ny-fitiavana-2026-12-11-21h30.wav');
  assert.equal(fileName('', d, 'wav'), 'valiha-2026-12-11-21h30.wav');
  assert.equal(fileName(' -- !! ', d, 'wav'), 'valiha-2026-12-11-21h30.wav');
  assert.equal(fileName('Été « à » Ambohimanga', new Date(2026, 0, 2, 3, 4), 'webm'), 'valiha-ete-a-ambohimanga-2026-01-02-03h04.webm');
  // 40 characters at most, with no hyphen at the end of the cut.
  assert.equal(fileName(`${'a'.repeat(39)} b`, d, 'wav'), `valiha-${'a'.repeat(39)}-2026-12-11-21h30.wav`);
  assert.equal(fileName('x'.repeat(60), d, 'wav'), `valiha-${'x'.repeat(40)}-2026-12-11-21h30.wav`);
});

test('trim: first to last loud sample, plus the pad, inside the take', () => {
  const s = new Float32Array(100);
  s[30] = 0.5;
  s[60] = -0.03;
  assert.deepEqual(trimBounds(s, 10, 0.02, 0.5), { from: 25, to: 66 });
  // Int16: the same threshold on the scale of 32767.
  const i = new Int16Array(100);
  i[30] = 600; // 0.018: under the threshold.
  i[40] = 700; // 0.021
  assert.deepEqual(trimBounds(i, 10, 0.02, 0.5), { from: 35, to: 46 });
  // At the edges of the take.
  const e = new Float32Array(10);
  e[0] = e[9] = 1;
  assert.deepEqual(trimBounds(e, 10), { from: 0, to: 10 });
});

test('trim: all silent gives all the take', () => {
  assert.deepEqual(trimBounds(new Int16Array(50), 10), { from: 0, to: 50 });
  assert.deepEqual(trimBounds(new Float32Array(0), 10), { from: 0, to: 0 });
});

test('notes of the trimmed part: keepNotes, and the beat of the first sample', () => {
  const events = [{ string: 3, ms: 500, velocity: 100 }, { string: 4, ms: 2000, velocity: 90 }, { string: 5, ms: 3500, velocity: 80 },
    { string: 6, ms: 5000, velocity: 70 }];
  const r = takeNotes(events, 1000, 5000); // 2000 and 3500: 5000 is out.
  assert.deepEqual(r.notes, keepNotes(events.slice(1, 3)));
  assert.deepEqual(r.notes.map((n) => [n.string, n.beat]), [[4, 2], [5, 3.5]]);
  assert.equal(r.startBeat, 1); // The first note is 1 s after the first sample.
  assert.equal(takeNotes(events, 1700, 9000).startBeat, 1.7);
  assert.equal(takeNotes(events, 0, 9000).notes.length, 4);
});

test('notes of the trimmed part: no note', () => {
  assert.deepEqual(takeNotes([], 0, 1000), { notes: [], startBeat: 1 });
  assert.deepEqual(takeNotes([{ string: 1, ms: 1500, velocity: 100 }], 0, 1000), { notes: [], startBeat: 1 });
});

test('takeNotes: the notes that the app played in listen mode are kept with the strings of the player', () => {
  const r = takeNotes([{ string: 1, ms: 1000, velocity: 100, by: 'app' }, { string: 2, ms: 2000, velocity: 90, by: 'player' }], 0, 5000);
  assert.deepEqual(r.notes.map((n) => n.string), [1, 2]);
});
