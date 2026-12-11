import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, stringForMidi } from '../app/src/tuning.js';
import { guideFingers, strike, playedFingers } from '../app/src/hands.js';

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

test('playedFingers: the finger of the guide for a next string, else the finger in the group', () => {
  const { map } = guideFingers({ left: [at(62), at(65)], right: [] }, tuning, 'courante');
  const one = (i, m, method) => playedFingers([i], m, tuning, method).get(i);
  assert.equal(one(at(65), map, 'courante'), 2); // In the guide: I, as the marker.
  assert.equal(one(at(62), map, 'courante'), 1);
  // Out of the guide: fa 4 alone is the thumb, si 4 alone the index.
  assert.equal(one(at(65), new Map(), 'courante'), 1);
  assert.equal(one(at(71), map, 'courante'), 2);
  // trois: do 7, last string of the right hand, is the index; do 4 is the thumb.
  assert.equal(one(at(84), map, 'trois'), 2);
  assert.equal(one(at(60), map, 'trois'), 1);
  // Struck together out of the guide: ré 4 + fa 4 are P, I; la 4 + do 5 + mi 5 are P, I, M.
  assert.deepEqual([...playedFingers([4, 2], new Map(), tuning).entries()], [[4, 2], [2, 1]]);
  assert.deepEqual([...playedFingers([6, 8, 10], new Map(), tuning).values()], [1, 2, 3]);
});

test('strike: the strings of one hand struck at most CHORD after the first one are a group', () => {
  // fa 4, then ré 4 20 ms later: one group, ré 4 becomes the thumb and fa 4 the index.
  let g = strike({}, 4, 'left', 10);
  g = strike(g, 2, 'left', 10.02);
  assert.deepEqual(g.left, { t: 10, list: [4, 2] });
  assert.deepEqual([...playedFingers(g.left.list, new Map(), tuning).entries()], [[4, 2], [2, 1]]);
  // la 4, do 5, mi 5 within 25 ms of the first one.
  g = strike(strike(strike({}, 6, 'left', 1), 8, 'left', 1.01), 10, 'left', 1.025);
  assert.deepEqual(g.left.list, [6, 8, 10]);
  // 50 ms after the first string: a new group.
  g = strike(strike({}, 2, 'left', 1), 4, 'left', 1.05);
  assert.deepEqual(g.left, { t: 1.05, list: [4] });
  // Two hands do not group: si 4 (right) at the same time as ré 4 (left).
  g = strike(strike({}, 2, 'left', 1), 7, 'right', 1);
  assert.deepEqual(g, { left: { t: 1, list: [2] }, right: { t: 1, list: [7] } });
});
