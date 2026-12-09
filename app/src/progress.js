// Learner progress, saved on the device. Dates are local 'YYYY-MM-DD' strings.

export const KEY = 'valiha.progress.v1';

const empty = () => ({ lessons: {}, days: [], time: {} });
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

// The localStorage getter throws when storage is blocked, so read it inside try.
// Old saved objects can have an `xp` key and lesson `stars`: they load, `xp` is dropped.
export function loadProgress(storage) {
  try {
    const p = JSON.parse((storage ?? globalThis.localStorage).getItem(KEY));
    if (!p || typeof p !== 'object') return empty();
    return {
      lessons: isObject(p.lessons) ? p.lessons : {},
      days: Array.isArray(p.days) ? p.days : [],
      time: isObject(p.time) ? p.time : {}, // 'YYYY-MM-DD' -> seconds of practice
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

// False when the browser blocks storage or storage is full: the app tells the learner once.
export function storageOK(storage) {
  try {
    const s = storage ?? globalThis.localStorage;
    s.setItem(`${KEY}.test`, '1');
    s.removeItem(`${KEY}.test`);
    return true;
  } catch {
    return false;
  }
}

export function practiceDay(p, today) {
  return { ...p, days: p.days.includes(today) ? p.days : [...p.days, today] };
}

export function recordRun(p, lessonId, stats, today) {
  const prev = p.lessons[lessonId] ?? { best: 0 };
  return practiceDay({
    ...p,
    lessons: {
      ...p.lessons,
      [lessonId]: {
        best: Math.max(prev.best, stats.accuracy),
        plays: (prev.plays ?? 0) + 1,
        last: today,
      },
    },
  }, today);
}

export function addPracticeTime(p, today, seconds) {
  return { ...p, time: { ...p.time, [today]: (p.time?.[today] ?? 0) + seconds } };
}

// Date strings are read as UTC dates so that a DST change never shifts a day.
const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// "À rejouer": a lesson played at least once, last played REPLAY_DAYS days ago or more. A reminder only: no points,
// no counter. rec: progress.lessons[id] or undefined.
export const REPLAY_DAYS = 21;
export const toReplay = (rec, today) => (rec?.plays ?? 0) >= 1 && typeof rec.last === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(rec.last) && addDays(rec.last, REPLAY_DAYS) <= today;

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

// The lesson to open first: the first lesson of the path with no record of 90 % or more, else the first lesson.
export const firstToPlay = (p, path) => path.find((id) => (p.lessons[id]?.best ?? 0) < 0.9) ?? path[0];
