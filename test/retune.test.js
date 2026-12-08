import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTuning, retune, changedStrings, stringForMidi } from '../app/src/tuning.js';
import { TUNING_KEY, loadPitches, savePitches, loadWay, saveWay } from '../app/src/retune.js';

const base = buildTuning(JSON.parse(fs.readFileSync(new URL('../app/tunings/valiha-16.json', import.meta.url))));
const midis = base.strings.map((s) => s.midi);
const memory = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, data };
};
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };

test('no pitches give the reference tuning', () => {
  for (const p of [null, undefined]) {
    const t = retune(base, p);
    assert.deepEqual(t.strings.map((s) => s.pitch), midis);
    assert.deepEqual(t.strings[0], { ...base.strings[0], pitch: 55, cents: 0 });
    assert.equal(changedStrings(t), 0);
  }
  assert.equal(changedStrings(base), 0);
});

test('retune: pitch, name and cents; midi, hand and angle stay', () => {
  const p = [...midis];
  p[2] = 64.12; // ré 4 tuned as mi 4 + 12 cents
  p[3] = 63.75; // mi 4 tuned as mi 4 - 25 cents
  p[15] = 83.5; // do 6 - 50 cents rounds up to do 6
  const t = retune(base, p);
  assert.deepEqual(t.strings[2], { index: 2, midi: 62, name: 'mi', octave: 4, hand: 'left', angle: -22.5, pitch: 64.12, cents: 12 });
  assert.equal(t.strings[3].name, 'mi');
  assert.equal(t.strings[3].cents, -25);
  assert.deepEqual([t.strings[15].name, t.strings[15].octave, t.strings[15].cents], ['do', 6, -50]);
  assert.equal(changedStrings(t), 3);
  assert.equal(t.id, 'valiha-16');
  assert.equal(stringForMidi(t, 62), 2); // Lessons still map to the same strings.
  assert.equal(base.strings[2].pitch, undefined); // The base is not changed.
});

test('retune: invalid values give midi', () => {
  const p = [...midis];
  p[0] = 'x'; p[1] = NaN; p[2] = Infinity; p[3] = 64 + 12.5; p[4] = 65 - 12; p[5] = null;
  const t = retune(base, p);
  assert.deepEqual(t.strings.slice(0, 6).map((s) => s.pitch), [55, 60, 62, 64, 53, 67]);
  assert.deepEqual(retune(base, [60, 61]).strings.map((s) => s.pitch), midis); // Bad length.
  assert.deepEqual(retune(base, { 0: 56 }).strings.map((s) => s.pitch), midis); // Not an array.
});

test('stored pitches: save, load, other base, bad value, blocked storage', () => {
  const st = memory(), p = midis.map((m) => m + 0.25);
  assert.equal(loadPitches('valiha-16', st), null);
  savePitches('valiha-16', p, st);
  assert.deepEqual(JSON.parse(st.data[TUNING_KEY]), { base: 'valiha-16', pitches: p });
  assert.deepEqual(loadPitches('valiha-16', st), p);
  assert.equal(loadPitches('valiha-12', st), null);
  assert.equal(loadPitches('valiha-16', memory({ [TUNING_KEY]: '{bad' })), null);
  assert.equal(loadPitches('valiha-16', memory({ [TUNING_KEY]: '{"base":"valiha-16","pitches":5}' })), null);
  assert.equal(loadPitches('valiha-16', broken), null);
  assert.doesNotThrow(() => savePitches('valiha-16', p, broken));
  assert.equal(TUNING_KEY, 'valiha.tuning.v1');
});

test('tuner way: default, save, bad value, kept with the pitches', () => {
  const st = memory(), p = midis.map((m) => m - 0.1);
  assert.equal(loadWay(st), 'follow');
  saveWay('tune', st);
  assert.equal(loadWay(st), 'tune');
  savePitches('valiha-16', p, st); // The pitches keep the way.
  assert.equal(loadWay(st), 'tune');
  saveWay('follow', st); // The way keeps the pitches.
  assert.deepEqual(JSON.parse(st.data[TUNING_KEY]), { base: 'valiha-16', pitches: p, way: 'follow' });
  assert.deepEqual(loadPitches('valiha-16', st), p);
  for (const bad of ['{"way":"other"}', '{"way":1}', '[1]', '{bad', 'null']) assert.equal(loadWay(memory({ [TUNING_KEY]: bad })), 'follow');
  assert.equal(loadWay(broken), 'follow');
  assert.doesNotThrow(() => saveWay('tune', broken));
});
