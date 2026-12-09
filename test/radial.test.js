import test from 'node:test';
import assert from 'node:assert/strict';
import { depth } from '../app/src/radial.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const ps = Array.from({ length: 11 }, (_, i) => i / 10);
const DOT = depth(0, false).r; // Radius of the string points.

test('depth: one tunnel for both modes, the same size and alpha on the string point', () => {
  for (const out of [false, true]) {
    near(depth(0, out).k, 1.4);
    near(depth(0, out).a, 1);
  }
  near(depth(0, true).r, DOT);
});

test('depth: the scale is proportional to the radius, small at the centre and large outside', () => {
  for (const out of [false, true]) for (const p of [-0.2, 0, 0.3, 1]) near(depth(p, out).k, (1.4 * depth(p, out).r) / DOT);
  assert.ok(depth(1, false).k < 0.7 && depth(1, false).r < DOT); // From the centre.
  assert.ok(depth(1, true).k > 2 && depth(1, true).r > DOT); // From the outside.
});

test('depth: half transparent at both ends of the lanes', () => {
  near(depth(1, false).a, 0.5);
  near(depth(1, true).a, 0.5);
});

test('depth: the note goes away from the string point in both modes, faster when it is near', () => {
  for (const out of [false, true]) {
    for (let i = 1; i < ps.length; i++) {
      assert.ok(Math.abs(depth(ps[i], out).r - DOT) > Math.abs(depth(ps[i - 1], out).r - DOT), `out=${out} p=${ps[i]}`);
    }
  }
  const step = (out, a, b) => Math.abs(depth(b, out).r - depth(a, out).r);
  assert.ok(step(false, 0, 0.05) > step(false, 0.95, 1)); // From the centre: fast near the string point.
  assert.ok(step(true, 0, 0.05) < step(true, 0.95, 1)); // From the outside: slower near the string point.
});

test('depth: a missed note goes on through the string point', () => {
  assert.ok(depth(-0.1, false).r > DOT); // From the centre: out of the ring.
  assert.ok(depth(-0.1, true).r < DOT); // From the outside: to the centre.
});
