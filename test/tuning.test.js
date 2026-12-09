import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SOLFEGE, noteName, stringAngle, buildTuning, stringForMidi, defaultStrings, KEYS, keyOf, buildInstrument, changedStrings } from '../app/src/tuning.js';

const file = (id) => JSON.parse(fs.readFileSync(new URL(`../app/tunings/${id}.json`, import.meta.url)));
const tuning = buildTuning(file('valiha-16'));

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
  assert.equal(tuning.name, 'Valiha en Do');
  assert.deepEqual(tuning.strings[0], { index: 0, midi: 55, name: 'sol', octave: 3, hand: 'left', angle: 0 });
  assert.deepEqual(tuning.strings[15], { index: 15, midi: 84, name: 'do', octave: 6, hand: 'right', angle: 180 });
  tuning.strings.forEach((s, i) => assert.equal(s.hand, i % 2 ? 'right' : 'left'));
});

test('stringForMidi', () => {
  assert.equal(stringForMidi(tuning, 60), 1);
  assert.equal(stringForMidi(tuning, 55), 0);
  assert.equal(stringForMidi(tuning, 61), -1);
});

test('keys: Do and Sol, each with its reference tuning file', () => {
  assert.deepEqual(KEYS.map((k) => [k.id, k.name, k.tuning]), [['do', 'Do', 'valiha-16'], ['sol', 'Sol', 'valiha-16-sol']]);
  for (const k of KEYS) {
    const json = file(k.tuning);
    assert.equal(json.id, k.tuning);
    assert.equal(json.name, `Valiha en ${k.name}`);
    assert.deepEqual(defaultStrings(16, k.id), json.strings.map((s) => ({ pitch: s.midi, hand: s.hand })));
  }
});

test('defaultStrings in Sol: each fa string one semitone up, the rest the same', () => {
  assert.deepEqual(defaultStrings(16), defaultStrings(16, 'do'));
  for (const n of [8, 16, 24]) {
    const d = defaultStrings(n), g = defaultStrings(n, 'sol');
    g.forEach((s, i) => {
      assert.equal(s.hand, d[i].hand);
      assert.equal(s.pitch, d[i].pitch % 12 === 5 ? d[i].pitch + 1 : d[i].pitch);
    });
  }
  assert.deepEqual(defaultStrings(24, 'sol').filter((s, i) => s.pitch !== defaultStrings(24)[i].pitch).map((s) => s.pitch), [66, 78, 90, 54]);
});

test('keyOf: the key of a predefined id, else fa♯ with no fa is Sol', () => {
  const inst = (id, strings) => buildInstrument({ id, name: 'x', strings });
  assert.equal(keyOf(tuning), 'do');
  assert.equal(keyOf(buildTuning(file('valiha-16-sol'))), 'sol');
  assert.equal(keyOf(inst('valiha-16-sol', defaultStrings(16))), 'sol'); // A predefined valiha keeps its key when tuned.
  assert.equal(keyOf(inst('a', defaultStrings(12, 'sol'))), 'sol');
  assert.equal(keyOf(inst('a', defaultStrings(12))), 'do');
  const half = defaultStrings(16, 'sol');
  half[4] = { ...half[4], pitch: 65 }; // One fa and one fa♯: not the valiha in Sol.
  assert.equal(keyOf(inst('a', half)), 'do');
  assert.equal(keyOf(inst('a', defaultStrings(16, 'sol').map((s) => ({ ...s, pitch: s.pitch + 0.2 })))), 'sol');
});

test('changedStrings counts against the standard strings of the key', () => {
  assert.equal(changedStrings(buildInstrument({ id: 'valiha-16-sol', name: 'x', strings: defaultStrings(16, 'sol') })), 0);
  assert.equal(changedStrings(buildInstrument({ id: 'valiha-16-sol', name: 'x', strings: defaultStrings(16) })), 2);
  assert.equal(changedStrings(buildInstrument({ id: 'a', name: 'x', strings: defaultStrings(16, 'sol') })), 0);
});
