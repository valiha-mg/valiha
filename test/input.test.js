import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zoneAt, entered, fingerKeys, stringsForFinger } from '../app/src/input.js';
import { buildTuning, stringForMidi } from '../app/src/tuning.js';
import { guideFingers } from '../app/src/hands.js';

const ring = (angles) => ({ strings: angles.map((angle, index) => ({ index, angle })) });
const at = (r, a) => [300 + r * Math.sin((a * Math.PI) / 180), 300 - r * Math.cos((a * Math.PI) / 180)];
const zone = (tuning, r, a, pairs = true) => zoneAt(tuning, ...at(r, a), pairs);
const evenly = ring(Array.from({ length: 16 }, (_, k) => k * 22.5));

test('zoneAt: string zones, pair zones and gaps', () => {
  assert.deepEqual(zone(evenly, 216, 0), [0]);
  assert.deepEqual(zone(evenly, 100, 0), []);
  assert.deepEqual(zone(evenly, 310, 0), []);
  assert.deepEqual(zone(evenly, 250, 11.25), [0, 1]);
  assert.deepEqual(zone(evenly, 250, 11.25, false), []);
  assert.deepEqual(zone(evenly, 200, 11.25), []);
  assert.deepEqual(zone(evenly, 250, 5), [0]);
  assert.deepEqual(zone(evenly, 250, 348.75), [0, 15]);
});

test('zoneAt: angles from -180 to 180 wrap around', () => {
  const spread = ring(Array.from({ length: 16 }, (_, k) => -180 + k * 22.5)); // String 8 at 0, string 0 at -180.
  assert.deepEqual(zone(spread, 216, 0), [8]);
  assert.deepEqual(zone(spread, 250, 180 - 11.25), [0, 15]);
  assert.deepEqual(zone(spread, 250, -180 + 11.25), [0, 1]);
  assert.deepEqual(zone(spread, 250, 178), [0]);
});

test('entered: what a sliding pointer plays', () => {
  assert.deepEqual(entered([], [0, 1]), [0, 1]);
  assert.deepEqual(entered([0], [0, 1]), []);
  assert.deepEqual(entered([0, 1], [1]), [1]);
  assert.deepEqual(entered([1], [1]), []);
  assert.deepEqual(entered([1], []), []);
});

const v16 = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const m = (midi) => stringForMidi(v16, midi);
const NONE = { left: [], right: [] };

test('fingerKeys: one key per finger of each hand', () => {
  const keys = fingerKeys();
  assert.equal(keys.size, 10);
  assert.deepEqual(keys.get('KeyC'), { hand: 'left', finger: 1 });
  assert.deepEqual(keys.get('KeyA'), { hand: 'left', finger: 5 });
  assert.deepEqual(keys.get('KeyM'), { hand: 'right', finger: 1 });
  assert.deepEqual(keys.get('Semicolon'), { hand: 'right', finger: 5 });
});

test('stringsForFinger: the next strings of the finger, else one of its strings', () => {
  const play = (h, f, targets, method = 'courante', last) =>
    stringsForFinger(h, f, targets, guideFingers(targets, v16, method).map, v16, method, last);
  // No guide: the strings of the finger alone. Left thumb: the top one (sol 3), then the nearest to the last one.
  assert.deepEqual(play('left', 1, NONE), [m(55)]);
  assert.deepEqual(play('left', 1, NONE, 'courante', m(69)), [m(69)]);
  assert.deepEqual(play('left', 2, NONE), [m(72)]);
  assert.deepEqual(play('left', 5, NONE), [m(83)]);
  assert.deepEqual(play('right', 5, NONE, 'courante', m(84)), [m(84)]);
  assert.deepEqual(play('left', 1, NONE, 'courante', 40), [m(55)]); // A last string that this valiha has not.
  // The guide: ré 4 + fa 4 are P + I. The thumb plays ré 4, the index fa 4, the majeur its own string.
  const t1 = { left: [m(62), m(65)], right: [] };
  assert.deepEqual(play('left', 1, t1), [m(62)]);
  assert.deepEqual(play('left', 2, t1), [m(65)]);
  assert.deepEqual(play('left', 3, t1), [m(76)]);
  // A finger with two strings in the guide plays both: trois, 4 strings give P, I, M, M.
  assert.deepEqual(play('left', 3, { left: [m(62), m(65), m(69), m(72)], right: [] }, 'trois'), [m(69), m(72)]);
  // trois: the majeur has no own string; it plays only a string of the guide.
  assert.deepEqual(play('left', 3, NONE, 'trois'), []);
  assert.deepEqual(play('left', 3, { left: [m(79), m(83)], right: [] }, 'trois'), [m(83)]);
  assert.deepEqual(play('left', 2, NONE, 'trois'), [m(79)]);
});
