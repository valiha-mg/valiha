import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, buildInstrument, defaultStrings } from '../app/src/tuning.js';
import {
  createDownsampler, createKeep, trimWindow, keepNotes, refString, keepTitle, freeDraft, RATE, KEEP_S,
} from '../app/src/keep.js';

const reference = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const inst = (strings) => buildInstrument({ id: 'v', name: 'V', strings });

test('notes: first note at beat 2, one beat per second, rounded to one tick', () => {
  const notes = keepNotes([{ string: 3, ms: 1000 }, { string: 5, ms: 1500.4 }, { string: 7, ms: 4000 }]);
  assert.deepEqual(notes.map((n) => n.beat), [2, 2.5, 5]); // 2.5004 is 2.5 at 1/480 beat.
  assert.deepEqual(notes.map((n) => n.id), [1, 2, 3]);
  assert.ok(notes.every((n) => n.length === 0.5));
});

test('notes: sorted by time, shorter when the same string sounds again, 1/16 beat at least', () => {
  const notes = keepNotes([{ string: 2, ms: 300 }, { string: 2, ms: 0 }, { string: 2, ms: 310 }, { string: 4, ms: 0 }]);
  const two = notes.filter((n) => n.string === 2);
  assert.deepEqual(two.map((n) => n.beat), [2, 2.3, 2.310417]); // 2.31 is 1109 ticks.
  assert.equal(two[0].length, 0.3);
  assert.equal(two[1].length, 1 / 16); // 5 ticks apart: the minimum.
  assert.equal(two[2].length, 0.5);
  assert.equal(notes.find((n) => n.string === 4).length, 0.5);
});

test('notes: one string heard twice at one beat is one note', () => {
  assert.equal(keepNotes([{ string: 1, ms: 0 }, { string: 1, ms: 0 }, { string: 2, ms: 0 }]).length, 2);
});

test('strings: same index with 16 strings, nearest string of valiha-16 by pitch else', () => {
  const sixteen = inst(defaultStrings(16));
  for (let i = 0; i < 16; i++) assert.equal(refString(sixteen, reference, i), i);
  // 8 strings, the first one tuned to la 3 (57): nearest is sol 3 (string 1, index 0).
  const eight = inst([{ pitch: 57.3, hand: 'left' }, ...defaultStrings(8).slice(1)]);
  assert.equal(refString(eight, reference, 0), 0);
  assert.equal(refString(eight, reference, 1), 1); // do 4
  // 20 strings: ré 6 (86) is over do 6 (84), the highest string of valiha-16 (index 15).
  const twenty = inst(defaultStrings(20));
  assert.equal(refString(twenty, reference, 16), 15);
  assert.equal(refString(twenty, reference, 8), 8); // do 5, same pitch
});

test('downsampling 48 kHz to 16 kHz: average of 3 samples, no drift across blocks', () => {
  const down = createDownsampler(48000), input = Float32Array.from({ length: 4800 }, (_, k) => (k % 3) / 10);
  const out = [];
  for (let at = 0; at < input.length; at += 1024) out.push(...down(input.subarray(at, at + 1024)));
  assert.equal(out.length, 1599); // The last output sample waits for the next block.
  assert.ok(out.every((v) => v === Math.round(0.1 * 32767)));
});

test('downsampling 44.1 kHz to 16 kHz: 16000 samples per second, the level stays', () => {
  const down = createDownsampler(44100);
  let n = 0, sum = 0;
  for (let s = 0; s < 44100 * 2; s += 1024) {
    const out = down(new Float32Array(Math.min(1024, 44100 * 2 - s)).fill(-0.5));
    n += out.length;
    for (const v of out) sum += v;
  }
  assert.ok(Math.abs(n - 32000) <= 1);
  assert.equal(sum / n, Math.round(-0.5 * 32767));
});

test('downsampling clips to -1..1', () => {
  const out = createDownsampler(16000)(Float32Array.of(2, -2, 0));
  assert.deepEqual([...out], [32767, -32767]);
});

test('trim window: 1 s before the first note to 2 s after the last note, inside the buffer', () => {
  // Full window: startBeat 1.
  assert.deepEqual(trimWindow(5000, 9000, 20 * RATE, KEEP_S * RATE), { from: 4 * RATE, to: 11 * RATE, startBeat: 1 });
  // The first note 0.4 s after the start: the sound starts at sample 0, beat 1.6.
  assert.deepEqual(trimWindow(400, 3000, 6 * RATE, KEEP_S * RATE), { from: 0, to: 5 * RATE, startBeat: 1.6 });
  // The last note 0.5 s ago: the sound ends at the last sample.
  assert.equal(trimWindow(1000, 3000, 3.5 * RATE, KEEP_S * RATE).to, 3.5 * RATE);
  // The ring keeps 10 s of 30: the sound starts at the oldest sample.
  assert.deepEqual(trimWindow(20500, 25000, 30 * RATE, 10 * RATE), { from: 20 * RATE, to: 27 * RATE, startBeat: 1.5 });
});

test('keep buffer: notes in ms from the first sample, old notes go, clip of the ring', () => {
  const keep = createKeep(48000, 2); // A ring of 2 s.
  keep.push(new Float32Array(48000).fill(0.25), 96000); // 1 s, first stream index 96000.
  keep.note(4, 96000 + 24000); // 0.5 s.
  keep.note(6, 96000 + 36000); // 0.75 s.
  assert.deepEqual(keep.notes, [{ string: 4, ms: 500 }, { string: 6, ms: 750 }]);
  const { samples, startBeat } = keep.clip();
  assert.equal(startBeat, 1.5); // Starts at sample 0, 0.5 s before the first note.
  assert.equal(samples.length, keep.written); // Up to the last sample.
  assert.ok(samples.every((v) => v === Math.round(0.25 * 32767)));
  keep.push(new Float32Array(48000 * 2), 96000 + 48000); // 2 s more: the ring holds 1 s to 3 s, the notes go.
  assert.equal(keep.notes.length, 0);
  keep.note(1, 96000 + 48000 * 2.5);
  keep.clear();
  assert.equal(keep.notes.length, 0);
});

test('draft: title, tempo, source, author of the most recent draft', () => {
  const date = new Date(2026, 11, 9, 21, 30), notes = keepNotes([{ string: 1, ms: 0 }]);
  assert.equal(keepTitle(date), 'Jeu libre du 9 déc. à 21 h 30');
  assert.equal(keepTitle(new Date(2026, 4, 3, 9, 5)), 'Jeu libre du 3 mai à 9 h 05');
  const d = freeDraft(notes, [{ author: 'A', updated: '2026-12-01T00:00:00Z' }, { author: 'B', updated: '2026-12-08T00:00:00Z' }], date);
  assert.equal(d.uid, `d-${date.getTime()}`);
  assert.equal(d.title, 'Jeu libre du 9 déc. à 21 h 30');
  assert.deepEqual([d.id, d.instruction, d.bpm, d.beatsPerBar, d.tuning, d.author, d.source, d.licence],
    ['', '', 60, 4, 'valiha-16', 'B', 'Jeu libre', 'CC BY-SA 4.0']);
  assert.deepEqual(d.sections, []);
  assert.equal(d.notes, notes);
  assert.equal(freeDraft(notes, [], date).author, '');
  assert.equal(freeDraft(notes, [], date, 'valiha-16-sol').tuning, 'valiha-16-sol'); // Free play on a valiha in Sol.
});
