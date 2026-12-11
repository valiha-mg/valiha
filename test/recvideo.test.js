import test from 'node:test';
import assert from 'node:assert/strict';
import { videoFormat, frameAt } from '../app/src/recvideo.js';

// A fake window whose MediaRecorder accepts the formats that ok() accepts.
const win = (ok, capture = true) => ({
  MediaRecorder: { isTypeSupported: ok },
  HTMLCanvasElement: { prototype: capture ? { captureStream() {} } : {} },
});

test('videoFormat: null with no MediaRecorder, no captureStream or no format', () => {
  assert.equal(videoFormat({ HTMLCanvasElement: win(() => true).HTMLCanvasElement }), null);
  assert.equal(videoFormat(win(() => true, false)), null);
  assert.equal(videoFormat(win(() => false)), null);
});

test('videoFormat: the first accepted format, mp4 before webm', () => {
  assert.deepEqual(videoFormat(win((m) => m === 'video/webm;codecs=vp8,opus')), { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' });
  assert.deepEqual(videoFormat(win((m) => m.startsWith('video/'))), { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' });
  assert.equal(videoFormat(win((m) => m === 'video/mp4')).ext, 'mp4');
  // Plain mp4 with no H.264 (Chromium): WebM first.
  assert.equal(videoFormat(win((m) => !m.includes('avc1'))).mime, 'video/webm;codecs=vp9,opus');
});

test('frameAt: nothing before the first note, a bump and the centre just after it, nothing 10 s later', () => {
  const events = [{ string: 3, ms: 1000, velocity: 100 }];
  const before = frameAt(events, 0.5, 16);
  assert.ok(before.levels.every((v) => v === 0));
  assert.equal(before.centre, null);
  const after = frameAt(events, 1.1, 16);
  assert.ok(after.levels[3] > 0);
  assert.ok(after.levels.every((v, i) => i === 3 || v === 0));
  assert.equal(after.centre.string, 3);
  assert.ok(after.centre.scale > 1);
  const late = frameAt(events, 11, 16);
  assert.ok(late.levels.every((v) => v === 0));
  assert.equal(late.centre, null);
});

test('frameAt: the last note takes the centre, both strings keep their bump, unsorted events', () => {
  const f = frameAt([{ string: 5, ms: 1200, velocity: 100 }, { string: 3, ms: 1000, velocity: 100 }], 1.3, 16);
  assert.equal(f.centre.string, 5);
  assert.ok(f.levels[3] > 0 && f.levels[5] > 0);
  assert.ok(f.levels[5] > f.levels[3]);
});

test('frameAt: a stronger note gives a higher bump; a new note on a string starts its bump again', () => {
  const soft = frameAt([{ string: 2, ms: 0, velocity: 20 }], 0.2, 16).levels[2];
  const loud = frameAt([{ string: 2, ms: 0, velocity: 127 }], 0.2, 16).levels[2];
  assert.ok(loud > soft && soft > 0);
  const again = frameAt([{ string: 2, ms: 0, velocity: 100 }, { string: 2, ms: 1000, velocity: 100 }], 1.2, 16).levels[2];
  assert.ok(Math.abs(again - frameAt([{ string: 2, ms: 0, velocity: 100 }], 0.2, 16).levels[2]) < 1e-9);
});
