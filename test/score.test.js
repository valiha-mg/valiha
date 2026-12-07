import test from 'node:test';
import assert from 'node:assert/strict';
import { WINDOWS, createScorer } from '../app/src/score.js';

const note = (id, time, string) => ({ id, time, string });
const line = () => [note(0, 1, 0), note(1, 2, 1), note(2, 3, 2)];

test('windows', () => {
  assert.deepEqual(WINDOWS, { perfect: 0.06, good: 0.13 });
});

test('hit: perfect, good, wrong string, too far', () => {
  const s = createScorer(line());
  assert.equal(s.hit(0, 1.05).grade, 'perfect');
  assert.equal(s.hit(1, 2.1).grade, 'good');
  assert.equal(s.hit(1, 3), null); // wrong string
  assert.equal(s.hit(2, 2.8), null); // too early
  assert.equal(s.hit(0, 1), null); // already judged
  assert.equal(s.grade(0), 'perfect');
  assert.equal(s.grade(1), 'good');
  assert.equal(s.grade(2), null);
});

test('hit takes the closest note on the string', () => {
  const s = createScorer([note(0, 1, 0), note(1, 1.2, 0)]);
  assert.equal(s.hit(0, 1.15).note.id, 1);
});

test('expire gives misses and resets combo', () => {
  const s = createScorer(line());
  s.hit(0, 1);
  assert.equal(s.stats().combo, 1);
  assert.deepEqual(s.expire(2.13), []); // not after the window yet
  assert.deepEqual(s.expire(2.2).map((n) => n.id), [1]);
  assert.equal(s.grade(1), 'miss');
  assert.equal(s.stats().combo, 0);
  assert.equal(s.stats().maxCombo, 1);
});

test('nextGroup groups simultaneous notes', () => {
  const s = createScorer([note(0, 2, 1), note(1, 2, 3), note(2, 2.02, 4), note(3, 3, 2), note(4, 3, 4)]);
  assert.deepEqual(s.nextGroup().map((n) => n.id), [0, 1, 2]);
  s.hit(1, 2); // note 0 is on string 1
  assert.deepEqual(s.nextGroup(2).map((n) => n.id), [1, 2]);
  s.hit(3, 2);
  s.hit(4, 2.02);
  assert.deepEqual(s.nextGroup(2).map((n) => n.id), [3, 4]);
  assert.deepEqual(s.nextGroup(3.2), []);
});

test('reset on a range clears grades and combo', () => {
  const s = createScorer(line());
  s.hit(0, 1);
  s.hit(1, 2);
  s.hit(2, 3);
  s.reset(1.5, 3);
  assert.deepEqual([0, 1, 2].map(s.grade), ['perfect', null, 'perfect']);
  assert.equal(s.stats().combo, 0);
  s.reset();
  assert.equal(s.stats().judged, 0);
});

test('stats: accuracy and xp', () => {
  const s = createScorer([...line(), note(3, 4, 3)]);
  assert.equal(s.stats().accuracy, 0); // nothing judged
  s.hit(0, 1); // perfect
  s.hit(1, 2.1); // good
  s.expire(3.5); // note 2 missed
  const st = s.stats();
  assert.deepEqual(
    { perfect: st.perfect, good: st.good, miss: st.miss, judged: st.judged, total: st.total, xp: st.xp },
    { perfect: 1, good: 1, miss: 1, judged: 3, total: 4, xp: 15 },
  );
  assert.equal(st.accuracy, 1.7 / 3);
});

test('hit gives the signed offset; meanOffset is the mean of hit offsets', () => {
  const s = createScorer(line());
  assert.equal(s.stats().meanOffset, null); // no hit
  const r = s.hit(0, 1.02);
  assert.ok(Math.abs(r.offset - 0.02) < 1e-9);
  s.hit(1, 1.96);
  assert.ok(Math.abs(s.stats().meanOffset - -0.01) < 1e-9);
});

test('wrong presses lower the accuracy and reset the combo', () => {
  const s = createScorer([...line(), note(3, 4, 3)]);
  s.hit(0, 1);
  s.hit(1, 2);
  s.wrong(2.5);
  assert.equal(s.stats().combo, 0);
  assert.equal(s.stats().maxCombo, 2);
  s.hit(2, 3);
  s.hit(3, 4);
  const st = s.stats();
  assert.equal(st.wrong, 1);
  assert.equal(st.perfect, 4);
  assert.equal(st.accuracy, 0.8); // 4 / (4 + 1)
  assert.equal(st.xp, 40); // xp unchanged by wrong presses
  s.reset();
  assert.equal(s.stats().wrong, 0);
  assert.equal(s.stats().meanOffset, null);
});

test('wrong presses count with no judged note too', () => {
  const s = createScorer(line());
  s.wrong(0);
  s.wrong(0.5);
  assert.equal(s.stats().accuracy, 0);
  s.hit(0, 1);
  assert.equal(s.stats().accuracy, 1 / 3);
});
