// The session of today in the cabinet and the search of the repertoire dialog. Pure functions, no DOM.
import { recordOf, toReplay } from './progress.js';
import { KEYS } from './tuning.js';
import { t } from './i18n.js';

// Text with no accents, in lower case: "Frère" and "frere" match.
export const norm = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// The key name of a lesson from its field `tuning`: "Do" (valiha-16, also an unknown tuning) or "Sol" (valiha-16-sol).
export const keyName = (tuning) => (KEYS.find((k) => k.tuning === tuning) ?? KEYS[0]).name;

// Whole days from the date `last` to the date `day` ('YYYY-MM-DD', read as UTC dates).
export const daysSince = (last, day) => Math.round((Date.parse(day) - Date.parse(last)) / 864e5);

// item: { title, instruction, source, group, artist, key: 'Do' | 'Sol', replay, fresh (no record) }.
// chips: the pressed filters, 'replay', 'new', 'Do', 'Sol'. OR inside a family (status, key), AND between the
// families and with the search.
export function matches(item, query, chips = []) {
  const q = norm(query).trim(), status = chips.filter((c) => c === 'replay' || c === 'new'), keys = chips.filter((c) => c === 'Do' || c === 'Sol');
  return (!q || [item.title, item.instruction, item.source, item.group, item.artist].some((x) => norm(x).includes(q)))
    && (!status.length || status.some((c) => (c === 'replay' ? item.replay : item.fresh)))
    && (!keys.length || keys.includes(item.key));
}

// The discs of today, top to bottom: [{ id, kicker }], 3 at most, all different. kicker: in the interface language.
// path: the lesson ids in order. mine: the ids of Mes disques. progress: loadProgress(). current: the open id.
// 1. The current lesson or disc: "Reprendre" when played once or more, else "Commencer".
// 2. "À rejouer": a lesson or disc to play again (toReplay), not the current one, the oldest last play first.
// 3. "Suivante": after the current lesson in the path (wrap to the start; from the start for a disc), the first lesson
//    with no record, else the next lesson.
// 4. "Ensuite", only with no disc to play again: the next lesson after "Suivante" by the same rule.
export function session({ path, mine = [], progress, current, day }) {
  const rec = (id) => progress.lessons[id], out = [], taken = new Set();
  const add = (id, kicker) => { if (id != null && !taken.has(id)) { out.push({ id, kicker }); taken.add(id); } };
  const next = (from) => {
    const i = path.indexOf(from) + 1, order = path.slice(i).concat(path.slice(0, i)).filter((id) => !taken.has(id));
    return order.find((id) => !recordOf(rec(id))) ?? order[0];
  };
  if (current != null) add(current, (rec(current)?.plays ?? 0) >= 1 ? t('Reprendre') : t('Commencer'));
  // reduce keeps the first of equal dates: path order, then Mes disques.
  const due = [...path, ...mine].filter((id) => id !== current && toReplay(rec(id), day))
    .reduce((a, b) => (a == null || rec(b).last < rec(a).last ? b : a), null);
  add(due, t('À rejouer'));
  const after = next(current);
  add(after, t('Suivante'));
  if (due == null && after != null) add(next(after), t('Ensuite'));
  return out;
}
