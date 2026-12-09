import test from 'node:test';
import assert from 'node:assert/strict';
import { vibration } from '../app/src/studio-roll.js';

test('vibration: full at the pluck, still before it and from 600 ms', () => {
  assert.equal(vibration(0), 1);
  for (const age of [-1, 600, 601, 5000, NaN]) assert.equal(vibration(age), 0);
});

test('vibration: the string swings to both sides, inside a damped envelope', () => {
  let low = 0;
  for (let age = 0; age < 600; age += 5) {
    const v = vibration(age);
    assert.ok(Math.abs(v) <= (1 - age / 600) ** 2 + 1e-12, `${v} at ${age} ms`);
    low = Math.min(low, v);
  }
  assert.ok(low < -0.3); // It swings to the other side, not only back to rest.
  assert.ok(Math.abs(vibration(550)) < 0.01); // Almost still at the end.
});
