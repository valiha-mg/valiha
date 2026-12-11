import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, retune, changedStrings, stringForMidi } from '../app/src/tuning.js';

const base = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const midis = base.strings.map((s) => s.midi);

test('no pitches give the reference tuning', () => {
  for (const p of [null, undefined]) {
    const t = retune(base, p);
    assert.deepEqual(t.strings.map((s) => s.pitch), midis);
    assert.deepEqual(t.strings[0], { ...base.strings[0], pitch: 55, cents: 0 });
    assert.equal(changedStrings(t), 0);
  }
  assert.equal(changedStrings(base), 0);
});

test('retune: pitch, name and cents; midi, hand and angle stay', () => {
  const p = [...midis];
  p[2] = 64.12; // ré 4 tuned as mi 4 + 12 cents
  p[3] = 63.75; // mi 4 tuned as mi 4 - 25 cents
  p[15] = 83.5; // do 6 - 50 cents rounds up to do 6
  const t = retune(base, p);
  assert.deepEqual(t.strings[2], { index: 2, midi: 62, name: 'mi', octave: 4, hand: 'left', angle: -22.5, pitch: 64.12, cents: 12 });
  assert.equal(t.strings[3].name, 'mi');
  assert.equal(t.strings[3].cents, -25);
  assert.deepEqual([t.strings[15].name, t.strings[15].octave, t.strings[15].cents], ['do', 6, -50]);
  assert.equal(changedStrings(t), 3);
  assert.equal(t.id, 'valiha-16');
  assert.equal(stringForMidi(t, 62), 2); // Lessons still map to the same strings.
  assert.equal(base.strings[2].pitch, undefined); // The base is not changed.
});

test('retune: invalid values give midi', () => {
  const p = [...midis];
  p[0] = 'x'; p[1] = NaN; p[2] = Infinity; p[3] = 64 + 12.5; p[4] = 65 - 12; p[5] = null;
  const t = retune(base, p);
  assert.deepEqual(t.strings.slice(0, 6).map((s) => s.pitch), [55, 60, 62, 64, 53, 67]);
  assert.deepEqual(retune(base, [60, 61]).strings.map((s) => s.pitch), midis); // Bad length.
  assert.deepEqual(retune(base, { 0: 56 }).strings.map((s) => s.pitch), midis); // Not an array.
});

test('expectedPitch: the first string set has a tolerance of 6 semitones around the reference', async () => {
  const { expectedPitch } = await import('../app/src/retune.js');
  const ref = [55, 60, 62, 64, 65];
  assert.deepEqual(expectedPitch(2, ref, new Map()), { pitch: 62, tol: 6 });
  // Only the same string set before: it can be set again, as the first one.
  assert.deepEqual(expectedPitch(2, ref, new Map([[2, 63]])), { pitch: 62, tol: 6 });
});

test('expectedPitch: then the median offset of the strings set, with a tolerance of 0.8 semitone', async () => {
  const { expectedPitch } = await import('../app/src/retune.js');
  const ref = [55, 60, 62, 64, 65, 67];
  // One string 0.3 above its reference.
  assert.deepEqual(expectedPitch(4, ref, new Map([[0, 55.3]])), { pitch: 65.3, tol: 0.8 });
  // Offsets 0.2, 0.4 and 2 (a wrong string): the median 0.4 keeps the wrong one out.
  const e = expectedPitch(4, ref, new Map([[0, 55.2], [1, 60.4], [2, 64]]));
  assert.ok(Math.abs(e.pitch - 65.4) < 1e-9);
  assert.equal(e.tol, 0.8);
  // Two offsets: the mean of the two middle ones.
  assert.ok(Math.abs(expectedPitch(5, ref, new Map([[0, 55.2], [1, 60.6]])).pitch - 67.4) < 1e-9);
});

test('expectedPitch: a neighbour string is out of the tolerance', async () => {
  const { expectedPitch } = await import('../app/src/retune.js');
  const ref = [55, 60, 62, 64, 65]; // String 5 (index 4) is fa 4, its neighbour string 4 (index 3) is mi 4.
  const { pitch, tol } = expectedPitch(4, ref, new Map([[0, 54.8], [1, 59.8], [2, 61.8]])); // All 20 cents low.
  const inside = (p) => Math.abs(p - pitch) <= tol;
  assert.ok(inside(64.8)); // fa 4 - 20 cents: the right string.
  assert.ok(!inside(63.8)); // mi 4 - 20 cents: the neighbour string, one semitone lower.
  assert.ok(!inside(66.8)); // sol 4 - 20 cents: two semitones higher.
  // With no string set, the neighbour is still taken: the first string has a wide tolerance.
  const first = expectedPitch(4, ref, new Map());
  assert.ok(Math.abs(63.8 - first.pitch) <= first.tol);
});

test('transposeOf and shiftWhy: the transposition of a valiha and its limits', async () => {
  const { transposeOf, defaultStrings } = await import('../app/src/tuning.js');
  const { shiftWhy } = await import('../app/src/retune.js');
  const inst = (strings, id = 'mine') => ({ id, name: 'x', strings });
  const up = (n, d) => defaultStrings(n).map((s) => ({ ...s, pitch: s.pitch + d }));
  assert.equal(transposeOf(inst(defaultStrings(16), 'valiha-16')), 0);
  assert.equal(transposeOf(inst(up(16, 2), 'valiha-16')), 2);
  assert.equal(transposeOf(inst(up(16, -3), 'valiha-16')), -3);
  assert.equal(transposeOf(inst(up(16, 0.3), 'valiha-16')), 0); // A few cents off is no transposition.
  assert.equal(transposeOf(inst(defaultStrings(16, 'sol'), 'valiha-16-sol')), 0); // Measured in the key of the valiha.
  assert.equal(transposeOf(inst(up(16, 24), 'valiha-16')), 24);
  assert.equal(shiftWhy(inst(defaultStrings(16), 'valiha-16'), 24), ''); // do 4 to do 6: the top string goes to do 8.
  assert.match(shiftWhy(inst(defaultStrings(16), 'valiha-16'), 25), /aiguë/); // do 8 (108) is the highest note.
  assert.equal(shiftWhy(inst(defaultStrings(16), 'valiha-16'), -31), ''); // sol 3 to do 1.
  assert.match(shiftWhy(inst(defaultStrings(16), 'valiha-16'), -32), /grave/); // do 1 (24) is the lowest note.
});
