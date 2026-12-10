// Fingering: the finger of each string, from the fingering method that the learner chooses.
// Fingers: 1 thumb, 2 index, 3 majeur (middle), 4 annulaire (ring), 5 auriculaire (little).
import { t } from './i18n.js';

export const FINGERINGS = ['courante', 'trois'];
export const FINGER_NAMES = [t('pouce'), t('index'), t('majeur'), t('annulaire'), t('auriculaire')];
export const FINGER_LETTERS = ['P', 'I', 'M', 'A', 'Au'];
const BOTTOM = 71; // si 4: the strings from this note are the bottom zone.

// Wanted finger of each string of one hand, the strings in pitch order.
// courante: thumb in the top zone, then index, majeur, annulaire, auriculaire in the bottom zone.
// trois: thumb, and index on the last 2 strings (the thumb cannot reach them).
function wanted(list, method) {
  if (method === 'trois') return list.map((s, k) => (k >= list.length - 2 ? 2 : 1));
  let f = 1;
  return list.map((s) => (s.midi < BOTTOM ? 1 : Math.min(5, ++f)));
}

// strings: string indices of one group, both hands mixed. Returns a Map string index -> finger 1..5.
// The strings of one hand get strictly increasing fingers in pitch order, at most 5 (3 for 'trois').
// Strings over the number of fingers keep the last finger.
export function fingersFor(strings, tuning, method = 'courante') {
  const top = method === 'trois' ? 3 : 5;
  const out = new Map();
  for (const h of ['left', 'right']) {
    const list = tuning.strings.filter((s) => s.hand === h).sort((a, b) => a.midi - b.midi);
    const want = wanted(list, method);
    const mine = list.filter((s) => strings.includes(s.index));
    const f = mine.map((s) => want[list.indexOf(s)]);
    const n = Math.min(f.length, top);
    for (let k = 1; k < n; k++) f[k] = Math.max(f[k], f[k - 1] + 1);
    if (f[n - 1] > top) {
      f[n - 1] = top;
      for (let k = n - 2; k >= 0; k--) f[k] = Math.min(f[k], f[k + 1] - 1);
    }
    for (let k = n; k < f.length; k++) f[k] = top;
    mine.forEach((s, k) => out.set(s.index, f[k]));
  }
  return out;
}
