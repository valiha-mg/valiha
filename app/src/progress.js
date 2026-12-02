// Learner progress, saved on the device. Dates are local 'YYYY-MM-DD' strings.

export const KEY = 'valiha.progress.v1';

export const LEVELS = [
  { name: 'Découverte', xp: 0 },
  { name: 'Débutant', xp: 300 },
  { name: 'Apprenti', xp: 800 },
  { name: 'Joueur', xp: 1500 },
  { name: 'Musicien', xp: 2500 },
  { name: 'Virtuose', xp: 4000 },
];

const empty = () => ({ xp: 0, lessons: {}, days: [] });

// The localStorage getter throws when storage is blocked, so read it inside try.
export function loadProgress(storage) {
  try {
    const p = JSON.parse((storage ?? globalThis.localStorage).getItem(KEY));
    if (!p || typeof p !== 'object') return empty();
    return {
      xp: Number(p.xp) || 0,
      lessons: p.lessons && typeof p.lessons === 'object' ? p.lessons : {},
      days: Array.isArray(p.days) ? p.days : [],
    };
  } catch {
    return empty();
  }
}

export function saveProgress(p, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify(p));
  } catch {
    // No storage or storage full: progress stays in memory only.
  }
}

export function starsFor(accuracy) {
  if (accuracy >= 0.95) return 3;
  if (accuracy >= 0.85) return 2;
  if (accuracy >= 0.7) return 1;
  return 0;
}

export function practiceDay(p, today) {
  return { ...p, days: p.days.includes(today) ? p.days : [...p.days, today] };
}

export function recordRun(p, lessonId, stats, today) {
  const prev = p.lessons[lessonId] ?? { stars: 0, best: 0 };
  return practiceDay({
    ...p,
    xp: p.xp + stats.xp,
    lessons: {
      ...p.lessons,
      [lessonId]: {
        stars: Math.max(prev.stars, starsFor(stats.accuracy)),
        best: Math.max(prev.best, stats.accuracy),
      },
    },
  }, today);
}

// Date strings are read as UTC dates so that a DST change never shifts a day.
const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function streak(days, today) {
  const set = new Set(days);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function week(days, today) {
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  return [...'LMMJVSD'].map((label, i) => {
    const date = addDays(monday, i);
    return { label, date, done: days.includes(date), isToday: date === today };
  });
}

export function level(xp) {
  const index = LEVELS.findLastIndex((l) => xp >= l.xp);
  const next = LEVELS[index + 1];
  return { index, name: LEVELS[index].name, from: LEVELS[index].xp, to: next?.xp ?? null, next: next?.name ?? null };
}

export function isUnlocked(p, path, id) {
  const i = path.indexOf(id);
  if (i === 0) return true;
  return i > 0 && (p.lessons[path[i - 1]]?.stars ?? 0) >= 1;
}
