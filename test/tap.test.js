import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { tapBpm, createTapDetector } from '../app/src/tap.js';

test('tapBpm: 4 taps at 500 ms give 120 bpm', () => {
  assert.equal(tapBpm([0, 500, 1000, 1500]), 120);
});

test('tapBpm: one extra tap 30 ms after another changes the tempo by 1 bpm at most', () => {
  const v = tapBpm([0, 500, 530, 1000, 1500, 2000]);
  assert.ok(Math.abs(v - 120) <= 1, `${v}`);
});

test('tapBpm: under 2 taps, or no interval kept, gives null', () => {
  assert.equal(tapBpm([]), null);
  assert.equal(tapBpm([1000]), null);
  assert.equal(tapBpm([0, 100]), null);
  assert.equal(tapBpm([0, 3000]), null);
});

test('tapBpm: only the last 8 taps count', () => {
  const slow = [0, 1000, 2000, 3000, 4000, 5000]; // 60 bpm, then 8 taps at 120 bpm.
  const fast = Array.from({ length: 8 }, (_, k) => 5500 + 500 * k);
  assert.equal(tapBpm([...slow, ...fast]), 120);
});

// Seeded noise, so that a failure comes back the same.
function noise(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 31 - 1; };
}

// Push the signal in blocks of `size` samples. Returns all the attacks.
function detect(sr, x, size = 128) {
  const d = createTapDetector({ sampleRate: sr }), found = [];
  for (let k = 0; k < x.length; k += size) found.push(...d.push(x.subarray(k, k + size), k));
  return found;
}

const SR = 48000;
function claps(times, seconds = 3.5) {
  const x = new Float32Array(seconds * SR), rnd = noise(7);
  for (let j = 0; j < x.length; j++) x[j] = 0.003 * rnd();
  for (const t of times) {
    const at = Math.round(t * SR);
    // A clap: 20 ms of noise at 0.3, falling with a time constant of 5 ms.
    for (let j = 0; j < 0.02 * SR; j++) x[at + j] += 0.3 * rnd() * Math.exp(-j / (0.005 * SR));
  }
  return x;
}

test('detector: 6 claps every 500 ms over noise give 6 attacks, each within 10 ms', () => {
  const times = [0.6, 1.1, 1.6, 2.1, 2.6, 3.1], found = detect(SR, claps(times));
  assert.equal(found.length, 6, found.join(' '));
  found.forEach((i, k) => assert.ok(Math.abs(i / SR - times[k]) < 0.01, `${k}: ${i / SR}`));
});

test('detector: blocks of any size give the same attacks', () => {
  const x = claps([0.6, 1.1, 1.6, 2.1, 2.6, 3.1]);
  assert.deepEqual(detect(SR, x, 1000), detect(SR, x, 128));
});

test('detector: silence and noise alone give no attack', () => {
  assert.deepEqual(detect(SR, new Float32Array(3 * SR)), []);
  assert.deepEqual(detect(SR, claps([])), []);
});

// The real recording of test/hear.test.js: strings 1 to 16 in order through a low-cost microphone, read the same way.
test('detector: real recording of 16 strings plucked one by one gives 14 to 18 attacks', (t) => {
  const buf = readFileSync(new URL('./fixtures/valiha-scale-lowcost-mic.wav', import.meta.url));
  const sr = buf.readUInt32LE(24), x = new Float32Array((buf.length - 44) / 2);
  for (let j = 0; j < x.length; j++) x[j] = buf.readInt16LE(44 + 2 * j) / 32768;
  const found = detect(sr, x);
  t.diagnostic(found.map((i) => (i / sr).toFixed(2)).join(' '));
  assert.ok(found.length >= 14 && found.length <= 18, `${found.length} attacks`);
});
