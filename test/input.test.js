import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneAt, entered } from '../app/src/input.js';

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
