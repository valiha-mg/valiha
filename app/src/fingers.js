// Fingering: the finger of each string, from the fingering method that the learner chooses.
// Fingers: 1 thumb, 2 index, 3 majeur (middle), 4 annulaire (ring), 5 auriculaire (little).
import { t } from './i18n.js';

export const FINGERINGS = ['courante', 'trois'];
export const FINGER_NAMES = [t('pouce'), t('index'), t('majeur'), t('annulaire'), t('auriculaire')];
// The letter of each finger, as its name: P I M A Au in French, T I M R Li in English.
export const FINGER_LETTERS = [t('P|pouce'), t('I|index'), t('M|majeur'), t('A|annulaire'), t('Au|auriculaire')];
// The strings of one hand from the top of the ring down (angle from the top), whatever their pitch: the same rule for
// all the valihas, also with other tunings, other numbers of strings or a transposition.
const fromTop = (a, b) => Math.abs(a.angle) - Math.abs(b.angle) || a.index - b.index;

// Wanted finger of each string of one hand, the strings from the top down.
// courante: the thumb in the top half of the ring (angle under 90 degrees), then index, majeur, annulaire, auriculaire
// in the bottom half (90 degrees and more). On valiha-16 the bottom half starts at si 4.
// trois: thumb, and index on the last 2 strings (the thumb cannot reach them).
function wanted(list, method) {
  if (method === 'trois') return list.map((s, k) => (k >= list.length - 2 ? 2 : 1));
  let f = 1;
  return list.map((s) => (Math.abs(s.angle) < 90 ? 1 : Math.min(5, ++f)));
}

// Wanted finger of every string, each string alone: a Map string index -> finger. With 'courante' on valiha-16, the
// thumb of each hand owns the 4 strings of the top half, the other fingers one string each.
export function ownFingers(tuning, method = 'courante') {
  const out = new Map();
  for (const h of ['left', 'right']) {
    const list = tuning.strings.filter((s) => s.hand === h).sort(fromTop);
    wanted(list, method).forEach((f, k) => out.set(list[k].index, f));
  }
  return out;
}

// strings: string indices of one group, both hands mixed. Returns a Map string index -> finger 1..5.
// The strings of one hand get strictly increasing fingers from the top down, at most 5 (3 for 'trois').
// Strings over the number of fingers keep the last finger.
export function fingersFor(strings, tuning, method = 'courante') {
  const top = method === 'trois' ? 3 : 5;
  const out = new Map();
  for (const h of ['left', 'right']) {
    const list = tuning.strings.filter((s) => s.hand === h).sort(fromTop);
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
