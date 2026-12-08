import test from 'node:test';
import assert from 'node:assert/strict';
import { noteColor, bell, reach, lift, tapLevel, goertzel } from '../app/src/membrane.js';
import { SOLFEGE } from '../app/src/tuning.js';

test('noteColor: each name of SOLFEGE takes the token of its letter name', () => {
  const want = ['do', 'do', 're', 're', 'mi', 'fa', 'fa', 'sol', 'sol', 'la', 'la', 'si'];
  assert.deepEqual(SOLFEGE.map(noteColor), want.map((t) => `var(--note-${t})`));
});

test('bell: pointed peak at the string, symmetric, 0 at two string spacings', () => {
  for (const n of [8, 16, 24]) {
    const step = 360 / n;
    assert.equal(bell(0, n), 1);
    assert.equal(bell(360, n), 1);
    for (const d of [step / 2, step, 1.5 * step]) assert.ok(Math.abs(bell(d, n) - bell(-d, n)) < 1e-12);
    assert.ok(bell(step, n) > 0.08 && bell(step, n) < 0.2); // Neighbour bumps merge.
    assert.ok(bell(step / 4, n) < 0.7); // A pointed tip: it falls fast near the string.
    assert.ok(bell(2 * step, n) < 0.05);
    assert.ok(bell(reach(n), n) < 1e-9);
    assert.equal(bell(180, n), 0);
  }
});

test('tapLevel: fast attack, then under 5 % after 1.5 s', () => {
  assert.equal(tapLevel(0), 0);
  assert.ok(tapLevel(0.04) > 0.95);
  assert.ok(tapLevel(1.5) < 0.05);
});

test('goertzel: the amplitude of a sine at f, little for a sine one semitone away', () => {
  const sr = 48000, f = 440;
  const sine = (hz, a) => Float32Array.from({ length: 4096 }, (_, k) => a * Math.sin((2 * Math.PI * hz * k) / sr + 0.3));
  assert.ok(Math.abs(goertzel(sine(f, 0.2), f, sr) - 0.2) < 0.01);
  assert.ok(goertzel(sine(f * 2 ** (1 / 12), 0.2), f, sr) < 0.2 / 3);
});

test('lift: a soft string still rises, a log scale up to 1', () => {
  assert.equal(lift(0), 0);
  assert.ok(lift(0.003) >= 0.35 && lift(0.003) < 0.4);
  assert.ok(lift(0.03) > 0.45 && lift(0.03) < 0.6);
  assert.ok(lift(0.1) > 0.6 && lift(0.1) < 0.7);
  assert.equal(lift(1), 1);
});
