// The library (../valiha-library) is the source of the lessons and tunings.
// app/ keeps a byte-equal copy (npm run sync). Skipped when the library is not cloned.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildTuning } from '../app/src/tuning.js';
import { parseLesson } from '../app/src/lesson.js';

// app/vendor/package.json marks the UMD file as CommonJS.
const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');

const LIBRARY = new URL('../../valiha-library/', import.meta.url);
const APP = new URL('../app/', import.meta.url);
const skip = !fs.existsSync(LIBRARY) && 'no ../valiha-library folder';

const files = (root, dir) => fs.readdirSync(new URL(dir, root), { recursive: true })
  .filter((f) => fs.statSync(new URL(`${dir}/${f}`, root)).isFile()).sort();
const lib = (path) => fs.readFileSync(new URL(path, LIBRARY));

for (const dir of ['lessons', 'tunings']) {
  test(`app/${dir} is a byte-equal copy of the library (npm run sync)`, { skip }, () => {
    const list = files(LIBRARY, dir);
    assert.deepEqual(files(APP, dir), list);
    for (const f of list) assert.ok(lib(`${dir}/${f}`).equals(fs.readFileSync(new URL(`${dir}/${f}`, APP))), `${dir}/${f}`);
  });
}

test('every lesson of the library path follows FORMAT.md', { skip }, () => {
  const { path } = JSON.parse(lib('lessons/index.json'));
  assert.ok(path.length > 0);
  for (const id of path) {
    const meta = JSON.parse(lib(`lessons/${id}/lesson.json`));
    const tuning = buildTuning(JSON.parse(lib(`tunings/${meta.tuning}.json`)));
    const l = parseLesson(meta, lib(`lessons/${id}/song.mid`), tuning, Midi);
    assert.equal(l.id, id);
    assert.ok(l.notes.length > 0, id);
    assert.deepEqual(l.unplayable, [], id);
    assert.equal(l.bpm, meta.bpm, id);
    for (const key of ['title', 'instruction', 'author', 'source', 'licence']) assert.ok(meta[key], `${id}: ${key}`);
    for (const s of l.sections) assert.ok(s.start >= 0 && s.start < s.end && s.end <= l.duration, `${id}: ${s.name}`);
    checkSong(id, meta, l);
  }
});

// Format 1.5: the song card and the lyrics. parseLesson skips a bad value; here a bad value fails.
const sized = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max;
function checkSong(id, meta, l) {
  for (const key of ['artist', 'origin']) if (key in meta) assert.ok(sized(meta[key], 80), `${id}: ${key}`);
  if ('recording' in meta) assert.match(meta.recording, /^https:\/\/\S+$/, `${id}: recording`);
  if (!('lyrics' in meta)) return assert.ok(!('lyricsSource' in meta), `${id}: lyricsSource with no lyrics`);
  assert.ok(sized(meta.lyricsSource, Infinity), `${id}: lyricsSource`);
  assert.ok(Array.isArray(meta.lyrics) && meta.lyrics.length > 0, `${id}: lyrics`);
  meta.lyrics.forEach((line, i) => {
    assert.ok(Number.isFinite(line.startBeat) && line.startBeat >= 0, `${id}: lyrics[${i}].startBeat`);
    if (i) assert.ok(line.startBeat > meta.lyrics[i - 1].startBeat, `${id}: lyrics[${i}] not sorted`);
    assert.ok(sized(line.text, 300), `${id}: lyrics[${i}].text`);
    if ('translation' in line) assert.ok(sized(line.translation, 300), `${id}: lyrics[${i}].translation`);
  });
  assert.equal(l.lyrics.length, meta.lyrics.length, `${id}: a lyrics line is out of the song or has no syllable`);
  for (const line of l.lyrics) {
    for (const s of line.syllables) assert.ok(s.start != null, `${id}: "${s.text}" in "${line.text}" has no note`);
  }
}
