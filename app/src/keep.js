// "Garder ce que je viens de jouer": the free play heard on the microphone becomes a studio draft, with its sound.
// Pure: no browser API. app.js keeps the buffer while the microphone is on, takes.js stores the sound.
import { newDraft, snap, clean, MIN_LENGTH } from './studio-model.js';
import { nearestString } from './studio-midi.js';
import { t, lang } from './i18n.js';

export const KEEP_S = 180; // s. The last 3 minutes of the microphone stay in memory (5.8 MB at 16 kHz, Int16).
export const RATE = 16000; // Hz. Sample rate of the kept sound.
export const MIN_NOTES = 4; // The button "Garder ce que je viens de jouer" shows from this many notes.
const BPM = 60; // Tempo of the draft: one beat is one second of play.
export const START = 2; // Beat of the first note.
const LENGTH = 0.5; // Beats. Length of a note, shorter when the same string sounds again before its end.
const BEFORE = 1, AFTER = 2; // s. Sound kept before the first note and after the last note.

// The string of `reference` (valiha-16, or valiha-16-sol for a valiha in Sol) for string i of the valiha of the
// learner: the same index with 16 strings, else the nearest string by pitch.
export const refString = (tuning, reference, i) => (tuning.strings.length === reference.strings.length
  ? i : nearestString(reference, tuning.strings[i].pitch ?? tuning.strings[i].midi));

// Returns push(block): Int16Array at RATE, from Float32Array blocks at `rate` (rate >= RATE). Each output sample is
// the average of the input samples in its time span; the spans go on across the blocks, so there is no drift.
export function createDownsampler(rate) {
  const step = rate / RATE;
  let n = 0, out = 0, sum = 0, count = 0; // n: input samples seen; out: the output sample in progress.
  return (block) => {
    const res = [];
    for (const x of block) {
      const k = Math.floor(n++ / step);
      if (k > out && count) { res.push(sum / count); sum = count = 0; }
      out = k;
      sum += x;
      count++;
    }
    return Int16Array.from(res, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
  };
}

// The buffer of the microphone: the sound at RATE in a ring of KEEP_S seconds, and the strings heard
// [{ string, ms }] (ms from the first sample pushed). Notes older than the ring go.
export function createKeep(rate, seconds = KEEP_S) {
  const ring = new Int16Array(seconds * RATE), down = createDownsampler(rate), notes = [];
  let written = 0, start = null; // written: samples at RATE since the start. start: stream index of the first sample.
  return {
    notes,
    get written() { return written; },
    push(block, first) {
      start ??= first;
      for (const v of down(block)) ring[written++ % ring.length] = v;
      const old = ((written - ring.length) / RATE) * 1000;
      while (notes.length && notes[0].ms < old) notes.shift();
    },
    // string: a string of the reference tuning. index: the attack, a sample index of the stream at `rate`.
    note(string, index) { if (start !== null) notes.push({ string, ms: ((index - start) / rate) * 1000 }); },
    clear() { notes.length = 0; },
    // The sound around the notes: { samples: Int16Array, startBeat }.
    clip() {
      const ms = notes.map((e) => e.ms), w = trimWindow(Math.min(...ms), Math.max(...ms), written, ring.length);
      const samples = new Int16Array(w.to - w.from);
      for (let k = 0; k < samples.length; k++) samples[k] = ring[(w.from + k) % ring.length];
      return { samples, startBeat: w.startBeat };
    },
  };
}

// Samples [from, to) of the stream at RATE: BEFORE s before the first note to AFTER s after the last one, inside
// the buffer (the last `size` of `written` samples). startBeat: the beat of sample `from` (1 when the full second
// exists).
export function trimWindow(firstMs, lastMs, written, size) {
  const at = (ms) => Math.round((ms * RATE) / 1000);
  const from = Math.max(0, written - size, at(firstMs - BEFORE * 1000));
  const to = Math.max(from, Math.min(written, at(lastMs + AFTER * 1000)));
  return { from, to, startBeat: clean(START - (firstMs / 1000 - from / RATE)) };
}

// Notes of the draft from the strings heard [{ string, ms }]: the first note at beat START, then one beat per second,
// rounded to one tick. A string heard twice at one beat (two strings of the valiha on one string of the reference) is
// one note.
export function keepNotes(events) {
  const list = [...events].sort((a, b) => a.ms - b.ms), notes = [];
  for (const e of list) {
    const beat = snap(START + (e.ms - list[0].ms) / 1000, 0);
    if (!notes.some((n) => n.string === e.string && n.beat === beat)) notes.push({ id: notes.length + 1, string: e.string, beat, length: LENGTH });
  }
  for (const n of notes) {
    const next = notes.find((m) => m.string === n.string && m.beat > n.beat);
    if (next) n.length = Math.max(MIN_LENGTH, Math.min(LENGTH, snap(next.beat - n.beat, 0)));
  }
  return notes;
}

// { date: "9 déc.", time: "21 h 30" } of d in the interface language, local time.
export const when = (d) => ({
  date: d.toLocaleDateString(lang, { day: 'numeric', month: 'short' }),
  time: lang === 'fr' ? `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}` : d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' }),
});
// "Jeu libre du 9 déc. à 21 h 30" ("Free play on Dec 9 at 9:30 PM" in English), local time.
export const keepTitle = (d) => t('Jeu libre du {date} à {time}', when(d));

// The new draft. drafts: the drafts of the studio; the author comes from the most recent one. tuning: the id of the
// reference tuning of the strings of the notes (the one given to refString).
export function freeDraft(notes, drafts, date = new Date(), tuning = 'valiha-16') {
  const last = [...drafts].sort((a, b) => String(b.updated).localeCompare(String(a.updated)))[0];
  return { ...newDraft(date.getTime()), title: keepTitle(date), bpm: BPM, tuning, author: last?.author ?? '', source: t('Jeu libre'), notes };
}
