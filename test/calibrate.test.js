import test from 'node:test';
import assert from 'node:assert/strict';
import { medianOffset, audioTime } from '../app/src/calibrate.js';

const clicks = [0, 1, 2, 3, 4, 5, 6, 7];
const late = (ms, n) => clicks.slice(0, n).map((c) => c + ms / 1000);

test('6 presses 50 ms late give 50', () => {
  assert.equal(medianOffset(clicks, late(50, 6)), 50);
});

test('early presses give a negative offset, rounded to 10', () => {
  assert.equal(medianOffset(clicks, late(-34, 8)), -30);
});

test('5 presses give null', () => {
  assert.equal(medianOffset(clicks, late(50, 5)), null);
});

test('one outlier at +250 ms does not move the median', () => {
  assert.equal(medianOffset(clicks, [...late(50, 6), 6.25]), 50);
});

test('presses more than 300 ms from every click are not counted', () => {
  assert.equal(medianOffset(clicks, [...late(50, 5), 10, 6.5]), null);
});

test('even count: mean of the two middle offsets', () => {
  assert.equal(medianOffset(clicks, [...late(40, 3), ...late(60, 6).slice(3)]), 50);
});

test('audioTime: an event 250 ms ago is 0.25 s before the audio clock now', () => {
  assert.equal(audioTime(10, 5000, 4750), 9.75);
});

test('audioTime: an event in the future counts as now', () => {
  assert.equal(audioTime(10, 5000, 5100), 10);
});
