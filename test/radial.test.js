import test from 'node:test';
import assert from 'node:assert/strict';
import { depth } from '../app/src/radial.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const ps = Array.from({ length: 11 }, (_, i) => i / 10);

test('depth in: from far and small at the centre to near and large on the string point', () => {
  assert.equal(depth(0, false).f, 0);
  near(depth(1, false).f, 1);
  near(depth(0, false).k, 1.8);
  near(depth(1, false).k, 0.6);
});

test('depth out: from near and large at the edge to far and small on the string point', () => {
  near(depth(0, true).f, 0);
  near(depth(1, true).f, 1);
  near(depth(0, true).k, 0.6);
  near(depth(1, true).k, 1.8);
});

test('depth: the position grows strictly along the lane in both modes', () => {
  for (const out of [false, true]) {
    for (let i = 1; i < ps.length; i++) assert.ok(depth(ps[i], out).f > depth(ps[i - 1], out).f, `out=${out} p=${ps[i]}`);
  }
});

test('depth: a note is fast near the string point in mode in, slow in mode out', () => {
  const step = (out, a, b) => depth(b, out).f - depth(a, out).f;
  assert.ok(step(false, 0, 0.05) > step(false, 0.95, 1));
  assert.ok(step(true, 0, 0.05) < step(true, 0.95, 1));
});
