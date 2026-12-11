// Studio files: read a MIDI file for import, map its notes to strings, write song.mid, lesson.json and a zip. Pure, no DOM.
import { noteLabel, stringForMidi } from './tuning.js';
import { t } from './i18n.js';
import { layersOf, trackLayer } from './lesson.js';
import { MIN_LENGTH, BPM_MIN, BPM_MAX, clean, newDraft, expand } from './studio-model.js';

const BARS = [2, 3, 4, 6];

// bytes: ArrayBuffer or Uint8Array. Throws on a file that is not a MIDI file.
// Returns { bpm, beatsPerBar, tempoCount, tracks: [{ index, name, channel, drum, count }],
// notes: [{ track, midi, beat, length, layer }] }. layer: see trackLayer.
export function readMidi(bytes, MidiClass = globalThis.Midi) {
  const midi = new MidiClass(bytes);
  const { header } = midi, ppq = header.ppq;
  const ts = header.timeSignatures[0]?.timeSignature;
  const bar = ts ? (ts[0] * 4) / ts[1] : 4;
  const tracks = [], notes = [];
  midi.tracks.forEach((tr, index) => {
    if (!tr.notes.length) return;
    const layer = trackLayer(tr.name);
    tracks.push({ index, name: tr.name.trim() || t('Piste {n}', { n: tracks.length + 1 }), channel: tr.channel,
      drum: tr.channel === 9 || Boolean(tr.instrument?.percussion), count: tr.notes.length });
    for (const n of tr.notes) notes.push({ track: index, midi: n.midi, beat: n.ticks / ppq, length: n.durationTicks / ppq, layer });
  });
  const bpm = Math.round(header.tempos[0]?.bpm ?? 120);
  return {
    bpm: Math.min(BPM_MAX, Math.max(BPM_MIN, bpm)),
    beatsPerBar: BARS.includes(bar) ? bar : 4,
    tempoCount: header.tempos.length,
    tracks,
    notes,
  };
}

// Number of notes (MIDI numbers) that find a string after a transposition of `shift` semitones.
export function fitCount(midis, tuning, shift = 0) {
  const has = new Set(tuning.strings.map((s) => s.midi));
  return midis.filter((m) => has.has(m + shift)).length;
}

// Transposition in semitones (-24 to 24) that gives a string to the most notes.
// Tie: the smallest shift, then the upward shift.
export function bestShift(midis, tuning) {
  let best = 0, top = -1;
  for (let s = -24; s <= 24; s++) {
    const n = fitCount(midis, tuning, s);
    if (n > top || (n === top && Math.abs(s) <= Math.abs(best))) { best = s; top = n; }
  }
  return best;
}

// The tuning id of the key (Do or Sol) for an imported file: the tuning whose best transposition gives a string to the
// most notes, then the smaller transposition, then the first tuning. A tune in sol major (fa♯, no fa) gives Sol with no
// transposition; in Do it needs 5 semitones.
export function bestKey(midis, tunings) {
  let best = null;
  for (const t of tunings) {
    const shift = bestShift(midis, t), fit = fitCount(midis, t, shift);
    if (!best || fit > best.fit || (fit === best.fit && Math.abs(shift) < Math.abs(best.shift))) best = { id: t.id, shift, fit };
  }
  return best.id;
}

// The string with the nearest note. Tie: the lower string.
export function nearestString(tuning, midi) {
  let best = tuning.strings[0];
  for (const s of tuning.strings) {
    const d = Math.abs(s.midi - midi), b = Math.abs(best.midi - midi);
    if (d < b || (d === b && s.midi < best.midi)) best = s;
  }
  return best.index;
}

// notes: [{ midi, beat, length, layer? }]. grid: beats (0 = no alignment).
// fixes[midi after shift] = 'drop' | string index: what to do with a note that has no string (default: drop).
// Notes on the same string at the same beat merge into one (the longest length and the lowest layer stay).
// Returns { notes: [{ string, beat, length, layer? }] (layer only when 2 or 3), unplayable: [{ midi, name, count, nearest }], merged }.
export function mapNotes(notes, tuning, shift = 0, grid = 0, fixes = {}) {
  const q = (x) => (grid > 0 ? Math.round(x / grid) * grid : x);
  const min = grid > 0 ? grid : MIN_LENGTH;
  const missing = new Map(), out = new Map();
  let merged = 0;
  for (const n of notes) {
    const m = n.midi + shift;
    let string = stringForMidi(tuning, m);
    if (string < 0) {
      missing.set(m, (missing.get(m) ?? 0) + 1);
      if (typeof fixes[m] !== 'number') continue;
      string = fixes[m];
    }
    const beat = clean(q(n.beat)), length = clean(Math.max(min, q(n.length)));
    const key = `${string}|${beat}`, old = out.get(key), layer = n.layer === 2 || n.layer === 3 ? n.layer : 1;
    if (!old) out.set(key, { string, beat, length, ...(layer > 1 ? { layer } : {}) });
    else {
      merged++;
      old.length = Math.max(old.length, length);
      if (layer < (old.layer ?? 1)) { if (layer > 1) old.layer = layer; else delete old.layer; }
    }
  }
  return {
    notes: [...out.values()].sort((a, b) => a.beat - b.beat || a.string - b.string),
    unplayable: [...missing].sort((a, b) => a[0] - b[0])
      .map(([midi, count]) => ({ midi, name: noteLabel(midi), count, nearest: nearestString(tuning, midi) })),
    merged,
  };
}

/* ---------- Lesson folder ---------- */

// song.mid of a draft: one tempo, the time signature, the blocks as plain notes (expand). All the notes in layer 1: one
// track with no name. Else one track per layer present, named "Palier 1", "Palier 2", "Palier 3" (FORMAT.md 1.3).
// Returns a Uint8Array.
export function draftToMidi(d, tuning, MidiClass = globalThis.Midi) {
  const midi = new MidiClass(), { header } = midi;
  header.setTempo(d.bpm);
  header.timeSignatures.push({ ticks: 0, timeSignature: [d.beatsPerBar, 4] });
  header.update();
  const notes = expand(d, tuning).notes.sort((a, b) => a.beat - b.beat || a.string - b.string), layers = layersOf(notes);
  for (const layer of layers) {
    const track = midi.addTrack();
    if (layers.some((l) => l > 1)) track.name = `Palier ${layer}`;
    for (const n of notes.filter((x) => (x.layer ?? 1) === layer)) track.addNote({
      midi: tuning.strings[n.string].midi,
      ticks: Math.round(n.beat * header.ppq),
      durationTicks: Math.round(n.length * header.ppq),
      velocity: 0.8,
    });
  }
  return midi.toArray();
}

// lesson.json object, keys in the order of FORMAT.md. `comments` only when the draft has one or more (format 1.1),
// `group` only when the draft has one (format 1.4: kept from an imported lesson, the studio has no field for it).
// `artist`, `origin`, `recording`, `lyrics` and `lyricsSource` (format 1.5) only when not empty; `translation` of a
// line only when not empty.
export function lessonMeta(d) {
  const group = (d.group ?? '').trim(), comments = (d.comments ?? []).map((c) => ({ startBeat: c.startBeat, endBeat: c.endBeat, text: c.text.trim() }));
  const lyrics = (d.lyrics ?? []).map((l) => {
    const translation = (l.translation ?? '').trim();
    return { startBeat: l.startBeat, text: l.text.trim(), ...(translation ? { translation } : {}) };
  });
  const song = {};
  for (const k of ['artist', 'origin', 'recording', 'lyrics', 'lyricsSource']) {
    const v = k === 'lyrics' ? lyrics : (d[k] ?? '').trim();
    if (v.length) song[k] = v;
  }
  return {
    id: d.id,
    title: d.title.trim(),
    instruction: d.instruction.trim(),
    tuning: d.tuning,
    bpm: d.bpm,
    ...(group ? { group } : {}),
    sections: d.sections.map((s) => ({ name: s.name.trim(), startBeat: s.startBeat, endBeat: s.endBeat })),
    ...(comments.length ? { comments } : {}),
    ...song,
    author: d.author.trim(),
    source: d.source.trim(),
    licence: d.licence,
  };
}

export const lessonJson = (d) => `${JSON.stringify(lessonMeta(d), null, 2)}\n`;

// A lesson folder (lesson.json object and song.mid bytes) as a new draft. tuning: the tuning of meta.tuning (the
// draft takes its id). Returns { draft, dropped }: dropped counts the notes with no string.
export function lessonToDraft(meta, bytes, tuning, MidiClass = globalThis.Midi, now = Date.now()) {
  const m = readMidi(bytes, MidiClass);
  const { notes, unplayable } = mapNotes(m.notes, tuning);
  const text = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
  const base = newDraft(now);
  return {
    draft: {
      ...base,
      id: text(meta.id), title: text(meta.title), instruction: text(meta.instruction),
      bpm: Number.isFinite(meta.bpm) ? Math.round(meta.bpm) : m.bpm,
      beatsPerBar: m.beatsPerBar, tuning: tuning.id,
      author: text(meta.author), source: text(meta.source, base.source), group: text(meta.group),
      sections: (Array.isArray(meta.sections) ? meta.sections : [])
        .map((s) => ({ name: text(s.name), startBeat: Number(s.startBeat) || 0, endBeat: Number(s.endBeat) || 0 })),
      comments: (Array.isArray(meta.comments) ? meta.comments : [])
        .map((c) => ({ startBeat: Number(c?.startBeat) || 0, endBeat: Number(c?.endBeat) || 0, text: text(c?.text) }))
        .sort((a, b) => a.startBeat - b.startBeat),
      artist: text(meta.artist), origin: text(meta.origin), recording: text(meta.recording), lyricsSource: text(meta.lyricsSource),
      lyrics: (Array.isArray(meta.lyrics) ? meta.lyrics : [])
        .map((l) => ({ startBeat: Number(l?.startBeat) || 0, text: text(l?.text), translation: text(l?.translation) }))
        .sort((a, b) => a.startBeat - b.startBeat),
      notes: notes.map((n, k) => ({ id: k + 1, ...n })),
    },
    dropped: unplayable.reduce((sum, u) => sum + u.count, 0),
  };
}

/* ---------- Zip (store method, no compression) ---------- */

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(bytes) {
  let c = ~0;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

// files: [{ name, data: Uint8Array }]. Names are UTF-8 paths with "/". Returns the zip as a Uint8Array.
export function zipStore(files, date = new Date()) {
  const enc = new TextEncoder();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  // Fields shared by the local header (at 4) and the central header (at 6).
  const common = (v, o, crc, size, nameLen) => {
    v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); // version, UTF-8 names, store
    v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true); v.setUint32(o + 10, crc, true);
    v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, nameLen, true);
  };
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    common(local, 4, crc, f.data.length, name.length);
    parts.push(new Uint8Array(local.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    common(c, 6, crc, f.data.length, name.length);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
