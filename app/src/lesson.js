// Lesson loading: lesson.json plus song.mid, mapped to the strings of a tuning.
import { buildTuning, stringForMidi } from './tuning.js';
import { t } from './i18n.js';
import { alignLyrics } from './lyrics.js';

const DEFAULT_BPM = 120;
export const COMMENT_MAX = 200; // Characters of a comment (FORMAT.md 1.1).
export const COMMENTS_KEY = 'valiha.comments.v1'; // Comments of the learner: { [lessonId]: [{ start, end, text }] }.
export const CREDIT_MAX = 80; // Characters of `artist` and `origin` (FORMAT.md 1.5).
export const VERSIONS_KEY = 'valiha.versions.v1'; // Version of the learner: { [lessonId]: { all: n, '<section index>': n } }.

// The layer of the notes of a song.mid track (FORMAT.md 1.3): 2 or 3 for a track named "Palier 2" or "Palier 3", else 1.
export const trackLayer = (name) => Number(/^palier\s*([23])$/i.exec(String(name ?? '').trim())?.[1] ?? 1);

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
    const layer = trackLayer(track.name);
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
        layer,
      });
    }
  }
  notes.sort((a, b) => a.time - b.time || a.string - b.string);
  notes.forEach((n, id) => { n.id = id; });

  const end = Math.max(0, ...notes.map((n) => n.time + n.duration));
  const duration = end + 1;
  return {
    id: meta.id,
    title: meta.title,
    instruction: meta.instruction,
    bpm,
    tuning: tuning.id, // The id of the reference tuning that gave the strings.
    beat: 60 / bpm, // Seconds per beat at the base tempo.
    beatsPerBar: header.timeSignatures[0]?.timeSignature[0] ?? 4,
    duration,
    notes,
    sections: (meta.sections ?? []).map((s) => ({
      name: s.name,
      start: beatTime(s.startBeat),
      end: beatTime(s.endBeat),
    })),
    comments: readComments(meta.comments, beatTime, duration),
    artist: str(meta.artist, CREDIT_MAX),
    origin: str(meta.origin, CREDIT_MAX),
    recording: /^https:\/\/\S+$/.test(str(meta.recording) ?? '') ? meta.recording.trim() : null,
    lyricsSource: str(meta.lyricsSource),
    source: str(meta.source), licence: str(meta.licence), // The song card.
    lyrics: alignLyrics(meta.lyrics, notes, beatTime, duration), // On the onsets of layer 1.
    unplayable: [...unplayable].sort((a, b) => a - b),
  };
}

// A string of lesson.json, trimmed: null when it is not a string, is empty or has more than `max` characters.
const str = (v, max = Infinity) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : null;
};

// The comments of lesson.json (beats) as [{ start, end, text }] in seconds, sorted by start. beatTime: beats to
// seconds. An entry with no text, a text over COMMENT_MAX characters, start not before end, a negative start or an end
// after `duration` is skipped: a comment never stops a lesson.
export function readComments(list, beatTime, duration) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((c) => {
    const text = typeof c?.text === 'string' ? c.text.trim() : '';
    if (!text || text.length > COMMENT_MAX || !Number.isFinite(c.startBeat) || !Number.isFinite(c.endBeat)) return [];
    if (c.startBeat < 0 || c.startBeat >= c.endBeat) return [];
    const start = beatTime(c.startBeat), end = beatTime(c.endBeat);
    return end <= duration + 1e-6 ? [{ start, end, text }] : [];
  }).sort((a, b) => a.start - b.start);
}

// The comment to show at song time t: the one with the latest start among those that hold t (start <= t < end).
// list: [{ start, end, text }] in start order. Returns null when no comment holds t.
export function commentAt(list, t) {
  let found = null;
  for (const c of list) if (c.start <= t + 1e-9 && t < c.end) found = c;
  return found;
}

// Comments of the learner (key COMMENTS_KEY). Never throws: a bad entry or no storage gives {} or skips the entry.
export function loadComments(storage) {
  const out = {};
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(COMMENTS_KEY));
    for (const [id, list] of Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})) {
      const ok = (Array.isArray(list) ? list : []).filter((c) => typeof c?.text === 'string' && c.text.trim()
        && c.text.length <= COMMENT_MAX && Number.isFinite(c.start) && Number.isFinite(c.end) && c.start >= 0 && c.start < c.end)
        .map((c) => ({ start: c.start, end: c.end, text: c.text }))
        .sort((a, b) => a.start - b.start);
      if (ok.length) out[id] = ok;
    }
  } catch { /* No storage or bad JSON: no comment. */ }
  return out;
}

// Returns false when the storage refuses the write.
export function saveComments(all, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(COMMENTS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/* ---------- Versions ---------- */
// A version plays the notes of its layer and of the layers below. The other notes are ghost notes.

// Song seconds of the lead-in before a range that starts at `start`: whole bars, at least `bars` (the count-in), and
// at least `fall` song seconds before the first note (`first`: its time, or null with no note), so that it comes
// from the far end of the lanes.
export function leadIn(lesson, start, first, fall, bars = 0) {
  const bar = lesson.beat * lesson.beatsPerBar, need = first == null ? 0 : fall - (first - start);
  return bar * Math.max(Math.ceil(need / bar - 1e-9), bars);
}

// The layers of the notes, sorted. A note with no layer is in layer 1. No note gives [1].
export function layersOf(notes) {
  const set = new Set(notes.map((n) => n.layer ?? 1));
  return set.size ? [...set].sort((a, b) => a - b) : [1];
}

// The names of the versions of a lesson with `count` layers. One layer: no choice.
export const versionNames = (count) => (count >= 3 ? [t('Simple'), t('Enrichie'), t('Complète')] : count === 2 ? [t('Simple'), t('Complète')] : []);

// version: 1 to layersOf(notes).length (other values go to the nearest one). Version k plays the notes of the k-th
// layer present and of the layers below. Returns { played, ghosts }: the same note objects, in the same order.
export function splitVersion(notes, version) {
  const layers = layersOf(notes);
  const top = layers[Math.min(layers.length, Math.max(1, Math.trunc(version) || 1)) - 1];
  const played = [], ghosts = [];
  for (const n of notes) ((n.layer ?? 1) <= top ? played : ghosts).push(n);
  return { played, ghosts };
}

// Versions of the learner (key VERSIONS_KEY). Never throws: a bad entry or no storage gives {} or skips the entry.
// A value is an integer from 1 to 3; a key is 'all' (whole lesson and free range) or a section index.
export function loadVersions(storage) {
  const out = {};
  const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(VERSIONS_KEY));
    for (const [id, e] of Object.entries(isObject(v) ? v : {})) {
      const ok = Object.entries(isObject(e) ? e : {})
        .filter(([k, n]) => (k === 'all' || /^\d+$/.test(k)) && Number.isInteger(n) && n >= 1 && n <= 3);
      if (ok.length) out[id] = Object.fromEntries(ok);
    }
  } catch { /* No storage or bad JSON: no version. */ }
  return out;
}

// Returns false when the storage refuses the write.
export function saveVersions(all, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(VERSIONS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

// The version for the range `sel`: -1 (whole lesson), a section index, or 'custom' (free range).
// A section: its own version, else the version of the whole lesson, else 1.
export function versionFor(all, lessonId, sel) {
  const e = all?.[lessonId];
  return (Number.isInteger(sel) && sel >= 0 ? e?.[sel] : undefined) ?? e?.all ?? 1;
}

// Places the notes of a lesson (read with its reference tuning) on the valiha of the learner.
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

// tuning: the reference tuning, or a function that gives it from the field `tuning` of lesson.json.
export async function loadLesson(base, id, tuning) {
  const dir = `${base}/lessons/${id}`;
  const [meta, bytes] = await Promise.all([
    get(`${dir}/lesson.json`, 'json'),
    get(`${dir}/song.mid`, 'arrayBuffer'),
  ]);
  return parseLesson(meta, bytes, typeof tuning === 'function' ? tuning(meta.tuning) : tuning);
}

// The number of a lesson on its disc label, in roman numerals (1 to 399).
const ROMAN = [['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
export function roman(n) {
  let s = '';
  for (const [r, v] of ROMAN) for (; n >= v; n -= v) s += r;
  return s;
}
