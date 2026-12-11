import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, matches, session, keyName, daysSince } from '../app/src/repertoire.js';

const path = ['a', 'b', 'c', 'd', 'e'];
const day = '2026-12-10';
const old = (last, best = 0.8) => ({ best, plays: 2, last });
const kickers = (s) => s.map((x) => `${x.kicker}:${x.id}`);

test('session: current, a lesson to replay, then the next lesson with no record', () => {
  const progress = { lessons: { a: old('2026-11-01'), b: old('2026-12-09'), c: old('2026-12-10'), e: old('2026-10-01') } };
  // e is older than a: it is the lesson to replay. d is the first lesson after b with no record.
  assert.deepEqual(kickers(session({ path, progress, current: 'b', day })), ['Reprendre:b', 'À rejouer:e', 'Suivante:d']);
});

test('session: with no lesson to replay, "Ensuite" follows "Suivante"', () => {
  const progress = { lessons: { a: old('2026-12-01') } };
  assert.deepEqual(kickers(session({ path, progress, current: 'a', day })), ['Reprendre:a', 'Suivante:b', 'Ensuite:c']);
  // A lesson never played: "Commencer". The search wraps to the start of the path.
  assert.deepEqual(kickers(session({ path, progress: { lessons: {} }, current: 'e', day })), ['Commencer:e', 'Suivante:a', 'Ensuite:b']);
});

test('session: every lesson has a record, the next lessons of the path', () => {
  const lessons = Object.fromEntries(path.map((id) => [id, old('2026-12-08')]));
  assert.deepEqual(kickers(session({ path, progress: { lessons }, current: 'd', day })), ['Reprendre:d', 'Suivante:e', 'Ensuite:a']);
});

test('session: the current one is a disc of Mes disques, the search starts at the start of the path', () => {
  const progress = { lessons: { a: old('2026-12-08'), 'recu-1': old('2026-12-01'), 'recu-2': old('2026-11-01') } };
  // The disc to replay comes from Mes disques; ties go to the path first.
  assert.deepEqual(kickers(session({ path, mine: ['recu-1', 'recu-2'], progress, current: 'recu-1', day })),
    ['Reprendre:recu-1', 'À rejouer:recu-2', 'Suivante:b']);
  const tie = { lessons: { c: old('2026-11-01'), 'recu-2': old('2026-11-01') } };
  assert.deepEqual(kickers(session({ path, mine: ['recu-2'], progress: tie, current: 'a', day })), ['Commencer:a', 'À rejouer:c', 'Suivante:b']);
});

test('session: no current lesson, an empty path', () => {
  assert.deepEqual(kickers(session({ path, progress: { lessons: {} }, current: null, day })), ['Suivante:a', 'Ensuite:b']);
  assert.deepEqual(session({ path: [], progress: { lessons: {} }, current: null, day }), []);
});

test('norm and matches: no accents, no case, chips OR inside a family and AND between families', () => {
  assert.equal(norm('Frère Jacques'), 'frere jacques');
  const item = { title: 'Frère Jacques', instruction: 'Jouez la mélodie.', source: 'Mélodie traditionnelle', group: 'Premières chansons', key: 'Do', replay: true, fresh: false };
  assert.ok(matches(item, 'FRERE'));
  assert.ok(matches(item, 'premieres'));
  assert.ok(matches(item, ' melodie '));
  assert.ok(!matches(item, 'sol'));
  assert.ok(matches(item, '', ['replay', 'new']));
  assert.ok(!matches(item, '', ['new']));
  assert.ok(matches(item, '', ['Do', 'Sol']));
  assert.ok(!matches(item, '', ['Sol']));
  assert.ok(matches(item, 'jacques', ['replay', 'Do']));
  assert.ok(!matches(item, 'jacques', ['replay', 'Sol']));
  assert.ok(!matches(item, 'souris', ['replay', 'Do']));
  assert.ok(matches({ ...item, artist: 'Mme Razafindriantsoa' }, 'razafindriantsoa'));
  assert.ok(!matches({ ...item, artist: null }, 'razafindriantsoa'));
});

test('keyName and daysSince', () => {
  assert.equal(keyName('valiha-16'), 'Do');
  assert.equal(keyName('valiha-16-sol'), 'Sol');
  assert.equal(keyName(undefined), 'Do');
  assert.equal(daysSince('2026-11-10', day), 30);
});
