// Lyrics of a lesson (FORMAT.md 1.5): parse a line and align its syllables on the onsets of layer 1. Pure, no DOM.
import { CHORD } from './score.js';

export const LYRIC_MAX = 300, CHORD_MAX = 12; // Characters of a line text (after trim), of a chord.

// One part of a word: a chord `[X]`, a separator `--` or `-`, or text (a lone bracket is text).
const PART = new RegExp(`\\[([^\\]]{1,${CHORD_MAX}})\\]|(--?)|([^[\\]-]+|[[\\]])`, 'g');
const OPENING = /^[«(“‘¡¿]+$/u; // Punctuation that goes with the syllable after it.
const EPS = 1e-6;

// Parse one line. Returns [{ text, chord, space, extend }]:
// text: the shown text ('' for `_`), chord: string or null, space: true when a space comes before
// the syllable on screen (false for the first syllable of the line and inside a word),
// extend: true for `_`.
// A word with no letter and no digit (the French "?" after a space) joins the syllable before it with its space.
// An opening mark ("«", "(") or a mark at the start of the line joins the syllable after it. A chord goes on the next syllable that starts.
export function parseLine(text) {
  const out = [];
  let chord = null, prefix = '';
  for (const word of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
    const parts = [...word.matchAll(PART)];
    const bare = parts.map((p) => p[3] ?? '').join('');
    if (bare === '_' || (bare && !/[\p{L}\p{N}]/u.test(bare))) {
      for (const p of parts) if (p[1] !== undefined) chord = p[1];
      if (bare === '_') out.push({ text: '', chord: null, space: out.length > 0, extend: true });
      else {
        const last = out.findLast((s) => !s.extend);
        if (last && !OPENING.test(bare)) last.text += ` ${bare}`; else prefix += `${bare} `;
      }
      continue;
    }
    let syl = null, first = true; // syl: the current syllable of the word, null after a separator.
    for (const [, c, sep, txt] of parts) {
      if (c !== undefined) chord = c;
      else if (sep) {
        if (sep === '--' && syl) syl.text += '-';
        syl = null;
      } else if (syl) syl.text += txt;
      else {
        syl = { text: prefix + txt, chord, space: first && out.length > 0, extend: false };
        out.push(syl);
        prefix = '';
        chord = null;
        first = false;
      }
    }
  }
  return out;
}

// The onsets of layer 1: the start time of each group of notes within CHORD of its first note, sorted.
function onsetsOf(notes) {
  const times = notes.filter((n) => (n.layer ?? 1) === 1).map((n) => n.time).sort((a, b) => a - b);
  const out = [];
  for (const t of times) if (!out.length || t - out.at(-1) > CHORD + EPS) out.push(t);
  return out;
}

const trimmed = (v) => (typeof v === 'string' ? v.trim() : '');

// lines: lesson.json lyrics ([{ startBeat, text, translation? }]), bad entries skipped (never throws).
// notes: the notes of parseLesson (time in seconds at base tempo, layer). beatTime(beat) -> seconds.
// duration: seconds. Returns [{ start, end, text, translation, syllables: [{ text, chord, space, start, end }] }]
// sorted by start. Times in seconds at the base tempo. A syllable: start = its onset, end = the onset after its
// last `_` (or the line end). `_` tokens are merged into the syllable before them, not returned.
// Line end = start of the next line, or duration. Line text: the shown text of its syllables.
// Skipped: a start not finite, negative or not before `duration`, a second line with the same start, a text out of
// 1 to LYRIC_MAX characters or with no syllable. A bad translation gives null.
// A syllable with no onset left in its line has start and end null.
export function alignLyrics(lines, notes, beatTime, duration) {
  if (!Array.isArray(lines)) return [];
  const seen = new Set();
  const ok = lines.flatMap((l) => {
    const text = trimmed(l?.text), tr = trimmed(l?.translation);
    if (!Number.isFinite(l?.startBeat) || l.startBeat < 0 || seen.has(l.startBeat)) return [];
    if (!text || text.length > LYRIC_MAX) return [];
    const start = beatTime(l.startBeat), tokens = parseLine(text);
    if (!(start < duration) || !tokens.some((s) => !s.extend)) return [];
    seen.add(l.startBeat);
    return [{ start, tokens, translation: tr && tr.length <= LYRIC_MAX ? tr : null }];
  }).sort((a, b) => a.start - b.start);

  const onsets = onsetsOf(notes ?? []);
  return ok.map((l, i) => {
    const end = ok[i + 1]?.start ?? duration;
    const mine = onsets.filter((t) => t >= l.start - EPS && t < end - EPS);
    const syllables = [];
    let k = 0;
    for (const s of l.tokens) {
      if (!s.extend) syllables.push({ text: s.text, chord: s.chord, space: s.space, start: mine[k] ?? null, end: null });
      k++;
      const last = syllables.at(-1);
      if (last?.start != null) last.end = mine[k] ?? end;
    }
    const text = syllables.map((s) => (s.space ? ' ' : '') + s.text).join('');
    return { start: l.start, end, text, translation: l.translation, syllables };
  });
}

// The line and the syllable at time t: { line: index or -1, syllable: index or -1 }.
// line: the line that holds t (start <= t < end). syllable: the syllable of that line that holds t; a syllable with
// no time never holds t.
export function lyricAt(aligned, t) {
  const line = aligned.findIndex((l) => l.start <= t + 1e-9 && t < l.end);
  const syllable = line < 0 ? -1 : aligned[line].syllables.findIndex((s) => s.start != null && s.start <= t + 1e-9 && t < s.end);
  return { line, syllable };
}

// The notes of layer 1 at the onset of each syllable: one list per line, one list of notes per syllable ([] for a
// syllable with no time). An onset holds the notes from the start of the syllable to CHORD after it.
// notes: the notes of the lesson on the valiha of the learner (a note that fitNotes removed is not there).
export function syllableNotes(aligned, notes) {
  const one = (notes ?? []).filter((n) => (n.layer ?? 1) === 1);
  return aligned.map((l) => l.syllables.map((s) => (s.start == null ? []
    : one.filter((n) => n.time >= s.start - EPS && n.time <= s.start + CHORD + EPS))));
}

// The state of a syllable from the grades of its onset notes. grade(note): 'perfect', 'good', 'miss', 'passed' (the
// chord tolerance of wait mode let the note pass) or null (still to play). Returns 'hit' when all the notes are
// perfect, good or passed, 'miss' when one note is a miss, else null (still to play, or no note).
export function syllableGrade(onset, grade) {
  const g = onset.map(grade);
  if (g.includes('miss')) return 'miss';
  return g.length && g.every(Boolean) ? 'hit' : null;
}

// The lines of the band over the ring at time t: the line that holds t, else the next line to come (-1 after the
// last one). The band shows lines `first` and `first + 1`. line and syllable: as lyricAt.
export function bandAt(aligned, t) {
  const { line, syllable } = lyricAt(aligned, t);
  return { first: line >= 0 ? line : aligned.findIndex((l) => l.start > t), line, syllable };
}
