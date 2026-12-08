import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch, freqToPitch, nearestOctave, createStable } from '../app/src/pitch.js';
import { playbackRate } from '../app/src/audio.js';

const hz = (p) => 440 * 2 ** ((p - 69) / 12);
const cents = (f, g) => 1200 * Math.log2(f / g);
const SIZE = 2048;

const sine = (f, sr, amp = 0.5) => Float32Array.from({ length: SIZE }, (_, k) => amp * Math.sin((2 * Math.PI * f * k) / sr));

// Seeded random numbers, so that each run tests the same signal.
function random(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

// The Karplus-Strong string of audio.js, played at playbackRate (linear interpolation),
// so that the test checks the sound that the app really makes.
function string(pitch, sr) {
  const rnd = random(7), N = Math.round(sr / hz(Math.round(pitch))), len = Math.floor(sr * 0.5);
  const d = new Float32Array(len);
  let prev = 0;
  for (let k = 0; k < N; k++) { prev = 0.6 * prev + 0.4 * (rnd() * 2 - 1); d[k] = prev; }
  d[N] = d[0];
  for (let k = N + 1; k < len; k++) d[k] = 0.4975 * (d[k - N] + d[k - N - 1]);
  const rate = playbackRate(pitch, sr), from = Math.floor(0.1 * sr); // 100 ms after the pluck.
  return Float32Array.from({ length: SIZE }, (_, k) => {
    const x = (from + k) * rate, i = Math.floor(x);
    return d[i] + (d[i + 1] - d[i]) * (x - i);
  });
}

test('freqToPitch', () => {
  assert.equal(freqToPitch(440), 69);
  assert.ok(Math.abs(freqToPitch(261.6256) - 60) < 1e-4);
});

test('playbackRate gives the exact frequency, within 1 cent', () => {
  for (const sr of [44100, 48000]) {
    for (let m = 55; m <= 84; m++) {
      for (const c of [-50, -25, 0, 12, 50]) {
        const pitch = m + c / 100, N = Math.round(sr / hz(Math.round(pitch)));
        const real = (sr / (N + 0.5)) * playbackRate(pitch, sr);
        assert.ok(Math.abs(cents(real, hz(pitch))) < 1, `${pitch} at ${sr}`);
      }
    }
  }
});

test('detectPitch: sines within 5 cents', () => {
  for (const sr of [44100, 48000]) {
    for (const f of [196, 440, 1046.5]) {
      const r = detectPitch(sine(f, sr), sr);
      assert.ok(r, `${f} at ${sr}`);
      assert.ok(Math.abs(cents(r.freq, f)) < 5, `${f} at ${sr}: ${r.freq}`);
      assert.ok(r.clarity > 0.9);
    }
  }
});

test('detectPitch: the Karplus-Strong string of the app, within 10 cents, no octave error', () => {
  for (const sr of [44100, 48000]) {
    for (const pitch of [55, 84, 64.3, 79.5]) {
      const r = detectPitch(string(pitch, sr), sr);
      assert.ok(r, `${pitch} at ${sr}`);
      assert.ok(Math.abs(freqToPitch(r.freq) - pitch) < 0.1, `${pitch} at ${sr}: ${freqToPitch(r.freq)}`);
    }
  }
});

test('detectPitch: silence and noise', () => {
  assert.equal(detectPitch(new Float32Array(SIZE), 48000), null);
  assert.equal(detectPitch(sine(440, 48000, 0.002), 48000), null); // Under the level threshold.
  const quiet = detectPitch(sine(1046.5, 48000, 0.006), 48000); // A fading high string is still heard.
  assert.ok(quiet && Math.abs(1200 * Math.log2(quiet.freq / 1046.5)) < 5);
  const rnd = random(3), noise = Float32Array.from({ length: SIZE }, () => rnd() * 2 - 1);
  const r = detectPitch(noise, 48000);
  assert.ok(r === null || r.clarity < 0.5);
});

test('nearestOctave', () => {
  assert.equal(nearestOctave(74, 62), 62);
  assert.equal(nearestOctave(50, 62), 62);
  assert.equal(nearestOctave(63, 62), 63);
  assert.equal(nearestOctave(85, 60), 73); // Still far: the caller rejects it.
});

test('createStable: 250 ms within 10 cents', () => {
  const s = createStable();
  assert.equal(s.push(62.02, 0), null);
  assert.equal(s.push(62.05, 100), null);
  assert.equal(s.push(62.3, 150), null); // Too far: starts again from here.
  assert.equal(s.push(62.32, 300), null);
  assert.ok(Math.abs(s.push(62.34, 400) - 62.32) < 1e-9);
  assert.equal(s.push(62.3, 450), null); // A new measure after a result.
  assert.equal(s.push(null, 500), null);
  assert.equal(s.push(62.3, 600), null);
});
