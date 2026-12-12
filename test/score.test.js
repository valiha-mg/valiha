import test from 'node:test';
import assert from 'node:assert/strict';
import { WINDOWS, STRUM_GAP, createScorer, firstGroup, timing, threadX, DRIFT } from '../app/src/score.js';

const note = (id, time, string) => ({ id, time, string });
const line = () => [note(0, 1, 0), note(1, 2, 1), note(2, 3, 2)];

test('windows', () => {
  assert.deepEqual(WINDOWS, { perfect: 0.08, good: 0.18 });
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

test('expire gives misses', () => {
  const s = createScorer(line());
  s.hit(0, 1);
  assert.deepEqual(s.expire(2.17), []); // not after the window yet
  assert.deepEqual(s.expire(2.2).map((n) => n.id), [1]);
  assert.equal(s.grade(1), 'miss');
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

test('reset on a range clears its grades', () => {
  const s = createScorer(line());
  s.hit(0, 1);
  s.hit(1, 2);
  s.hit(2, 3);
  s.reset(1.5, 3);
  assert.deepEqual([0, 1, 2].map(s.grade), ['perfect', null, 'perfect']);
  s.reset();
  assert.equal(s.stats().judged, 0);
});

test('stats: counts and accuracy', () => {
  const s = createScorer([...line(), note(3, 4, 3)]);
  assert.equal(s.stats().accuracy, 0); // nothing judged
  s.hit(0, 1); // perfect
  s.hit(1, 2.1); // good
  s.expire(3.5); // note 2 missed
  const st = s.stats();
  assert.deepEqual(
    { perfect: st.perfect, good: st.good, miss: st.miss, judged: st.judged, total: st.total },
    { perfect: 1, good: 1, miss: 1, judged: 3, total: 4 },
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

test('wrong presses lower the accuracy', () => {
  const s = createScorer([...line(), note(3, 4, 3)]);
  s.hit(0, 1);
  s.hit(1, 2);
  s.wrong(2.5);
  s.hit(2, 3);
  s.hit(3, 4);
  const st = s.stats();
  assert.equal(st.wrong, 1);
  assert.equal(st.perfect, 4);
  assert.equal(st.accuracy, 0.8); // 4 / (4 + 1)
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

// A strum: 6 notes on strings 0 to 5, 0.04 s apart, from t = 1.
const strum = () => Array.from({ length: 6 }, (_, k) => note(k, 1 + 0.04 * k, k));

test('groups: a chord, a strum, two sixteenth notes at 120 bpm', () => {
  assert.equal(STRUM_GAP, 0.06);
  const chord = [note(0, 1, 0), note(1, 1, 3), note(2, 1, 5), note(3, 2, 1)];
  assert.deepEqual(firstGroup(chord).map((n) => n.id), [0, 1, 2]);
  assert.deepEqual(createScorer(chord).nextGroup().map((n) => n.id), [0, 1, 2]);
  assert.deepEqual(createScorer([...strum(), note(6, 2, 7)]).nextGroup().map((n) => n.id), [0, 1, 2, 3, 4, 5]);
  const two = [note(0, 1, 0), note(1, 1.125, 1)];
  assert.deepEqual(firstGroup(two).map((n) => n.id), [0]);
  const s = createScorer(two);
  assert.deepEqual(s.nextGroup().map((n) => n.id), [0]);
  s.hit(0, 1);
  assert.deepEqual(s.nextGroup(1).map((n) => n.id), [1]);
  assert.deepEqual(firstGroup([]), []);
});

test('nextGroup keeps the open notes of a strum after a hit inside it', () => {
  const s = createScorer(strum());
  s.hit(2, 1.08);
  assert.deepEqual(s.nextGroup(1).map((n) => n.id), [0, 1, 3, 4, 5]);
});

test('wait mode: the 6th note of a strum is hit while the clock holds on the first', () => {
  const s = createScorer(strum());
  const held = s.nextGroup(1);
  const r = s.hit(5, 1, held, 'high'); // 0.20 s before the note, out of the window. One note is enough.
  assert.equal(r.note.id, 5);
  assert.equal(r.grade, 'perfect');
  assert.equal(r.offset, null);
  assert.equal(s.stats().wrong, 0);
  assert.equal(s.stats().meanOffset, null); // A held hit has no timing error.
  assert.equal(s.hit(7, 1, held), null); // A string out of the group is still a wrong press.
});

test('wait mode off: the 6th note of a strum keeps its own window', () => {
  const s = createScorer(strum());
  assert.equal(s.hit(5, 1), null);
  assert.equal(s.hit(5, 1.18).grade, 'perfect');
});

test('expect: wait mode gives the strings of the next group', () => {
  const s = createScorer([note(0, 1, 3), note(1, 1.02, 5), note(2, 2, 3), note(3, 3, 7)]);
  assert.deepEqual(s.expect(0, true), [3, 5]); // A chord before the clock reaches it.
  assert.deepEqual(s.expect(1, true), [3, 5]); // The held group.
  s.hit(3, 1, s.nextGroup(1));
  assert.deepEqual(s.expect(1, true), [3, 5]); // A try grades nothing: the chord is played again, together.
  s.hit(5, 1, s.nextGroup(1));
  assert.deepEqual(s.expect(1, true), [3]); // The next group.
  s.hit(3, 2, s.nextGroup(2));
  s.hit(7, 3, s.nextGroup(3));
  assert.deepEqual(s.expect(3, true), []); // The end.
});

test('expect: without wait mode, the open notes up to the time ahead, recent open notes included', () => {
  const s = createScorer([note(0, 1, 0), note(1, 1.3, 1), note(2, 1.5, 2), note(3, 1.5, 1), note(4, 3, 4)]);
  assert.deepEqual(s.expect(0.5, false, 0.4), []);
  assert.deepEqual(s.expect(0.9, false, 0.4), [0, 1]);
  assert.deepEqual(s.expect(1.1, false, 0.4), [0, 1, 2]); // Note 0 is open: it is heard late.
  s.hit(0, 1);
  s.hit(1, 1.3);
  assert.deepEqual(s.expect(1.4, false, 0.4), [2, 1]); // One entry per string.
  s.expire(2);
  assert.deepEqual(s.expect(2, false, 0.4), []); // Missed notes are not open.
  assert.deepEqual(s.expect(2.7, false, 0.4), [4]);
});

test('accuracyIn: accuracy of the judged notes of a range, null with none judged', () => {
  const s = createScorer([note(0, 1, 0), note(1, 2, 1), note(2, 3, 2), note(3, 4, 3)]);
  assert.equal(s.accuracyIn(0, 5), null);
  s.hit(0, 1); // perfect
  s.hit(1, 2.1); // good
  s.wrong(); // not in a range
  assert.equal(s.accuracyIn(0, 2), 1);
  assert.equal(s.accuracyIn(0, 2.5), (1 + 0.7) / 2);
  assert.equal(s.accuracyIn(2.5, 5), null);
  s.expire(5); // notes 2 and 3 are missed
  assert.equal(s.accuracyIn(2.5, 5), 0);
  assert.equal(s.accuracyIn(0, 5), 1.7 / 4);
});

test('chord tolerance: needed hits of a group', async () => {
  const { needed } = await import('../app/src/score.js');
  assert.deepEqual([1, 2, 3, 4].map((n) => needed(n, 'none')), [1, 2, 3, 4]);
  assert.deepEqual([1, 2, 3, 4].map((n) => needed(n, 'mid')), [1, 2, 2, 3]);
  assert.deepEqual([1, 2, 3, 4].map((n) => needed(n, 'high')), [1, 1, 1, 1]);
});

test('chord tolerance: wait mode lets the other notes of the group pass', () => {
  const chord = () => [note(0, 2, 1), note(1, 2, 3), note(2, 2, 5), note(3, 3, 2)];
  const none = createScorer(chord());
  assert.equal(none.hit(1, 2, none.nextGroup(2), 'none').grade, null);
  assert.equal(none.hit(3, 2, none.nextGroup(2), 'none').grade, null);
  assert.deepEqual(none.nextGroup(2).map((n) => n.id), [0, 1, 2]); // The clock still waits, nothing is graded.
  const all = none.hit(5, 2, none.nextGroup(2), 'none');
  assert.deepEqual(all.chord.map((n) => n.id), [0, 1, 2]);
  assert.deepEqual(none.nextGroup(2).map((n) => n.id), [3]);

  const mid = createScorer(chord());
  assert.deepEqual(mid.hit(1, 2, mid.nextGroup(2), 'mid').passed, []);
  const r = mid.hit(3, 2, mid.nextGroup(2), 'mid');
  assert.deepEqual(r.passed.map((n) => n.id), [2]);
  assert.deepEqual(mid.nextGroup(2).map((n) => n.id), [3]); // The clock goes on to the next group.
  assert.equal(mid.grade(2), null);
  assert.equal(mid.isOpen(2), false);
  const s = mid.stats();
  assert.equal(s.passed, 1);
  assert.equal(s.judged, 2);
  assert.equal(s.accuracy, 1); // A passed note is not in the accuracy.
  mid.reset();
  assert.equal(mid.isOpen(2), true);
  assert.equal(mid.stats().passed, 0);

  const high = createScorer(chord());
  assert.deepEqual(high.hit(5, 2, high.nextGroup(2), 'high').passed.map((n) => n.id), [0, 1]);

  const free = createScorer(chord()); // Wait mode off: no held group, no tolerance.
  assert.deepEqual(free.hit(1, 2, [], 'high').passed, []);
});

test('chord tolerance: the notes of a chord count only when played together', async () => {
  const { TOGETHER } = await import('../app/src/score.js');
  const chord = () => [note(0, 2, 1), note(1, 2, 3), note(2, 2, 5), note(3, 3, 2)];
  const s = createScorer(chord());
  assert.equal(s.hit(1, 2, s.nextGroup(2), 'mid', 10).grade, null);
  assert.equal(s.hit(3, 2, s.nextGroup(2), 'mid', 10 + TOGETHER + 0.01).grade, null); // Too late: string 1 is forgotten.
  assert.equal(s.grade(0), null);
  const r = s.hit(5, 2, s.nextGroup(2), 'mid', 10 + TOGETHER + 0.05);
  assert.equal(r.grade, 'perfect');
  assert.deepEqual(r.chord.map((n) => n.id), [1, 2]);
  assert.deepEqual(r.passed.map((n) => n.id), [0]);

  // A strum: the span of the group widens the window.
  const strum = createScorer([note(0, 2, 1), note(1, 2.05, 3), note(2, 2.1, 5)]);
  strum.hit(1, 2, strum.nextGroup(2), 'mid', 0);
  assert.equal(strum.hit(3, 2, strum.nextGroup(2), 'mid', TOGETHER + 0.05).grade, 'perfect');

  // reset forgets the tries.
  const t = createScorer(chord());
  t.hit(1, 2, t.nextGroup(2), 'mid', 0);
  t.reset();
  assert.equal(t.hit(3, 2, t.nextGroup(2), 'mid', 0).grade, null);
});

test('timing: the tick of the last offset, the mean of the last 12 in real ms, the 40 ms test', () => {
  assert.equal(timing([], 1).x, 0);
  assert.equal(timing([-WINDOWS.good / 2], 1).x, -0.5);
  assert.equal(timing([1], 1).x, 1); // Out of the window: at the end.
  const late = Array(DRIFT.hits).fill(0.05);
  assert.equal(timing(late.slice(1), 1).mean, null); // 11 hits: no mean.
  assert.ok(Math.abs(timing(late, 1).mean - 50) < 1e-9);
  assert.equal(timing(late, 1).calibrate, true);
  assert.equal(timing(late, 0.5).calibrate, false); // Twice the base tempo: 25 real ms.
  assert.equal(timing([...Array(8).fill(-1), ...Array(DRIFT.hits).fill(-0.03)], 1).calibrate, false); // Only the last 12.
  assert.equal(timing(Array(DRIFT.hits).fill(-0.045), 1).calibrate, true);
});

test('threadX: 4 em per beat, at most 2 beats, never under the width of the group before', () => {
  assert.deepEqual(threadX([], [], 0.5), []);
  assert.deepEqual(threadX([0, 0.5, 1.5, 9], [3, 3, 6, 3], 0.5), [0, 4, 12, 20]);
  assert.deepEqual(threadX([0, 0.1, 0.2], [3, 6, 3], 0.5), [0, 3, 9]);
});
