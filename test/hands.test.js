import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, stringForMidi } from '../app/src/tuning.js';
import { guideFingers, playedFinger } from '../app/src/hands.js';

const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const at = (midi) => stringForMidi(tuning, midi);

test('guideFingers: the fingers to play of each hand, both methods', () => {
  // Left ré 4 + fa 4 (P + I), right si 4 (I).
  const targets = { left: [at(62), at(65)], right: [at(71)] };
  const c = guideFingers(targets, tuning, 'courante');
  assert.deepEqual(c.left, [1, 2]);
  assert.deepEqual(c.right, [2]);
  assert.equal(c.map.get(at(65)), 2);
  // trois: the last 2 strings of each hand take the index, the others the thumb.
  const t = guideFingers({ left: [at(79), at(83)], right: [at(60)] }, tuning, 'trois');
  assert.deepEqual(t.left, [2, 3]);
  assert.deepEqual(t.right, [1]);
});

test('guideFingers: a hand with no next string has no finger to play', () => {
  const g = guideFingers({ left: [], right: [at(74)] }, tuning);
  assert.deepEqual(g.left, []);
  assert.deepEqual(g.right, [3]);
  assert.deepEqual(guideFingers({ left: [], right: [] }, tuning), { map: new Map(), left: [], right: [] });
});

test('playedFinger: the finger of the guide for a next string, else the finger of the string alone', () => {
  const { map } = guideFingers({ left: [at(62), at(65)], right: [] }, tuning, 'courante');
  assert.equal(playedFinger(at(65), map, tuning, 'courante'), 2); // In the group: I, as the marker.
  assert.equal(playedFinger(at(62), map, tuning, 'courante'), 1);
  // Out of the group: fa 4 alone is the thumb, si 4 alone the index.
  assert.equal(playedFinger(at(65), new Map(), tuning, 'courante'), 1);
  assert.equal(playedFinger(at(71), map, tuning, 'courante'), 2);
  // trois: do 7, last string of the right hand, is the index; do 4 is the thumb.
  assert.equal(playedFinger(at(84), map, tuning, 'trois'), 2);
  assert.equal(playedFinger(at(60), map, tuning, 'trois'), 1);
});
