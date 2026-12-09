import test from 'node:test';
import assert from 'node:assert/strict';
import {
  takeGroups, attackBeat, addSound, ignored, clickStrings, hearingPitches, ONSET_GROUP, HEAR_WAIT, APP_SOUND, CLICK_SOUND,
} from '../app/src/studio-capture.js';

test('takeGroups: strings within 50 ms of the first one are one group, complete after the wait', () => {
  const heard = [
    { string: 7, time: 1.2 }, { string: 3, time: 1.0 }, { string: 5, time: 1.03 }, { string: 3, time: 1.04 },
  ];
  assert.equal(ONSET_GROUP, 0.05);
  // Not complete yet: hear.js may still give a string of the first group.
  assert.deepEqual(takeGroups(heard, 1.0 + ONSET_GROUP + HEAR_WAIT - 0.01).groups, []);
  const a = takeGroups(heard, 1.31);
  assert.deepEqual(a.groups, [[3, 5]]); // String 3 heard twice: once.
  assert.deepEqual(a.rest, [{ string: 7, time: 1.2 }]);
  assert.deepEqual(takeGroups(heard, 2).groups, [[3, 5], [7]]);
  assert.deepEqual(takeGroups([], 2), { groups: [], rest: [] });
});

test('attackBeat: sample time to beats, minus the input latency, rounded to one tick', () => {
  const sr = 48000, clock = { audio: 0, perf: 1000 }; // Sample 0 is at 1000 ms.
  const start = { perf: 1500, song: 4 }; // Beat 4 at 1500 ms.
  // Sample 48000 is at 2000 ms; 100 ms of latency: 400 ms after the start, 0.8 beat at 120 bpm.
  assert.equal(attackBeat(48000, sr, clock, start, 120, 100), 4.8);
  assert.equal(attackBeat(48000, sr, clock, start, 120, 0), 5);
  // 30 samples more (0.625 ms, 0.00125 beat) round to the next tick (1/480 beat).
  assert.equal(attackBeat(48030, sr, clock, start, 120, 100), Math.round((2305 / 480) * 1e6) / 1e6);
  // Before the start: a negative offset.
  assert.equal(attackBeat(24000, sr, clock, start, 60, 0), 4);
  assert.equal(attackBeat(0, sr, clock, start, 60, 0), 3.5);
});

test('studio sounds: a pluck hides every string, a click only the strings that look like it', () => {
  let sounds = addSound([], 1000, null);
  assert.ok(ignored(sounds, 1200, 4));
  assert.ok(!ignored(sounds, 1000 + APP_SOUND, 4));
  assert.ok(!ignored(sounds, 999, 4));
  sounds = addSound(sounds, 5000, new Set([3])); // The pluck at 1000 ms is too old: dropped.
  assert.equal(sounds.length, 1);
  assert.ok(ignored(sounds, 5050, 3));
  assert.ok(!ignored(sounds, 5050, 4));
  assert.ok(!ignored(sounds, 5000 + CLICK_SOUND, 3)); // A click is short.
});

test('clickStrings: the strings with a harmonic 1 to 4 within 50 cents of 1000 or 1400 Hz', () => {
  const midi = (f) => 69 + 12 * Math.log2(f / 440);
  const pitches = [midi(1000), 60, midi(500) + 0.3, midi(350), midi(500) + 0.6];
  assert.deepEqual([...clickStrings(pitches)].sort(), [0, 2, 3]);
});

test('hearingPitches: the valiha of the learner when it has the strings of the draft tuning', () => {
  const tuning = { strings: [{ midi: 60 }, { midi: 62 }] };
  assert.deepEqual(hearingPitches({ strings: [{ pitch: 60.2 }, { pitch: 61.9 }] }, tuning), [60.2, 61.9]);
  assert.deepEqual(hearingPitches({ strings: [{ pitch: 60.2 }] }, tuning), [60, 62]);
  assert.deepEqual(hearingPitches(undefined, tuning), [60, 62]);
});
