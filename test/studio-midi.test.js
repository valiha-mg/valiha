import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning } from '../app/src/tuning.js';
import { parseLesson } from '../app/src/lesson.js';
import { newDraft, expand } from '../app/src/studio-model.js';
import {
  readMidi, bestShift, nearestString, mapNotes, draftToMidi, lessonJson, lessonMeta, lessonToDraft, crc32, zipStore, toBase64,
  bestKey, fitCount,
} from '../app/src/studio-midi.js';

const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');
const read = (path) => fs.readFileSync(new URL(`../app/${path}`, import.meta.url));
const tuning = buildTuning(JSON.parse(read('tunings/valiha-16.json')));
const sol = buildTuning(JSON.parse(read('tunings/valiha-16-sol.json')));
const path = JSON.parse(read('lessons/index.json')).path;

const D_MAJOR = [62, 64, 66, 67, 69, 71, 73, 74];

function song(tracks, bpm = 100, tempos = [bpm]) {
  const m = new Midi();
  tempos.forEach((t, k) => m.header.tempos.push({ bpm: t, ticks: k * 1920 }));
  m.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] });
  m.header.update();
  for (const { notes, channel = 0, name = '' } of tracks) {
    const t = m.addTrack();
    t.channel = channel;
    t.name = name;
    notes.forEach(([midi, beat, length = 1]) => t.addNote({ midi, ticks: beat * 480, durationTicks: length * 480 }));
  }
  return m.toArray();
}

test('readMidi gives tempo, bar, tracks and notes in beats', () => {
  const r = readMidi(song([
    { name: 'Mélodie', notes: [[60, 0, 0.5], [62, 1.5]] },
    { channel: 9, notes: [[36, 0]] },
  ], 66.4, [66.4, 90]), Midi);
  assert.equal(r.bpm, 66);
  assert.equal(r.beatsPerBar, 3);
  assert.equal(r.tempoCount, 2);
  assert.deepEqual(r.tracks.map((t) => [t.name, t.drum, t.count]), [['Mélodie', false, 2], ['Piste 2', true, 1]]);
  assert.deepEqual(r.notes[1], { track: 0, midi: 62, beat: 1.5, length: 1, layer: 1 });
});

test('readMidi throws on a file that is not MIDI', () => {
  assert.throws(() => readMidi(new TextEncoder().encode('pas un fichier MIDI'), Midi));
});

test('a D major melody maps fully one tone down', () => {
  assert.equal(bestShift(D_MAJOR, tuning), -2);
  assert.equal(bestShift(D_MAJOR.map((m) => m - 2), tuning), 0);
  const notes = D_MAJOR.map((midi, beat) => ({ midi, beat, length: 1 }));
  const r = mapNotes(notes, tuning, -2, 0);
  assert.deepEqual(r.unplayable, []);
  assert.deepEqual(r.notes.map((n) => n.string), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('bestShift: tie goes to the smallest shift, then upward', () => {
  // 61 (C#4) has a string at -1 (C4) and at +1 (D4).
  assert.equal(bestShift([61], tuning), 1);
  assert.equal(bestShift([], tuning), 0);
});

test('F#4 has no string: reported with its count, dropped or replaced', () => {
  const notes = [[66, 0], [66, 2], [66, 4], [67, 1]].map(([midi, beat]) => ({ midi, beat, length: 1 }));
  const dropped = mapNotes(notes, tuning);
  assert.deepEqual(dropped.unplayable, [{ midi: 66, name: 'fa♯ 4', count: 3, nearest: 4 }]);
  assert.equal(dropped.notes.length, 1);
  assert.equal(nearestString(tuning, 66), 4); // fa 4 and sol 4 are both one semitone away: the lower string
  const replaced = mapNotes(notes, tuning, 0, 0, { 66: 5 });
  assert.deepEqual(replaced.notes.map((n) => [n.string, n.beat]), [[5, 0], [5, 1], [5, 2], [5, 4]]);
  assert.equal(replaced.unplayable[0].count, 3);
});

test('grid alignment and merge of notes on one string at one beat', () => {
  const notes = [
    { midi: 60, beat: 0.98, length: 0.4 },
    { midi: 60, beat: 1.02, length: 0.9 },
    { midi: 64, beat: 1.1, length: 0.01 },
  ];
  const r = mapNotes(notes, tuning, 0, 0.25);
  assert.equal(r.merged, 1);
  assert.deepEqual(r.notes, [{ string: 1, beat: 1, length: 1 }, { string: 3, beat: 1, length: 0.25 }]);
  assert.equal(mapNotes([{ midi: 60, beat: 0.3, length: 0.01 }], tuning).notes[0].length, 0.0625);
});

test('export: lesson.json and song.mid load back with parseLesson', () => {
  const d = {
    ...newDraft(1), id: '11-essai', title: ' Essai ', instruction: 'Jouez la gamme.', bpm: 66, beatsPerBar: 3, author: 'Valiha',
    sections: [{ name: 'Montée', startBeat: 0, endBeat: 4.5 }, { name: 'Fin', startBeat: 4.5, endBeat: 6 }],
    notes: [
      { id: 1, string: 1, beat: 2, length: 0.5 }, { id: 2, string: 3, beat: 2, length: 0.5 },
      { id: 3, string: 0, beat: 2.5, length: 1 }, { id: 4, string: 15, beat: 4.25, length: 0.75 },
    ],
  };
  const json = lessonJson(d);
  assert.ok(json.endsWith('}\n'));
  const meta = JSON.parse(json);
  assert.deepEqual(Object.keys(meta), ['id', 'title', 'instruction', 'tuning', 'bpm', 'sections', 'author', 'source', 'licence']);
  assert.equal(meta.title, 'Essai');
  const bytes = draftToMidi(d, tuning, Midi);
  const l = parseLesson(meta, bytes, tuning, Midi);
  assert.equal(l.bpm, 66);
  assert.deepEqual(l.unplayable, []);
  assert.deepEqual(l.notes.map((n) => [n.beat, n.string]), [[2, 1], [2, 3], [2.5, 0], [4.25, 15]]);
  assert.deepEqual(l.sections.map((s) => s.name), ['Montée', 'Fin']);
  assert.ok(Math.abs(l.sections[0].end - (4.5 * 60) / 66) < 0.001);
  assert.equal(readMidi(bytes, Midi).beatsPerBar, 3);
});

for (const id of path) {
  test(`lesson ${id}: folder to draft to folder keeps notes, sections and tempo`, () => {
    const meta = JSON.parse(read(`lessons/${id}/lesson.json`)), bytes = read(`lessons/${id}/song.mid`);
    const { draft, dropped } = lessonToDraft(meta, bytes, tuning, Midi);
    assert.equal(dropped, 0);
    assert.deepEqual(lessonMeta(draft), meta);
    const a = parseLesson(meta, bytes, tuning, Midi);
    const b = parseLesson(lessonMeta(draft), draftToMidi(draft, tuning, Midi), tuning, Midi);
    assert.equal(b.bpm, a.bpm);
    assert.deepEqual(b.notes.map((n) => [n.beat, n.string]), a.notes.map((n) => [n.beat, n.string]));
    b.notes.forEach((n, k) => assert.ok(Math.abs(n.duration - a.notes[k].duration) < 0.001));
    assert.deepEqual(b.sections, a.sections);
  });
}

test('comments: lessonJson puts them after sections, only when there is one; the folder goes back to the same draft', () => {
  const d = {
    ...newDraft(1), id: '11-essai', title: 'Essai', instruction: 'Jouez.', bpm: 60, author: 'Valiha',
    sections: [{ name: 'Tout', startBeat: 0, endBeat: 4 }],
    comments: [{ startBeat: 0, endBeat: 2, text: ' Main gauche plus légère ici. ' }, { startBeat: 1, endBeat: 3, text: 'Écoutez.' }],
    notes: [{ id: 1, string: 1, beat: 2, length: 1 }],
  };
  const meta = JSON.parse(lessonJson(d));
  assert.deepEqual(Object.keys(meta), ['id', 'title', 'instruction', 'tuning', 'bpm', 'sections', 'comments', 'author', 'source', 'licence']);
  assert.deepEqual(meta.comments, [{ startBeat: 0, endBeat: 2, text: 'Main gauche plus légère ici.' }, { startBeat: 1, endBeat: 3, text: 'Écoutez.' }]);
  assert.equal('comments' in JSON.parse(lessonJson({ ...d, comments: [] })), false);
  const bytes = draftToMidi(d, tuning, Midi);
  assert.deepEqual(parseLesson(meta, bytes, tuning, Midi).comments.map((c) => [c.start, c.end]), [[0, 2], [1, 3]]);
  const { draft: back } = lessonToDraft(meta, bytes, tuning, Midi);
  assert.deepEqual(back.comments, meta.comments);
  assert.deepEqual(lessonMeta(back), meta);
  // A version 1 lesson (no field) gives a draft with no comment.
  const { comments, ...old } = meta;
  assert.deepEqual(lessonToDraft(old, bytes, tuning, Midi).draft.comments, []);
});

test('song card and lyrics: lessonJson puts them after comments, only when not empty; the folder goes back to the same draft', () => {
  const d = {
    ...newDraft(1), id: '12-chanson', title: 'Chanson', instruction: 'Jouez.', bpm: 60, author: 'Valiha',
    comments: [{ startBeat: 0, endBeat: 2, text: 'Doux.' }],
    artist: ' Traditionnel ', origin: 'France', recording: '', lyricsSource: 'Paroles traditionnelles, domaine public',
    lyrics: [{ startBeat: 0, text: ' [Do]Frè-re ', translation: '' }, { startBeat: 2, text: 'Jac-ques', translation: ' Jacques ' }],
    notes: [0, 1, 2, 3].map((beat, k) => ({ id: k + 1, string: 1 + k, beat, length: 1 })),
  };
  const meta = JSON.parse(lessonJson(d));
  assert.deepEqual(Object.keys(meta), ['id', 'title', 'instruction', 'tuning', 'bpm', 'sections', 'comments', 'artist', 'origin',
    'lyrics', 'lyricsSource', 'author', 'source', 'licence']);
  assert.equal(meta.artist, 'Traditionnel');
  assert.deepEqual(meta.lyrics, [{ startBeat: 0, text: '[Do]Frè-re' }, { startBeat: 2, text: 'Jac-ques', translation: 'Jacques' }]);
  const bytes = draftToMidi(d, tuning, Midi);
  assert.deepEqual(parseLesson(meta, bytes, tuning, Midi).lyrics.map((l) => l.text), ['Frère', 'Jacques']);
  const { draft: back } = lessonToDraft(meta, bytes, tuning, Midi);
  assert.deepEqual([back.recording, back.lyrics[0].translation], ['', '']);
  assert.deepEqual(lessonMeta(back), meta);
  const plain = lessonMeta({ ...d, artist: ' ', origin: '', lyrics: [], lyricsSource: '' });
  assert.deepEqual(['artist', 'origin', 'recording', 'lyrics', 'lyricsSource'].filter((k) => k in plain), []);
  assert.equal(lessonMeta({ ...d, recording: ' https://example.org/a.ogg ' }).recording, 'https://example.org/a.ogg');
});

test('blocks: the export of a draft with blocks equals the export of its expand; lessonToDraft makes plain notes', () => {
  const d = {
    ...newDraft(1), id: 'appel', title: 'Appel', instruction: 'Jouez.', bpm: 60, beatsPerBar: 3, author: 'Valiha',
    sections: [{ name: 'Tout', startBeat: 0, endBeat: 8 }],
    notes: [{ id: 1, string: 1, beat: 0, length: 1 }],
    motifs: [{ id: 'm-1', name: 'Appel', length: 2, notes: [{ id: 1, string: 4, beat: 0, length: 0.5 }, { id: 2, string: 5, beat: 1, length: 0.5 }] }],
    blocks: [{ id: 1, motif: 'm-1', beat: 2, shift: 0 }, { id: 2, motif: 'm-1', beat: 4, shift: 2 }],
  };
  const x = expand(d, tuning), bytes = draftToMidi(d, tuning, Midi);
  assert.deepEqual(bytes, draftToMidi(x, tuning, Midi));
  assert.equal(lessonJson(d), lessonJson(x));
  assert.deepEqual(parseLesson(lessonMeta(d), bytes, tuning, Midi).notes.map((n) => [n.beat, n.string]),
    [[0, 1], [2, 4], [3, 5], [4, 6], [5, 7]]);
  const back = lessonToDraft(lessonMeta(d), bytes, tuning, Midi).draft;
  assert.deepEqual([back.motifs, back.blocks, back.notes.length], [[], [], 5]);
});

test('crc32 of "123456789" is 0xCBF43926', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zipStore writes local headers, central directory and end record', () => {
  const enc = new TextEncoder();
  const files = [{ name: 'essai/lesson.json', data: enc.encode('{}\n') }, { name: 'essai/song.mid', data: new Uint8Array([1, 2, 3, 4, 5]) }];
  const zip = zipStore(files, new Date(2026, 11, 7, 14, 32, 10));
  const v = new DataView(zip.buffer);
  const u16 = (o) => v.getUint16(o, true), u32 = (o) => v.getUint32(o, true);
  const text = (o, n) => new TextDecoder().decode(zip.subarray(o, o + n));

  // End record: last 22 bytes.
  const end = zip.length - 22;
  assert.equal(u32(end), 0x06054b50);
  assert.equal(u16(end + 8), 2);
  assert.equal(u16(end + 10), 2);
  const cdSize = u32(end + 12), cdOffset = u32(end + 16);
  assert.equal(cdOffset + cdSize, end);

  let local = 0, cd = cdOffset;
  for (const f of files) {
    // Local header.
    assert.equal(u32(local), 0x04034b50);
    assert.equal(u16(local + 8), 0); // store
    assert.equal(u32(local + 14), crc32(f.data));
    assert.equal(u32(local + 18), f.data.length);
    assert.equal(u32(local + 22), f.data.length);
    const n = u16(local + 26);
    assert.equal(text(local + 30, n), f.name);
    assert.deepEqual(zip.subarray(local + 30 + n, local + 30 + n + f.data.length), f.data);
    // Central header.
    assert.equal(u32(cd), 0x02014b50);
    assert.equal(u32(cd + 16), crc32(f.data));
    assert.equal(u32(cd + 24), f.data.length);
    assert.equal(u32(cd + 42), local);
    assert.equal(text(cd + 46, u16(cd + 28)), f.name);
    assert.equal(u16(cd + 12), u16(local + 10)); // same time
    local += 30 + n + f.data.length;
    cd += 46 + u16(cd + 28);
  }
  assert.equal(local, cdOffset);
  assert.equal(u16(10), (14 << 11) | (32 << 5) | 5);
  assert.equal(u16(12), ((2026 - 1980) << 9) | (12 << 5) | 7);
});

test('toBase64 matches Buffer', () => {
  const bytes = new Uint8Array(70000).map((_, k) => (k * 7) % 256);
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'));
});

test('bestKey: the key whose best transposition fits the most notes, then the smaller transposition, then Do', () => {
  const C = [60, 62, 64, 65, 67, 69, 71, 72], G = [67, 69, 71, 72, 74, 76, 78, 79];
  assert.equal(fitCount(G, tuning), 7); // fa♯ 5 has no string in Do.
  assert.equal(fitCount(G, sol), 8);
  assert.equal(bestKey(C, [tuning, sol]), 'valiha-16');
  assert.equal(bestKey(G, [tuning, sol]), 'valiha-16-sol'); // In Do all the notes fit only with a shift of 5 semitones.
  assert.equal(bestKey([60, 64, 67], [tuning, sol]), 'valiha-16'); // No fa, no fa♯: Do.
  assert.equal(bestKey([], [tuning, sol]), 'valiha-16');
  assert.deepEqual(mapNotes(G.map((midi, k) => ({ midi, beat: k, length: 1 })), sol).notes.map((n) => n.string), [5, 6, 7, 8, 9, 10, 11, 12]);
});

test('key Sol: lessonMeta writes the tuning of the draft, song.mid has fa♯, lessonToDraft keeps the key', () => {
  const d = { ...newDraft(1), id: 'sol', title: 'En Sol', instruction: 'Jouez.', bpm: 60, author: 'Valiha', tuning: 'valiha-16-sol',
    notes: [{ id: 1, string: 4, beat: 0, length: 1 }, { id: 2, string: 11, beat: 1, length: 1 }] };
  const meta = lessonMeta(d), bytes = draftToMidi(d, sol, Midi);
  assert.equal(meta.tuning, 'valiha-16-sol');
  assert.deepEqual(readMidi(bytes, Midi).notes.map((n) => n.midi), [66, 78]);
  const back = lessonToDraft(meta, bytes, sol, Midi).draft;
  assert.equal(back.tuning, 'valiha-16-sol');
  assert.deepEqual(back.notes.map((n) => n.string), [4, 11]);
  assert.deepEqual(lessonMeta(back), meta);
});

/* ---------- Layers ---------- */

test('readMidi and mapNotes: the layer of the track; a merge keeps the lowest layer', () => {
  const r = readMidi(song([{ name: 'Palier 3', notes: [[60, 0], [64, 1]] }, { name: 'Palier 2', notes: [[60, 0], [67, 2]] }, { notes: [[72, 3]] }]), Midi);
  assert.deepEqual(r.notes.map((n) => [n.midi, n.layer]), [[60, 3], [64, 3], [60, 2], [67, 2], [72, 1]]);
  const m = mapNotes(r.notes, tuning);
  assert.equal(m.merged, 1);
  assert.deepEqual(m.notes, [
    { string: 1, beat: 0, length: 1, layer: 2 }, { string: 3, beat: 1, length: 1, layer: 3 },
    { string: 5, beat: 2, length: 1, layer: 2 }, { string: 8, beat: 3, length: 1 },
  ]);
  const one = mapNotes([{ midi: 60, beat: 0, length: 1, layer: 3 }, { midi: 60, beat: 0, length: 1, layer: 1 }], tuning);
  assert.deepEqual(one.notes, [{ string: 1, beat: 0, length: 1 }]);
});

test('draftToMidi: one track per layer named "Palier k"; lessonToDraft gives the layers back', () => {
  const d = {
    ...newDraft(1), id: 'paliers', title: 'Paliers', instruction: 'Jouez.', bpm: 60, author: 'Valiha',
    notes: [{ id: 1, string: 1, beat: 2, length: 1 }, { id: 2, string: 9, beat: 2, length: 1, layer: 3 }],
    motifs: [{ id: 'm-1', name: 'M', length: 1, notes: [{ id: 1, string: 5, beat: 0, length: 1, layer: 2 }] }],
    blocks: [{ id: 1, motif: 'm-1', beat: 3, shift: 0 }],
  };
  const bytes = draftToMidi(d, tuning, Midi);
  assert.deepEqual(new Midi(bytes).tracks.map((t) => [t.name, t.notes.length]), [['Palier 1', 1], ['Palier 2', 1], ['Palier 3', 1]]);
  const back = lessonToDraft(lessonMeta(d), bytes, tuning, Midi).draft;
  assert.deepEqual(back.notes.map((n) => [n.string, n.beat, n.layer ?? 1]), [[1, 2, 1], [9, 2, 3], [5, 3, 2]]);
  assert.deepEqual(draftToMidi(back, tuning, Midi), bytes);
});

test('draftToMidi with no layer: one track with no name, as before', () => {
  const d = { ...newDraft(1), bpm: 60, notes: [{ id: 1, string: 1, beat: 2, length: 1 }, { id: 2, string: 3, beat: 3, length: 1 }] };
  const m = new Midi(draftToMidi(d, tuning, Midi));
  assert.deepEqual(m.tracks.map((t) => [t.name, t.notes.length]), [['', 2]]);
  const before = new Midi();
  before.header.setTempo(60);
  before.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
  before.header.update();
  const t = before.addTrack();
  for (const [midi, beat] of [[60, 2], [64, 3]]) t.addNote({ midi, ticks: beat * 480, durationTicks: 480, velocity: 0.8 });
  assert.deepEqual(draftToMidi(d, tuning, Midi), before.toArray());
});
