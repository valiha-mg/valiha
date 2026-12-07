import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEY, LEVELS, loadProgress, saveProgress, starsFor, recordRun, practiceDay,
  streak, week, level, isUnlocked, addPracticeTime, storageOK,
} from '../app/src/progress.js';

const memory = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; }, data };
};
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
const empty = { xp: 0, lessons: {}, days: [], time: {} };

test('starsFor thresholds', () => {
  assert.deepEqual([0.69, 0.7, 0.84, 0.85, 0.94, 0.95, 1].map(starsFor), [0, 1, 1, 2, 2, 3, 3]);
});

test('recordRun keeps the max stars and best, adds xp, plays, last and the day once', () => {
  let p = recordRun(empty, 'a', { accuracy: 0.9, xp: 100 }, '2026-12-02');
  assert.deepEqual(p, { xp: 100, lessons: { a: { stars: 2, best: 0.9, plays: 1, last: '2026-12-02' } }, days: ['2026-12-02'], time: {} });
  const q = recordRun(p, 'a', { accuracy: 0.5, xp: 20 }, '2026-12-02');
  assert.deepEqual(q, { xp: 120, lessons: { a: { stars: 2, best: 0.9, plays: 2, last: '2026-12-02' } }, days: ['2026-12-02'], time: {} });
  p = recordRun(q, 'a', { accuracy: 0.97, xp: 10 }, '2026-12-03');
  assert.deepEqual(p.lessons.a, { stars: 3, best: 0.97, plays: 3, last: '2026-12-03' });
  assert.deepEqual(p.days, ['2026-12-02', '2026-12-03']);
  assert.deepEqual(empty, { xp: 0, lessons: {}, days: [], time: {} }); // input not changed
});

test('recordRun on an old lesson entry with no plays', () => {
  const p = recordRun({ ...empty, lessons: { a: { stars: 1, best: 0.7 } } }, 'a', { accuracy: 0.8, xp: 0 }, '2026-12-04');
  assert.deepEqual(p.lessons.a, { stars: 1, best: 0.8, plays: 1, last: '2026-12-04' });
});

test('addPracticeTime adds seconds to the day and returns a new object', () => {
  const p = addPracticeTime(empty, '2026-12-02', 30);
  assert.deepEqual(p.time, { '2026-12-02': 30 });
  const q = addPracticeTime(addPracticeTime(p, '2026-12-02', 90), '2026-12-03', 5);
  assert.deepEqual(q.time, { '2026-12-02': 120, '2026-12-03': 5 });
  assert.deepEqual(p.time, { '2026-12-02': 30 }); // input not changed
  assert.deepEqual(empty.time, {});
});

test('storageOK', () => {
  const m = memory();
  assert.equal(storageOK(m), true);
  assert.deepEqual(m.data, {}); // the test key is removed
  assert.equal(storageOK(broken), false);
});

test('practiceDay adds the day once and returns a new object', () => {
  const p = practiceDay(empty, '2026-12-02');
  assert.notEqual(p, empty);
  assert.deepEqual(practiceDay(p, '2026-12-02').days, ['2026-12-02']);
});

test('streak: today, yesterday, gap', () => {
  const days = ['2026-11-28', '2026-11-30', '2026-12-01', '2026-12-02'];
  assert.equal(streak(days, '2026-12-02'), 3);
  assert.equal(streak(days.slice(0, 3), '2026-12-02'), 2); // ends yesterday
  assert.equal(streak(days.slice(0, 2), '2026-12-02'), 0); // gap
  assert.equal(streak(['2026-02-28', '2026-03-01'], '2026-03-01'), 2); // month change
  assert.equal(streak([], '2026-12-02'), 0);
});

test('week: Monday to Sunday with labels and isToday', () => {
  const w = week(['2026-11-30', '2026-12-02', '2026-12-08'], '2026-12-02'); // a Wednesday
  assert.deepEqual(w.map((d) => d.label).join(''), 'LMMJVSD');
  assert.equal(w[0].date, '2026-11-30');
  assert.equal(w[6].date, '2026-12-06');
  assert.deepEqual(w.map((d) => d.done), [true, false, true, false, false, false, false]);
  assert.deepEqual(w.map((d) => d.isToday), [false, false, true, false, false, false, false]);
  assert.equal(week([], '2026-12-06')[0].date, '2026-11-30'); // Sunday
});

test('level boundaries', () => {
  assert.equal(LEVELS.length, 6);
  assert.deepEqual(level(0), { index: 0, name: 'Découverte', from: 0, to: 300, next: 'Débutant' });
  assert.equal(level(299).index, 0);
  assert.equal(level(300).name, 'Débutant');
  assert.equal(level(3999).name, 'Musicien');
  assert.deepEqual(level(5000), { index: 5, name: 'Virtuose', from: 4000, to: null, next: null });
});

test('isUnlocked', () => {
  const path = ['a', 'b', 'c'];
  const p = { ...empty, lessons: { a: { stars: 1, best: 0.7 }, b: { stars: 0, best: 0.5 } } };
  assert.equal(isUnlocked(empty, path, 'a'), true);
  assert.equal(isUnlocked(empty, path, 'b'), false);
  assert.equal(isUnlocked(p, path, 'b'), true);
  assert.equal(isUnlocked(p, path, 'c'), false);
  assert.equal(isUnlocked(p, path, 'z'), false);
});

test('loadProgress and saveProgress', () => {
  assert.equal(KEY, 'valiha.progress.v1');
  assert.deepEqual(loadProgress(memory()), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '{bad json' })), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '42' })), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '{"xp":"x","days":"no"}' })), empty);
  // An old object with no time key loads with an empty time.
  const old = { xp: 50, lessons: { a: { stars: 1, best: 0.7 } }, days: ['2026-12-01'] };
  assert.deepEqual(loadProgress(memory({ [KEY]: JSON.stringify(old) })), { ...old, time: {} });
  assert.deepEqual(loadProgress(memory({ [KEY]: '{"time":[1]}' })).time, {});
  assert.deepEqual(loadProgress(broken), empty);
  assert.deepEqual(loadProgress(null), empty);
  assert.doesNotThrow(() => saveProgress(empty, broken));
  const m = memory();
  const p = addPracticeTime(recordRun(empty, 'a', { accuracy: 1, xp: 50 }, '2026-12-02'), '2026-12-02', 61.5);
  saveProgress(p, m);
  assert.deepEqual(loadProgress(m), p);
});
