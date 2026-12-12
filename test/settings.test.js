import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, DEFAULTS, loadSettings, saveSettings, applySettings } from '../app/src/settings.js';

const memory = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, data };
};
const saved = (obj) => memory({ [SETTINGS_KEY]: JSON.stringify(obj) });
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };

test('key and defaults', () => {
  assert.equal(SETTINGS_KEY, 'valiha.settings.v1');
  assert.deepEqual(DEFAULTS, {
    theme: 'system', labels: 'solfege', hands: 'default', volume: 0.8,
    metronomeVolume: 0.6, metronome: false, countIn: 1, effects: true, handGuide: true, handPictures: true, lyrics: true,
    latencyMs: 0, midiOctave: 0, trainer: false, micGain: 1, micLatencyMs: 0, fingering: 'courante', keyboard: 'valiha',
    membraneGain: 1, arrival: 'in', focus: false, sound: 'standard', chordTolerance: 'mid', lang: 'auto', chromatic: false, recCount: false,
    video: {},
  });
});

test('video: only the valid choices of the learner, the others follow the screen', () => {
  const v = loadSettings(saved({ video: {
    names: false, centre: true, membrane: 'yes', lights: false, guide: true, pics: false, hands: true, arrival: 'none', theme: 'dark', format: 'vertical', place: 'bottom',
    lang: 'en', by: 'Rado', duration: false, lyrics: false, title: 'Ma prise', subtitle: 'x', extra: 1,
  } })).video;
  assert.deepEqual(v, { names: false, centre: true, lights: false, guide: true, pics: false, arrival: 'none', theme: 'dark', format: 'vertical', place: 'bottom', lang: 'en', by: 'Rado', duration: false, lyrics: false });
  assert.deepEqual(loadSettings(saved({ video: { arrival: 'fall', theme: 'system', format: 'round', place: 'left', lang: 'de', by: 3, lyrics: 'yes' } })).video, {});
  assert.equal(loadSettings(saved({ video: { by: 'x'.repeat(100) } })).video.by.length, 60);
  for (const bad of [null, 'video', [1], 2]) assert.deepEqual(loadSettings(saved({ video: bad })).video, {});
});

test('lyrics: a boolean, else true', () => {
  assert.equal(loadSettings(saved({ lyrics: false })).lyrics, false);
  for (const lyrics of ['non', 0, null]) assert.equal(loadSettings(saved({ lyrics })).lyrics, true);
});

test('keyboard: valiha or strings, else valiha', () => {
  assert.equal(loadSettings(saved({ keyboard: 'strings' })).keyboard, 'strings');
  for (const keyboard of ['azerty', 1, null]) assert.equal(loadSettings(saved({ keyboard })).keyboard, 'valiha');
});

test('lang: auto, fr or en, else auto', () => {
  for (const lang of ['auto', 'fr', 'en']) assert.equal(loadSettings(saved({ lang })).lang, lang);
  for (const lang of ['de', 'EN', 1, null]) assert.equal(loadSettings(saved({ lang })).lang, 'auto');
});

test('chordTolerance: none, mid or high, else mid', () => {
  for (const chordTolerance of ['none', 'mid', 'high']) assert.equal(loadSettings(saved({ chordTolerance })).chordTolerance, chordTolerance);
  for (const chordTolerance of ['Haute', 2, null]) assert.equal(loadSettings(saved({ chordTolerance })).chordTolerance, 'mid');
});

test('sound: one of the ids of SOUNDS, else the default', () => {
  for (const sound of ['standard', 'metal', 'bambou', 'doux']) assert.equal(loadSettings(saved({ sound })).sound, sound);
  for (const sound of ['Standard', 'piano', 3, null]) assert.equal(loadSettings(saved({ sound })).sound, 'standard');
});

test('no saved object, bad JSON or blocked storage give the defaults', () => {
  assert.deepEqual(loadSettings(memory()), DEFAULTS);
  assert.deepEqual(loadSettings(memory({ [SETTINGS_KEY]: '{bad json' })), DEFAULTS);
  assert.deepEqual(loadSettings(memory({ [SETTINGS_KEY]: '42' })), DEFAULTS);
  assert.deepEqual(loadSettings(broken), DEFAULTS);
  assert.notEqual(loadSettings(memory()), DEFAULTS); // a copy, not the shared object
});

test('a partial saved object is merged on the defaults, unknown keys are dropped', () => {
  const s = loadSettings(saved({ theme: 'dark', hands: 'bleu-orange', countIn: 2, metronome: true, colour: 'red' }));
  assert.deepEqual(s, { ...DEFAULTS, theme: 'dark', hands: 'bleu-orange', countIn: 2, metronome: true });
  assert.equal('colour' in s, false);
});

test('bad values are ignored, numbers are clamped', () => {
  const s = loadSettings(saved({
    theme: 'blue', labels: 7, effects: 'yes', countIn: '1', volume: 7, metronomeVolume: -1,
    latencyMs: 999, midiOctave: 1.6, trainer: null,
  }));
  assert.deepEqual(s, { ...DEFAULTS, volume: 1, metronomeVolume: 0, latencyMs: 200, midiOctave: 2 });
  assert.equal(loadSettings(saved({ volume: NaN, latencyMs: 'x' })).volume, 0.8);
  const m = loadSettings(saved({ micGain: 9, micLatencyMs: 300.4 }));
  assert.deepEqual([m.micGain, m.micLatencyMs], [4, 300]);
  assert.equal(loadSettings(saved({ micGain: 0.1, micLatencyMs: -999 })).micGain, 0.5);
  assert.equal(loadSettings(saved({ micLatencyMs: -999 })).micLatencyMs, -200);
  assert.equal(loadSettings(saved({ fingering: 'trois' })).fingering, 'trois');
  assert.equal(loadSettings(saved({ fingering: 'quatre' })).fingering, 'courante');
  assert.deepEqual([9, 0.1, 2.5, 'x'].map((g) => loadSettings(saved({ membraneGain: g })).membraneGain), [4, 0.5, 2.5, 1]);
  assert.deepEqual(['out', 'in', 'fall', 'up', 2, null].map((a) => loadSettings(saved({ arrival: a })).arrival),
    ['out', 'in', 'fall', 'in', 'in', 'in']);
});

test('focus mode is off by default; true and full stay; a bad value gives false', () => {
  assert.equal(loadSettings(memory()).focus, false);
  assert.deepEqual([true, false, 'full', 'yes', 'true', 'Full', 1, null].map((f) => loadSettings(saved({ focus: f })).focus),
    [true, false, 'full', false, false, false, false, false]);
});

test('save then load gives the same settings; save never throws', () => {
  const m = memory();
  const s = { ...DEFAULTS, labels: 'keys', volume: 0.35, latencyMs: -40 };
  saveSettings(s, m);
  assert.deepEqual(loadSettings(m), s);
  assert.doesNotThrow(() => saveSettings(s, broken));
});

test('applySettings sets or removes data-theme, data-hands, data-arrival, data-focus and data-chromatic', () => {
  const attrs = {};
  const root = { dataset: attrs, removeAttribute: (name) => { delete attrs[name.slice(5)]; } };
  applySettings({ ...DEFAULTS, theme: 'dark', hands: 'bleu-orange', arrival: 'in', focus: true, chromatic: true }, root);
  assert.deepEqual(attrs, { theme: 'dark', hands: 'bleu-orange', arrival: 'in', focus: '', chromatic: '' });
  applySettings({ ...DEFAULTS, focus: 'full' }, root);
  assert.equal(attrs.focus, 'full');
  applySettings({ ...DEFAULTS, arrival: 'fall' }, root);
  assert.deepEqual(attrs, {});
});
