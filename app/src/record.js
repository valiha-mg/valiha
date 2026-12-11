// "Enregistrer": the pure part of a take of the learner app. app.js captures the sound and the strings played, then
// the dialog of the take (listen, trim, share, download, keep) uses these functions. No browser API.
import { keepNotes, when, START } from './keep.js';
import { clean } from './studio-model.js';
import { t } from './i18n.js';

export const MAX_S = 600; // s. The take stops by itself after 10 minutes.

// "0:00", "0:42", "1:05", "10:00".
export const clockText = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// "Prise du 11 déc. à 21 h 30" ("Take of Dec 11 at 9:30 PM" in English), local time.
export const takeTitle = (d) => t('Prise du {date} à {time}', when(d));

// valiha-<slug>-YYYY-MM-DD-HHhMM.<ext>, local time. slug: lower case, no accents, each other sign a hyphen, 40
// characters at most. An empty slug goes out.
export function fileName(title, date, ext) {
  const slug = String(title).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}h${p(date.getMinutes())}`;
  return `valiha-${slug ? `${slug}-` : ''}${stamp}.${ext}`;
}

// The part of a take to keep: samples [from, to) from the first to the last sample over `threshold` (0 to 1), plus
// `pad` seconds on each side, inside the take. samples: Int16Array or Float32Array (-1 to 1). All silent: all.
export function trimBounds(samples, rate, threshold = 0.02, pad = 0.3) {
  const limit = threshold * (samples instanceof Int16Array ? 32767 : 1), loud = (v) => Math.abs(v) > limit;
  const first = samples.findIndex(loud), last = samples.findLastIndex(loud);
  if (first < 0) return { from: 0, to: samples.length };
  const p = Math.round(pad * rate);
  return { from: Math.max(0, first - p), to: Math.min(samples.length, last + 1 + p) };
}

// The notes of the part [fromMs, toMs) of a take. events: [{ string, ms, velocity }], each string on the reference
// tuning, ms from the first sample of the take. startBeat: the beat of the sample at fromMs, as in trimWindow of
// keep.js (the first note at beat START, one beat per second).
export function takeNotes(events, fromMs, toMs) {
  const kept = events.filter((e) => e.ms >= fromMs && e.ms < toMs);
  if (!kept.length) return { notes: [], startBeat: 1 };
  const first = Math.min(...kept.map((e) => e.ms));
  return { notes: keepNotes(kept), startBeat: clean(START - (first - fromMs) / 1000) };
}
