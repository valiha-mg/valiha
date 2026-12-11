import test from 'node:test';
import assert from 'node:assert/strict';
import { micPerf, attackSongTime, encodeWav } from '../app/src/mic.js';

test('micPerf: a sample index to performance.now()', () => {
  const clock = { audio: 2, perf: 10000 }; // Audio time 2 s is performance time 10 000 ms.
  assert.equal(micPerf(96000, 48000, clock), 10000);
  assert.equal(micPerf(96000 + 4800, 48000, clock), 10100);
  assert.equal(micPerf(0, 48000, { audio: 0, perf: 123.5 }), 123.5);
});

test('attackSongTime: microphone clock, then song clock, minus the input latency', () => {
  const sr = 48000, clock = { audio: 0, perf: 1000 }; // Sample 0 is at 1000 ms.
  const frame = { perf: 3000, song: 10 }; // At 3000 ms the song is at 10 s.
  // The attack at sample 96000 is at 3000 ms: the song time of the frame.
  assert.equal(attackSongTime(96000, sr, clock, frame, 1, 0), 10);
  // 0.2 s before the frame at the base tempo: 0.2 song seconds before.
  assert.ok(Math.abs(attackSongTime(96000 - 9600, sr, clock, frame, 1, 0) - 9.8) < 1e-9);
  // At half tempo, 0.2 s is 0.1 song seconds.
  assert.ok(Math.abs(attackSongTime(96000 - 9600, sr, clock, frame, 0.5, 0) - 9.9) < 1e-9);
  // An input latency of 50 ms moves the attack 50 ms earlier.
  assert.ok(Math.abs(attackSongTime(96000, sr, clock, frame, 1, 50) - 9.95) < 1e-9);
  // A negative latency moves it later. After the frame is possible: the next frame is not there yet.
  assert.ok(Math.abs(attackSongTime(96000, sr, clock, frame, 1, -100) - 10.1) < 1e-9);
  // Paused (rate 0): the song time of the frame.
  assert.equal(attackSongTime(0, sr, clock, frame, 0, 30), 10);
});

test('encodeWav: header of a mono 16-bit PCM file', () => {
  const buf = encodeWav(new Float32Array(3), 44100), v = new DataView(buf);
  const text = (at, n) => String.fromCharCode(...new Uint8Array(buf, at, n));
  assert.equal(buf.byteLength, 44 + 6);
  assert.equal(text(0, 4), 'RIFF');
  assert.equal(v.getUint32(4, true), 36 + 6);
  assert.equal(text(8, 4), 'WAVE');
  assert.equal(text(12, 4), 'fmt ');
  assert.equal(v.getUint32(16, true), 16);
  assert.equal(v.getUint16(20, true), 1); // PCM
  assert.equal(v.getUint16(22, true), 1); // mono
  assert.equal(v.getUint32(24, true), 44100);
  assert.equal(v.getUint32(28, true), 88200);
  assert.equal(v.getUint16(32, true), 2);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(text(36, 4), 'data');
  assert.equal(v.getUint32(40, true), 6);
});

test('encodeWav: samples, rounded and clipped', () => {
  const buf = encodeWav(Float32Array.from([0, 0.5, -0.5, 1, -1, 2, -3]), 48000), v = new DataView(buf);
  const out = Array.from({ length: 7 }, (_, k) => v.getInt16(44 + 2 * k, true));
  assert.deepEqual(out, [0, 16384, -16383, 32767, -32767, 32767, -32767]);
  assert.equal(encodeWav(new Float32Array(0), 48000).byteLength, 44);
});

test('encodeWav: an Int16Array goes in as it is', () => {
  const buf = encodeWav(Int16Array.from([0, 1, -32768, 32767]), 48000), v = new DataView(buf);
  assert.deepEqual(Array.from({ length: 4 }, (_, k) => v.getInt16(44 + 2 * k, true)), [0, 1, -32768, 32767]);
});
