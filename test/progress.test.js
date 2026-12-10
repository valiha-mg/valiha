import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEY, loadProgress, saveProgress, recordRun, practiceDay, streak, week, addPracticeTime, storageOK, firstToPlay,
  recordOf, versionBest,
} from '../app/src/progress.js';

const memory = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; }, data };
};
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
const empty = { lessons: {}, days: [], time: {} };

test('recordRun keeps the best, adds plays, last and the day once', () => {
  let p = recordRun(empty, 'a', { accuracy: 0.9 }, '2026-12-02');
  assert.deepEqual(p, { lessons: { a: { best: 0.9, plays: 1, last: '2026-12-02' } }, days: ['2026-12-02'], time: {} });
  const q = recordRun(p, 'a', { accuracy: 0.5 }, '2026-12-02');
  assert.deepEqual(q, { lessons: { a: { best: 0.9, plays: 2, last: '2026-12-02' } }, days: ['2026-12-02'], time: {} });
  p = recordRun(q, 'a', { accuracy: 0.97 }, '2026-12-03');
  assert.deepEqual(p.lessons.a, { best: 0.97, plays: 3, last: '2026-12-03' });
  assert.deepEqual(p.days, ['2026-12-02', '2026-12-03']);
  assert.deepEqual(empty, { lessons: {}, days: [], time: {} }); // input not changed
});

test('recordRun on an old lesson entry with stars and no plays', () => {
  const p = recordRun({ ...empty, lessons: { a: { stars: 1, best: 0.7 } } }, 'a', { accuracy: 0.8 }, '2026-12-04');
  assert.deepEqual(p.lessons.a, { best: 0.8, plays: 1, last: '2026-12-04' });
});

test('firstToPlay: the first lesson with no record of 90 % or more, else the first', () => {
  const path = ['a', 'b', 'c'];
  assert.equal(firstToPlay(empty, path), 'a');
  assert.equal(firstToPlay({ ...empty, lessons: { a: { best: 0.9 }, b: { best: 0.89 } } }, path), 'b');
  assert.equal(firstToPlay({ ...empty, lessons: { a: { best: 0.95 }, c: { best: 1 } } }, path), 'b');
  assert.equal(firstToPlay({ ...empty, lessons: { a: { best: 0.9 }, b: { best: 0.9 }, c: { best: 0.99 } } }, path), 'a');
  assert.equal(firstToPlay(empty, []), undefined);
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

test('loadProgress and saveProgress', () => {
  assert.equal(KEY, 'valiha.progress.v1');
  assert.deepEqual(loadProgress(memory()), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '{bad json' })), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '42' })), empty);
  assert.deepEqual(loadProgress(memory({ [KEY]: '{"xp":"x","days":"no"}' })), empty);
  // An old object with xp, stars and no time key loads: xp goes, the time is empty.
  const old = { xp: 50, lessons: { a: { stars: 1, best: 0.7 } }, days: ['2026-12-01'] };
  assert.deepEqual(loadProgress(memory({ [KEY]: JSON.stringify(old) })), { lessons: old.lessons, days: old.days, time: {} });
  assert.deepEqual(loadProgress(memory({ [KEY]: '{"time":[1]}' })).time, {});
  assert.deepEqual(loadProgress(broken), empty);
  assert.deepEqual(loadProgress(null), empty);
  assert.doesNotThrow(() => saveProgress(empty, broken));
  const m = memory();
  const p = addPracticeTime(recordRun(empty, 'a', { accuracy: 1 }, '2026-12-02'), '2026-12-02', 61.5);
  saveProgress(p, m);
  assert.deepEqual(loadProgress(m), p);
});

test('recordRun with versions: a record per version, best changes only on the last version', () => {
  let p = recordRun(empty, 'a', { accuracy: 0.8 }, '2026-12-10', 1, 3);
  assert.deepEqual(p.lessons.a, { best: 0, plays: 1, last: '2026-12-10', count: 3, versions: { 1: 0.8 } });
  p = recordRun(p, 'a', { accuracy: 0.6 }, '2026-12-10', 1, 3);
  p = recordRun(p, 'a', { accuracy: 0.5 }, '2026-12-10', 3, 3);
  assert.deepEqual(p.lessons.a, { best: 0.5, plays: 3, last: '2026-12-10', count: 3, versions: { 1: 0.8, 3: 0.5 } });
  p = recordRun(p, 'a', { accuracy: 0.9 }, '2026-12-11', 2, 3);
  assert.equal(p.lessons.a.best, 0.5);
  assert.equal(versionBest(p.lessons.a, 2, 3), 0.9);
  assert.equal(versionBest(p.lessons.a, 1, 3), 0.8);
  // One version: no new field.
  assert.deepEqual(recordRun(empty, 'b', { accuracy: 0.7 }, '2026-12-10', 1, 1).lessons.b, { best: 0.7, plays: 1, last: '2026-12-10' });
  assert.equal(versionBest({ best: 0.7 }, 1, 1), 0.7);
});

test('recordOf: the record of the lesson, else the highest version with a record, else null', () => {
  assert.equal(recordOf(undefined), null);
  assert.equal(recordOf({ best: 0, plays: 1 }), null);
  assert.deepEqual(recordOf({ best: 0.9 }), { acc: 0.9, version: null });
  assert.deepEqual(recordOf({ best: 0.4, count: 3, versions: { 1: 0.9, 3: 0.4 } }), { acc: 0.4, version: null });
  assert.deepEqual(recordOf({ best: 0, count: 3, versions: { 1: 0.9, 2: 0.7 } }), { acc: 0.7, version: 'Enrichie' });
  assert.deepEqual(recordOf({ best: 0, count: 2, versions: { 1: 0.6 } }), { acc: 0.6, version: 'Simple' });
});

test('loadProgress keeps the version fields', () => {
  const lessons = { a: { best: 0, plays: 1, last: '2026-12-10', count: 2, versions: { 1: 0.5 } } };
  assert.deepEqual(loadProgress(memory({ [KEY]: JSON.stringify({ lessons, days: [], time: {} }) })).lessons, lessons);
});
