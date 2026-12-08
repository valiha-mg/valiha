import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, buildInstrument, defaultStrings, stringForMidi } from '../app/src/tuning.js';
import { fingersFor, FINGERINGS, FINGER_NAMES, FINGER_LETTERS } from '../app/src/fingers.js';

const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const at = (midi) => stringForMidi(tuning, midi);
// Fingers of the strings with these MIDI notes, in the order of the list.
const fingers = (midis, method, t = tuning) => {
  const idx = midis.map((m) => stringForMidi(t, m));
  const map = fingersFor(idx, t, method);
  return idx.map((i) => map.get(i));
};

test('labels and methods', () => {
  assert.deepEqual(FINGERINGS, ['courante', 'trois']);
  assert.deepEqual(FINGER_NAMES, ['pouce', 'index', 'majeur', 'annulaire', 'auriculaire']);
  assert.deepEqual(FINGER_LETTERS, ['P', 'I', 'M', 'A', 'Au']);
});

test('courante: one string, all 16 strings of valiha-16', () => {
  const expected = {
    55: 1, 62: 1, 65: 1, 69: 1, 72: 2, 76: 3, 79: 4, 83: 5, // left
    60: 1, 64: 1, 67: 1, 71: 2, 74: 3, 77: 4, 81: 5, 84: 5, // right
  };
  for (const [m, f] of Object.entries(expected)) assert.deepEqual(fingers([+m], 'courante'), [f], `midi ${m}`);
});

test('trois: one string, all 16 strings of valiha-16', () => {
  for (const s of tuning.strings) {
    const f = [79, 83, 81, 84].includes(s.midi) ? 2 : 1;
    assert.deepEqual(fingers([s.midi], 'trois'), [f], `midi ${s.midi}`);
  }
});

test('courante: groups of one hand', () => {
  assert.deepEqual(fingers([62, 65], 'courante'), [1, 2]); // ré 4 + fa 4: P + I
  assert.deepEqual(fingers([69, 72], 'courante'), [1, 2]); // la 4 + do 5: P + I
  assert.deepEqual(fingers([81, 84], 'courante'), [4, 5]); // la 5 + do 6: A + Au
  assert.deepEqual(fingers([62, 65, 69], 'courante'), [1, 2, 3]); // P + I + M
  assert.deepEqual(fingers([65, 62], 'courante'), [2, 1]); // Pitch order, not list order.
});

test('trois: groups of one hand', () => {
  assert.deepEqual(fingers([62, 65], 'trois'), [1, 2]); // Neighbour strings: P + I
  assert.deepEqual(fingers([62, 65, 69], 'trois'), [1, 2, 3]); // P + I + M
  assert.deepEqual(fingers([79, 83], 'trois'), [2, 3]); // Last 2 strings of the left hand: I + M
  assert.deepEqual(fingers([81, 84], 'trois'), [2, 3]); // Last 2 strings of the right hand: I + M
});

test('strum group of 4 strings of one hand', () => {
  assert.deepEqual(fingers([72, 76, 79, 83], 'courante'), [2, 3, 4, 5]);
  assert.deepEqual(fingers([62, 65, 69, 72], 'courante'), [1, 2, 3, 4]);
  // trois: 3 fingers, the 4th string keeps the last finger.
  assert.deepEqual(fingers([62, 65, 69, 72], 'trois'), [1, 2, 3, 3]);
  assert.deepEqual(fingers([72, 76, 79, 83], 'trois'), [1, 2, 3, 3]);
});

test('group with strings of both hands: each hand on its own', () => {
  assert.deepEqual(fingers([62, 65, 81, 84], 'courante'), [1, 2, 4, 5]);
  assert.deepEqual(fingers([69, 71], 'courante'), [1, 2]); // la 4 left P, si 4 right I
  assert.deepEqual(fingers([83, 84], 'trois'), [2, 2]);
  assert.equal(fingersFor([at(62), at(64)], tuning).size, 2);
});

test('more strings than fingers keep the last finger', () => {
  const left = tuning.strings.filter((s) => s.hand === 'left').map((s) => s.midi);
  assert.deepEqual(fingers(left, 'courante'), [1, 2, 3, 4, 5, 5, 5, 5]);
});

test('valiha of 24 strings: after the 4th bottom string of a hand, auriculaire', () => {
  const t = buildInstrument({ id: 'x', name: 'x', strings: defaultStrings(24) });
  for (const h of ['left', 'right']) {
    const bottom = t.strings.filter((s) => s.hand === h && s.midi >= 71).sort((a, b) => a.midi - b.midi);
    assert.ok(bottom.length > 4);
    bottom.forEach((s, k) => assert.equal(fingersFor([s.index], t).get(s.index), Math.min(5, k + 2), `${h} midi ${s.midi}`));
    for (const s of t.strings.filter((s) => s.hand === h && s.midi < 71)) assert.equal(fingersFor([s.index], t).get(s.index), 1);
  }
});
