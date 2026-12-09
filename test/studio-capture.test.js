import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  takeGroups, attackBeat, addSound, ignored, clickStrings, hearingPitches, ONSET_GROUP, HEAR_WAIT, APP_SOUND, CLICK_SOUND,
  keyBeat, keyLength,
} from '../app/src/studio-capture.js';
import { createMidi } from '../app/src/input.js';
import { buildTuning } from '../app/src/tuning.js';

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

test('takeGroups with no wait: the keys of a MIDI chord within 50 ms are one group, complete 50 ms after the first', () => {
  const keys = [{ string: 2, time: 10 }, { string: 4, time: 10.03 }, { string: 6, time: 10.2 }];
  assert.deepEqual(takeGroups(keys, 10.049, 0).groups, []);
  const a = takeGroups(keys, 10.05, 0);
  assert.deepEqual(a.groups, [[2, 4]]);
  assert.deepEqual(a.rest, [{ string: 6, time: 10.2 }]);
  assert.deepEqual(takeGroups(keys, 10.25, 0).groups, [[2, 4], [6]]);
});

test('keyBeat: the time of a MIDI key in beats from the start of the take, no latency, one tick', () => {
  const start = { perf: 1500, song: 4 }; // Beat 4 at 1500 ms.
  assert.equal(keyBeat(1900, start, 120), 4.8);
  assert.equal(keyBeat(1000, start, 120), 3); // In the count-in: before the start.
  assert.equal(keyBeat(1500.4, start, 120), 4); // 0.0008 beat: under half a tick (1/960 beat).
});

test('keyLength: key-on to key-off on the grid, one grid step at least; snap off: one tick, 1/16 beat at least', () => {
  assert.equal(keyLength(2, 2.8, 0.5), 1);
  assert.equal(keyLength(2, 2.2, 0.5), 0.5); // Shorter than one step: one step.
  assert.equal(keyLength(0, 0.4, 1 / 3), 0.333333);
  assert.equal(keyLength(2, 2.3, 0), 0.3);
  assert.equal(keyLength(2, 2.01, 0), 0.0625);
});

test('createMidi: a note-on plays its string, a note-off (0x80, or 0x90 with velocity 0) gives onOff', async () => {
  const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
  const input = { name: 'Clavier test', onmidimessage: null }, had = Object.getOwnPropertyDescriptor(navigator, 'requestMIDIAccess');
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['a', input]]), onstatechange: null });
  try {
    const log = [], states = [];
    let octave = 0;
    const m = createMidi(tuning, (i, v) => log.push(['on', i, v]), (s, names) => states.push([s, names]),
      { octave: () => octave, onOff: (i) => log.push(['off', i]) });
    await m.connect();
    assert.deepEqual(states, [['idle', undefined], ['connected', 'Clavier test']]);
    const send = (...data) => input.onmidimessage({ data });
    send(0x90, 60, 90); // do 4: string 1.
    send(0x80, 60, 0);
    send(0x91, 55, 64); // Channel 2, sol 3: string 0.
    send(0x91, 55, 0);
    send(0xb0, 64, 127); // A pedal: nothing.
    octave = 1;
    send(0x90, 48, 100); // do 3 plus one octave: do 4.
    assert.deepEqual(log, [['on', 1, 90], ['off', 1], ['on', 0, 64], ['off', 0], ['on', 1, 100]]);
    for (let k = 0; k < 5; k++) send(0x90, 20, 100); // 5 keys with no string.
    assert.deepEqual(states.at(-1), ['outside', undefined]);
  } finally {
    if (had) Object.defineProperty(navigator, 'requestMIDIAccess', had); else delete navigator.requestMIDIAccess;
  }
});
