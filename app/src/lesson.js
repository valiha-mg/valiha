// Lesson loading: lesson.json plus song.mid, mapped to the strings of a tuning.
import { buildTuning, stringForMidi } from './tuning.js';

const DEFAULT_BPM = 120;

// bytes: ArrayBuffer or Uint8Array of a standard MIDI file.
export function parseLesson(meta, bytes, tuning, MidiClass = globalThis.Midi) {
  const midi = new MidiClass(bytes);
  const { header } = midi;
  // The file stores microseconds per beat, so 66 bpm reads back as 66.000066.
  const bpm = Math.round((header.tempos[0]?.bpm ?? DEFAULT_BPM) * 1000) / 1000;
  const beatTime = (beat) => header.ticksToSeconds(beat * header.ppq);

  const notes = [];
  const unplayable = new Set();
  for (const track of midi.tracks) {
    for (const n of track.notes) {
      const string = stringForMidi(tuning, n.midi);
      if (string < 0) {
        unplayable.add(n.midi);
        continue;
      }
      notes.push({
        time: n.time,
        beat: n.ticks / header.ppq,
        midi: n.midi,
        string,
        hand: tuning.strings[string].hand,
        duration: n.duration,
      });
    }
  }
  notes.sort((a, b) => a.time - b.time || a.string - b.string);
  notes.forEach((n, id) => { n.id = id; });

  const end = Math.max(0, ...notes.map((n) => n.time + n.duration));
  return {
    id: meta.id,
    title: meta.title,
    instruction: meta.instruction,
    bpm,
    beat: 60 / bpm, // Seconds per beat at the base tempo.
    beatsPerBar: header.timeSignatures[0]?.timeSignature[0] ?? 4,
    duration: end + 1,
    notes,
    sections: (meta.sections ?? []).map((s) => ({
      name: s.name,
      start: beatTime(s.startBeat),
      end: beatTime(s.endBeat),
    })),
    unplayable: [...unplayable].sort((a, b) => a - b),
  };
}

// Places the notes of a lesson (read with the reference tuning valiha-16) on the valiha of the learner.
// A lesson is a list of strings: string k stays string k when the valiha has it. Else the note goes to the string
// with the same note name, the nearest one below, else the nearest one above; with no such string it is removed.
// A note that lands on a string that already has a note at the same time is removed too.
// Returns { notes, moved, removed }. notes: new objects, hand from the valiha, sorted by time then string, new id.
export function fitNotes(notes, tuning) {
  const S = tuning.strings, seen = new Set(), out = [];
  let moved = 0, removed = 0;
  for (const note of notes) {
    let s = S[note.string];
    if (!s) {
      const same = S.filter((x) => x.midi % 12 === note.midi % 12);
      const below = same.filter((x) => x.midi <= note.midi), above = same.filter((x) => x.midi > note.midi);
      s = below.length ? below.reduce((a, b) => (b.midi > a.midi ? b : a)) : above.reduce((a, b) => (b.midi < a.midi ? b : a), above[0]);
    }
    const key = `${s?.index}@${note.time}`;
    if (!s || seen.has(key)) { removed++; continue; }
    seen.add(key);
    if (s.index !== note.string) moved++;
    out.push({ ...note, string: s.index, hand: s.hand });
  }
  out.sort((a, b) => a.time - b.time || a.string - b.string);
  out.forEach((n, id) => { n.id = id; });
  return { notes: out, moved, removed };
}

async function get(url, type) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res[type]();
}

export async function loadPath(base) {
  return (await get(`${base}/lessons/index.json`, 'json')).path;
}

export async function loadTuning(base, id) {
  return buildTuning(await get(`${base}/tunings/${id}.json`, 'json'));
}

export async function loadLesson(base, id, tuning) {
  const dir = `${base}/lessons/${id}`;
  const [meta, bytes] = await Promise.all([
    get(`${dir}/lesson.json`, 'json'),
    get(`${dir}/song.mid`, 'arrayBuffer'),
  ]);
  return parseLesson(meta, bytes, tuning);
}

// The number of a lesson on its sleeve, in roman numerals (1 to 399).
const ROMAN = [['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
export function roman(n) {
  let s = '';
  for (const [r, v] of ROMAN) for (; n >= v; n -= v) s += r;
  return s;
}

// The short title on the edge of a sleeve: the title before its first comma, then whole words up to `max`
// characters. A small word does not stay at the end. A first word longer than `max` stays (CSS cuts it).
const SMALL = new Set(['à', 'au', 'aux', 'de', 'des', 'du', 'en', 'et', 'la', 'le', 'les', 'un', 'une']);
export function shortTitle(title, max) {
  const words = title.split(',')[0].trim().split(/\s+/);
  while (words.length > 1 && (words.join(' ').length > max || SMALL.has(words.at(-1).toLowerCase()))) words.pop();
  return words.join(' ');
}
