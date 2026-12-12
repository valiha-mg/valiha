import test from 'node:test';
import assert from 'node:assert/strict';
import { depth, zapAt, sparks, liveNotes, isMilestone, ZAP, ZAP_PEAK, ZAP_TOP, ZAP_REST, SPARK } from '../app/src/radial.js';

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

test('zapAt: the syllable grows to its top in 80 ms, then goes back to its size', () => {
  near(zapAt(0).scale, 1);
  near(zapAt(ZAP_PEAK).scale, ZAP_TOP);
  near(ZAP_TOP, 1.35);
  near(ZAP_REST, 1);
  for (const age of [ZAP, ZAP + 1, Infinity]) assert.deepEqual(zapAt(age), { scale: ZAP_REST, glow: 0, jolt: [0, 0], spark: -1 });
  let before = Infinity;
  for (let age = ZAP_PEAK; age < ZAP; age += 0.01) { // It goes down with no step back.
    const { scale } = zapAt(age);
    assert.ok(scale <= before + 1e-12 && scale >= ZAP_REST - 1e-12, `${age}`);
    before = scale;
  }
  near(zapAt(ZAP - 1e-9).scale, ZAP_REST);
});

test('zapAt: the glow is full at the top and gone at the end, the bolts and the shake last SPARK s', () => {
  near(zapAt(0).glow, 0);
  near(zapAt(ZAP_PEAK).glow, 1);
  assert.ok(zapAt(ZAP - 0.001).glow < 0.001);
  near(SPARK, 0.25);
  near(zapAt(0).spark, 0);
  near(zapAt(SPARK / 2).spark, 0.5);
  assert.equal(zapAt(SPARK).spark, -1);
  assert.deepEqual(zapAt(SPARK).jolt, [0, 0]);
});

test('zapAt: the shake is 1 px at most, new 16 times per second, the same for the same age and seed', () => {
  const seen = new Set();
  for (let seed = 0; seed < 20; seed++) {
    for (let age = 0; age < SPARK; age += 0.005) {
      const { jolt } = zapAt(age, seed);
      for (const v of jolt) assert.ok([-1, 0, 1].includes(v));
      assert.deepEqual(zapAt(age, seed).jolt, jolt); // Pure: the video gives the same image at each render.
      assert.deepEqual(zapAt(Math.floor(age * 16) / 16, seed).jolt, jolt); // One value per 1/16 s.
      seen.add(jolt.join());
    }
  }
  assert.ok(seen.size > 3); // It moves.
});

test('sparks: 3 to 5 bolts, each with a coloured line and a white core, nothing out of the spark time', () => {
  const ctx = () => {
    const c = { strokes: [], save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {} };
    c.stroke = () => c.strokes.push(c.strokeStyle);
    return c;
  };
  const counts = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const c = ctx();
    sparks(c, 50, 20, 30, 23, '#336699', 0.3, seed, false);
    assert.equal(c.strokes.length % 2, 0);
    counts.add(c.strokes.length / 2);
    assert.equal(c.strokes[0], '#336699');
    assert.match(c.strokes[1], /^rgba\(/);
  }
  assert.deepEqual([...counts].sort(), [3, 4, 5]);
  for (const q of [-1, 1]) {
    const c = ctx();
    sparks(c, 50, 20, 30, 23, '#336699', q, 1, false);
    assert.equal(c.strokes.length, 0);
  }
});

test('isMilestone: 10, 25, 50, 100, then each 100, only when the series crosses it', () => {
  for (const [b, a, m] of [[9, 10, 10], [24, 25, 25], [49, 50, 50], [99, 100, 100], [199, 200, 200], [1099, 1100, 1100],
    [0, 1, 0], [10, 11, 0], [100, 101, 0], [150, 151, 0], [30, 0, 0], [5, 30, 25], [95, 105, 100]]) {
    assert.equal(isMilestone(b, a), m, `${b} -> ${a}`);
  }
});

test('liveNotes: per hand the first note to play and its chord, not the graded, ghost or gone notes', () => {
  const S = [{ hand: 'left' }, { hand: 'right' }, { hand: 'left' }];
  const notes = [
    { id: 1, time: 0.5, string: 0 }, // Gone: more than GONE (0.35) song seconds late.
    { id: 2, time: 0.9, string: 0 }, // Graded.
    { id: 3, time: 1, string: 2, ghost: true },
    { id: 4, time: 1.1, string: 0 }, // First of the left hand.
    { id: 5, time: 1.12, string: 2 }, // Its chord.
    { id: 6, time: 1.3, string: 2 }, // Queued.
    { id: 7, time: 1.4, string: 1 }, // First of the right hand.
    { id: 8, time: 1.6, string: 1 }, // Queued.
  ];
  const live = liveNotes(notes, 1, (id) => (id === 2 ? 'good' : null), S);
  assert.deepEqual([...live].sort(), [4, 5, 7]);
  assert.deepEqual([...liveNotes(notes, 1, () => 'perfect', S)], []);
});
