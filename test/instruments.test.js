import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning, retune, stringAngle, defaultStrings, buildInstrument, changedStrings } from '../app/src/tuning.js';
import {
  INSTRUMENTS_KEY, OLD_KEY, loadInstruments, saveInstruments, makeInstrument, copyName, standardInstrument, presets, isPreset,
} from '../app/src/instruments.js';
import { parseLesson, fitNotes } from '../app/src/lesson.js';

const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');
const read = (path) => fs.readFileSync(new URL(`../app/${path}`, import.meta.url));
const json = JSON.parse(read('tunings/valiha-16.json'));
const reference = buildTuning(json);

const memory = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; }, data };
};
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() {} };
const saved = (v) => memory({ [INSTRUMENTS_KEY]: JSON.stringify(v) });
const inst = (n, patch = {}) => ({ id: `i${n}`, name: `Valiha ${n}`, strings: defaultStrings(n), ...patch });
const valiha = (strings) => buildInstrument({ id: 'x', name: 'x', strings });

test('defaultStrings: 16 is valiha-16, 8 its first strings, 24 no repeated pitch', () => {
  assert.deepEqual(defaultStrings(16), json.strings.map((s) => ({ pitch: s.midi, hand: s.hand })));
  assert.deepEqual(defaultStrings(8), defaultStrings(16).slice(0, 8));
  const d = defaultStrings(24);
  assert.equal(d.length, 24);
  assert.equal(new Set(d.map((s) => s.pitch)).size, 24);
  assert.ok(d.every((s) => s.pitch >= 36 && s.pitch <= 96));
  d.forEach((s, i) => assert.equal(s.hand, i % 2 ? 'right' : 'left'));
  assert.deepEqual(d.slice(16).map((s) => s.pitch), [86, 88, 89, 91, 93, 95, 96, 53]);
});

test('buildInstrument: the form of retune, midi is the rounded pitch, angles for n strings', () => {
  assert.deepEqual(buildInstrument(standardInstrument()), retune(reference, null));
  const strings = defaultStrings(12);
  strings[2] = { pitch: 63.75, hand: 'right' };
  const t = buildInstrument({ id: 'a', name: 'Douze', strings });
  assert.equal(t.id, 'a');
  assert.equal(t.name, 'Douze');
  assert.deepEqual(t.strings[2], { index: 2, midi: 64, pitch: 63.75, name: 'mi', octave: 4, cents: -25, hand: 'right', angle: stringAngle(2, 12) });
  assert.deepEqual(t.strings.map((s) => s.angle), [...Array(12).keys()].map((k) => stringAngle(k, 12)));
  assert.equal(changedStrings(t), 1);
  assert.equal(changedStrings(buildInstrument(inst(24))), 0);
});

test('storage: nothing saved gives the predefined valihas, save then load', () => {
  assert.deepEqual(loadInstruments(memory()), { current: 'valiha-16', list: presets(), way: 'follow' });
  const st = memory(), state = { current: 'i12', list: [inst(16), inst(12), ...presets()], way: 'tune' };
  saveInstruments(state, st);
  assert.deepEqual(loadInstruments(st), state);
  assert.equal(INSTRUMENTS_KEY, 'valiha.instruments.v1');
});

test('storage: bad instruments are dropped, current and way fall back', () => {
  const bad = [
    inst(7), inst(16, { id: 'big', strings: [...defaultStrings(24), { pitch: 60, hand: 'left' }] }), inst(16, { name: '  ' }), inst(16, { name: 'x'.repeat(41) }), inst(16, { id: '' }), null, 5,
    inst(16, { id: 'p', strings: defaultStrings(16).map((s, i) => (i ? s : { ...s, pitch: 97 })) }),
    inst(16, { id: 'h', strings: defaultStrings(16).map((s, i) => (i ? s : { ...s, hand: 'up' })) }),
    inst(16, { id: 'n', strings: defaultStrings(16).map((s, i) => (i ? s : { hand: s.hand })) }),
  ];
  const s = loadInstruments(saved({ current: 'gone', list: [...bad, inst(8, { name: ' Huit ' }), inst(8, { name: 'Copie' })], way: 'other' }));
  assert.deepEqual(s, { current: 'i8', list: [inst(8, { name: 'Huit' }), ...presets()], way: 'follow' });
  for (const v of [{ list: [] }, { list: 'x' }, [], 'x', null]) assert.deepEqual(loadInstruments(saved(v)).list, presets());
  assert.deepEqual(loadInstruments(memory({ [INSTRUMENTS_KEY]: '{bad' })).list, presets());
});

test('storage: blocked storage never throws', () => {
  assert.deepEqual(loadInstruments(broken).list, presets());
  assert.doesNotThrow(() => saveInstruments({ current: 'a', list: [], way: 'follow' }, broken));
});

test('migration: the old tuning becomes "Mon valiha" with its pitches and way, the old key goes', () => {
  const pitches = defaultStrings(16).map((s) => s.pitch + 0.25);
  pitches[3] = 'x'; // A bad pitch gives the standard one.
  pitches[4] = 65 + 13; // Too far from the standard pitch.
  const st = memory({ [OLD_KEY]: JSON.stringify({ base: 'valiha-16', pitches, way: 'tune' }) });
  const s = loadInstruments(st);
  assert.equal(s.way, 'tune');
  assert.deepEqual(s.list.slice(1), presets());
  assert.equal(s.list[0].name, 'Mon valiha');
  assert.equal(s.current, s.list[0].id);
  assert.deepEqual(s.list[0].strings.map((x) => x.pitch).slice(0, 6), [55.25, 60.25, 62.25, 64, 65, 67.25]);
  assert.deepEqual(s.list[0].strings.map((x) => x.hand), defaultStrings(16).map((x) => x.hand));
  assert.equal(st.data[OLD_KEY], undefined);
  assert.deepEqual(JSON.parse(st.data[INSTRUMENTS_KEY]), s);
  assert.deepEqual(loadInstruments(st), s); // The next load reads the new key.
});

test('migration: an old key with no pitches or bad JSON gives the standard valiha', () => {
  const st = memory({ [OLD_KEY]: '{"way":"tune"}' });
  assert.deepEqual(loadInstruments(st), { current: 'valiha-16', list: presets(), way: 'tune' });
  assert.equal(st.data[OLD_KEY], undefined);
  assert.deepEqual(loadInstruments(memory({ [OLD_KEY]: '{bad' })).list, presets());
});

test('presets: "Valiha en Do" and "Valiha en Sol", 16 strings each, the Sol one with fa♯', () => {
  assert.deepEqual(presets(), [
    { id: 'valiha-16', name: 'Valiha en Do', strings: defaultStrings(16) },
    { id: 'valiha-16-sol', name: 'Valiha en Sol', strings: defaultStrings(16, 'sol') },
  ]);
  assert.deepEqual(standardInstrument(), presets()[0]);
  assert.deepEqual(presets()[1].strings.map((s) => s.pitch).filter((p) => p % 12 === 6), [66, 78]);
  assert.ok(isPreset('valiha-16') && isPreset('valiha-16-sol') && !isPreset('i16'));
});

test('presets: old data gets the Sol valiha, the old default name of valiha-16 becomes "Valiha en Do"', () => {
  const tuned = defaultStrings(16).map((s) => ({ ...s, pitch: s.pitch + 0.25 }));
  const old = { id: 'valiha-16', name: 'Valiha 16 cordes', strings: tuned };
  const s = loadInstruments(saved({ current: 'valiha-16', list: [old, inst(12)], way: 'follow' }));
  assert.deepEqual(s.list, [{ ...old, name: 'Valiha en Do' }, inst(12), presets()[1]]); // Its strings stay.
  assert.equal(s.current, 'valiha-16');
  const named = loadInstruments(saved({ list: [{ ...old, name: 'Mon Do' }, presets()[1]] }));
  assert.deepEqual(named.list.map((i) => i.name), ['Mon Do', 'Valiha en Sol']); // A name of the learner stays.
});

test('makeInstrument: standard strings, or a copy completed with the standard strings', () => {
  const a = makeInstrument(' Petit ', 8);
  assert.equal(a.name, 'Petit');
  assert.deepEqual(a.strings, defaultStrings(8));
  const from = inst(12, { strings: defaultStrings(12).map((s) => ({ ...s, pitch: s.pitch + 0.5 })) });
  assert.deepEqual(makeInstrument('a', 8, from).strings, from.strings.slice(0, 8));
  assert.deepEqual(makeInstrument('b', 16, from).strings, [...from.strings, ...defaultStrings(16).slice(12)]);
  assert.notEqual(makeInstrument('c', 8).id, makeInstrument('c', 8).id);
  assert.equal(copyName('x'.repeat(40)).length, 40);
  assert.equal(copyName('Mon valiha'), 'Mon valiha (copie)');
});

/* ---------- fitNotes ---------- */
// One note per string of valiha-16, in tube order, one per second.
const scale = reference.strings.map((s, k) => ({ id: k, time: k, beat: k, midi: s.midi, string: k, hand: s.hand, duration: 1 }));

test('fitNotes: 16 standard strings keep all notes', () => {
  assert.deepEqual(fitNotes(scale, buildInstrument(standardInstrument())), { notes: scale, moved: 0, removed: 0 });
});

test('fitNotes: 12 strings, notes 13 to 16 go one octave down on the string of the same name', () => {
  const t = buildInstrument(inst(12)), r = fitNotes(scale, t);
  assert.equal(r.moved, 4);
  assert.equal(r.removed, 0);
  assert.deepEqual(r.notes.slice(0, 12), scale.slice(0, 12));
  assert.deepEqual(r.notes.slice(12).map((n) => [n.midi, n.string, n.hand]), [[79, 5, 'right'], [81, 6, 'left'], [83, 7, 'right'], [84, 8, 'left']]);
});

test('fitNotes: 8 strings, do 6 goes two octaves down', () => {
  const r = fitNotes(scale, buildInstrument(inst(8)));
  assert.equal(r.moved, 8);
  assert.deepEqual(r.notes.slice(8).map((n) => n.string), [1, 2, 3, 4, 5, 6, 7, 1]);
});

test('fitNotes: a note name the valiha does not have is removed; with only a higher string, it goes up', () => {
  const strings = defaultStrings(8);
  strings[1] = { pitch: 61, hand: 'right' }; // do 4 tuned to do♯ 4: no do on this valiha.
  strings[4] = { pitch: 89, hand: 'left' }; // fa 4 tuned to fa 6.
  const r = fitNotes(scale, valiha(strings));
  assert.equal(r.removed, 2); // do 5 and do 6.
  assert.equal(r.notes.find((n) => n.midi === 77).string, 4); // fa 5 goes up to fa 6.
  assert.equal(r.notes.find((n) => n.midi === 60).string, 1); // String 2 stays string 2.
  assert.equal(r.notes.length, 14);
});

test('fitNotes: hand from the valiha, two notes on one string at one time keep one, ids again', () => {
  const strings = defaultStrings(8).map((s) => ({ ...s, hand: 'right' }));
  const chord = [{ ...scale[15], time: 0 }, { ...scale[8], time: 0 }, { ...scale[0], time: 0 }];
  const r = fitNotes(chord, valiha(strings));
  assert.deepEqual(r.notes.map((n) => [n.id, n.string, n.hand]), [[0, 0, 'right'], [1, 1, 'right']]);
  assert.equal(r.removed, 1);
});

test('fitNotes: 24 strings keep the 16 strings of the lessons', () => {
  assert.deepEqual(fitNotes(scale, buildInstrument(inst(24))), { notes: scale, moved: 0, removed: 0 });
});

test('the 10 lessons of the path fit on 8, 12 and 24 strings', () => {
  for (const id of JSON.parse(read('lessons/index.json')).path) {
    const l = parseLesson(JSON.parse(read(`lessons/${id}/lesson.json`)), read(`lessons/${id}/song.mid`), reference, Midi);
    for (const n of [8, 12, 24]) {
      const t = buildInstrument(inst(n)), r = fitNotes(l.notes, t);
      assert.equal(r.notes.length + r.removed, l.notes.length, `${id} ${n}`);
      if (n === 24) assert.deepEqual(r, { notes: l.notes, moved: 0, removed: 0 });
      r.notes.forEach((x, i) => {
        assert.equal(x.id, i);
        assert.ok(x.string < n);
        assert.equal(x.hand, t.strings[x.string].hand);
        assert.equal(t.strings[x.string].midi % 12, x.midi % 12);
        if (i) assert.ok(x.time > r.notes[i - 1].time || (x.time === r.notes[i - 1].time && x.string > r.notes[i - 1].string));
      });
    }
  }
});
