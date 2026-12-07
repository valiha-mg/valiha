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
