import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SOLFEGE, noteName, stringAngle, buildTuning, stringForMidi } from '../app/src/tuning.js';

const tuning = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));

test('solfege has 12 names', () => {
  assert.equal(SOLFEGE.length, 12);
});

test('noteName', () => {
  assert.deepEqual(noteName(55), { name: 'sol', octave: 3 });
  assert.deepEqual(noteName(60), { name: 'do', octave: 4 });
  assert.deepEqual(noteName(84), { name: 'do', octave: 6 });
});

test('the 16 angles of the contract table', () => {
  assert.deepEqual(tuning.strings.map((s) => s.angle),
    [0, 22.5, -22.5, 45, -45, 67.5, -67.5, 90, -90, 112.5, -112.5, 135, -135, 157.5, -157.5, 180]);
  assert.equal(stringAngle(3, 6), 120);
});

test('strings: index, notes and hands', () => {
  assert.equal(tuning.id, 'valiha-16');
  assert.equal(tuning.name, 'Valiha 16 cordes');
  assert.deepEqual(tuning.strings[0], { index: 0, midi: 55, name: 'sol', octave: 3, hand: 'left', angle: 0 });
  assert.deepEqual(tuning.strings[15], { index: 15, midi: 84, name: 'do', octave: 6, hand: 'right', angle: 180 });
  tuning.strings.forEach((s, i) => assert.equal(s.hand, i % 2 ? 'right' : 'left'));
});

test('stringForMidi', () => {
  assert.equal(stringForMidi(tuning, 60), 1);
  assert.equal(stringForMidi(tuning, 55), 0);
  assert.equal(stringForMidi(tuning, 61), -1);
});
