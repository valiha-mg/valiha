// Scoring of a run. Times are song seconds at the base tempo.

export const WINDOWS = { perfect: 0.06, good: 0.13 };
const GROUP = 0.03; // Notes closer than this are played together.

export function createScorer(notes) {
  const grades = new Map(); // note id -> 'perfect' | 'good' | 'miss'
  let combo = 0;
  let maxCombo = 0;
  const open = (n) => !grades.has(n.id);

  return {
    hit(string, t) {
      let best = null;
      for (const n of notes) {
        const d = Math.abs(n.time - t);
        if (n.string === string && open(n) && d <= WINDOWS.good && (!best || d < Math.abs(best.time - t))) best = n;
      }
      if (!best) return null;
      const grade = Math.abs(best.time - t) <= WINDOWS.perfect ? 'perfect' : 'good';
      grades.set(best.id, grade);
      maxCombo = Math.max(maxCombo, ++combo);
      return { note: best, grade };
    },

    expire(t) {
      const missed = notes.filter((n) => open(n) && n.time + WINDOWS.good < t);
      for (const n of missed) grades.set(n.id, 'miss');
      if (missed.length) combo = 0;
      return missed;
    },

    nextGroup(t = -Infinity) {
      const left = notes.filter((n) => open(n) && n.time >= t - WINDOWS.good);
      if (!left.length) return [];
      const first = Math.min(...left.map((n) => n.time));
      return left.filter((n) => n.time - first <= GROUP);
    },

    reset(from = 0, to = Infinity) {
      for (const n of notes) if (n.time >= from && n.time < to) grades.delete(n.id);
      combo = 0;
    },

    grade(noteId) {
      return grades.get(noteId) ?? null;
    },

    stats() {
      const count = { perfect: 0, good: 0, miss: 0 };
      for (const g of grades.values()) count[g]++;
      const judged = count.perfect + count.good + count.miss;
      return {
        ...count,
        judged,
        total: notes.length,
        combo,
        maxCombo,
        accuracy: (count.perfect + 0.7 * count.good) / Math.max(1, judged),
        xp: 10 * count.perfect + 5 * count.good,
      };
    },
  };
}
