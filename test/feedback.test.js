import test from 'node:test';
import assert from 'node:assert/strict';
import { QUEUE_KEY, ENDPOINT, BODY_MAX, makeReport, outcome, loadQueue, pushQueue, flush } from '../app/src/feedback.js';

const memory = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};
const context = (extra) => ({ version: 'valiha-1', url: '/', lesson: null, ua: 'test', screen: '360x740@2', settings: {}, errors: [], ...extra });
const fields = (extra) => ({ id: 'a', kind: 'bug', text: '  Le son coupe.  ', email: '', page: 'app', lang: 'fr', context: null, hp: '', ms: 4200.6, ...extra });

test('makeReport: the body of the contract, text trimmed', () => {
  assert.deepEqual(makeReport(fields()), {
    ok: true,
    report: { id: 'a', kind: 'bug', text: 'Le son coupe.', email: '', page: 'app', lang: 'fr', context: null, hp: '', ms: 4201 },
  });
  assert.match(makeReport(fields({ id: undefined })).report.id, /^[0-9a-f-]{36}$/);
});

test('makeReport: length limits of the text and the email', () => {
  assert.deepEqual(makeReport(fields({ text: '   123456789   ' })), { ok: false, error: 'short' });
  assert.equal(makeReport(fields({ text: 'x'.repeat(10) })).ok, true);
  assert.equal(makeReport(fields({ text: 'x'.repeat(4000) })).ok, true);
  assert.deepEqual(makeReport(fields({ text: 'x'.repeat(4001) })), { ok: false, error: 'long' });
  assert.equal(makeReport(fields({ email: 'a'.repeat(200) })).ok, true);
  assert.deepEqual(makeReport(fields({ email: 'a'.repeat(201) })), { ok: false, error: 'email' });
});

test('makeReport: over 8 KB, settings go first, then errors', () => {
  const size = (r) => Buffer.byteLength(JSON.stringify(r));
  const small = makeReport(fields({ context: context() })).report;
  assert.deepEqual(small.context, context());
  const big = { settings: { x: 'y'.repeat(9000) }, errors: ['e'.repeat(300)] };
  const one = makeReport(fields({ context: context(big) })).report;
  assert.ok(!('settings' in one.context) && one.context.errors.length === 1 && size(one) <= BODY_MAX);
  const two = makeReport(fields({ text: 'x'.repeat(3000), context: context({ ...big, errors: ['é'.repeat(5000)] }) })).report;
  assert.ok(!('settings' in two.context) && !('errors' in two.context) && two.context.version === 'valiha-1');
});

test('outcome: sent, dropped or kept', () => {
  assert.equal(outcome(204), 'sent');
  for (const s of [400, 403, 413]) assert.equal(outcome(s), 'dropped');
  for (const s of [429, 404, 500, 0]) assert.equal(outcome(s), 'kept');
});

test('queue: 5 reports at most, the oldest goes', () => {
  const store = memory();
  for (let i = 1; i <= 7; i++) pushQueue(store, { id: String(i) });
  assert.deepEqual(loadQueue(store).map((r) => r.id), ['3', '4', '5', '6', '7']);
  store.setItem(QUEUE_KEY, '{bad');
  assert.deepEqual(loadQueue(store), []);
});

test('flush: sent and dropped leave the queue, the first kept one stops', async () => {
  const store = memory(), calls = [];
  for (const id of ['a', 'b', 'c', 'd']) pushQueue(store, { id });
  const status = { a: 204, b: 400, c: 503, d: 204 };
  const fetchFn = async (url, init) => {
    calls.push(url);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['Content-Type'], 'application/json');
    return { status: status[JSON.parse(init.body).id] };
  };
  assert.deepEqual(await flush(store, fetchFn), [{ id: 'a', outcome: 'sent' }, { id: 'b', outcome: 'dropped' }, { id: 'c', outcome: 'kept' }]);
  assert.deepEqual(calls, [ENDPOINT, ENDPOINT, ENDPOINT]);
  assert.deepEqual(loadQueue(store).map((r) => r.id), ['c', 'd']);
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await flush(store, offline), [{ id: 'c', outcome: 'kept' }]);
  assert.deepEqual(loadQueue(store).map((r) => r.id), ['c', 'd']);
});
