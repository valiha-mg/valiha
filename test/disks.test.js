import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  encodeDisk, decodeDisk, shareUrl, diskId, metaProblem, readZip, loadDisks, saveDisks, fromBase64, BAD_LINK, BAD_FILE, DISKS_KEY,
} from '../app/src/disks.js';
import { crc32, zipStore, toBase64 } from '../app/src/studio-midi.js';
import { toReplay, REPLAY_DAYS } from '../app/src/progress.js';

const read = (path) => fs.readFileSync(new URL(`../app/${path}`, import.meta.url));
const meta = JSON.parse(read('lessons/01-cordes/lesson.json'));
const midi = new Uint8Array(read('lessons/01-cordes/song.mid'));
const enc = new TextEncoder();

test('encodeDisk and decodeDisk give back the meta and the song', async () => {
  const code = await encodeDisk({ ...meta, title: 'Chanson à l’été' }, midi);
  assert.match(code, /^[\w-]+$/); // base64url, no padding
  const d = await decodeDisk(code);
  assert.deepEqual(d.meta, { ...meta, title: 'Chanson à l’été' });
  assert.deepEqual(d.midi, midi);
});

test('decodeDisk refuses broken and too large codes with a message for the learner', async () => {
  const code = await encodeDisk(meta, midi);
  const raw = (bytes) => toBase64(deflateRawSync(bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const json = enc.encode('{"title":"x"}'), head = (format, len) => [format, 0, 0, 0, len];
  const bad = [
    '', 'abc def', code.slice(0, code.length - 6), `${code}!`, 'A'.repeat(100_001),
    raw(new Uint8Array([2, ...head(0, json.length).slice(1), ...json, 1])), // unknown format
    raw(new Uint8Array([...head(1, json.length), ...json])), // no song.mid
    raw(new Uint8Array([...head(1, 200), ...json, 1])), // meta length past the end
    raw(new Uint8Array([...head(1, 2), ...enc.encode('[]'), 1])), // meta is not an object
    raw(new Uint8Array(262_145)), // more than 262 144 bytes once decoded
  ];
  for (const c of bad) await assert.rejects(decodeDisk(c), { message: BAD_LINK });
});

test('shareUrl puts the code after the page URL without its hash', async () => {
  const url = await shareUrl(meta, midi, new URL('https://valiha.mg/app/index.html?x=1#old'));
  assert.ok(url.startsWith('https://valiha.mg/app/index.html?x=1#disque='));
  assert.deepEqual((await decodeDisk(url.split('#disque=')[1])).midi, midi);
});

test('diskId is recu- and 8 hex characters of the crc32 of the code', () => {
  assert.equal(diskId('abc'), `recu-${crc32(enc.encode('abc')).toString(16).padStart(8, '0')}`);
  assert.match(diskId('x'), /^recu-[0-9a-f]{8}$/);
});

test('metaProblem wants a title and a known tuning', () => {
  assert.equal(metaProblem(meta, BAD_LINK), '');
  assert.equal(metaProblem(null, BAD_LINK), BAD_LINK);
  assert.equal(metaProblem({ tuning: 'valiha-16' }, BAD_FILE), BAD_FILE);
  assert.match(metaProblem({ ...meta, tuning: 'marovany-24' }, BAD_LINK), /accord/);
  assert.equal(metaProblem({ ...meta, tuning: 'valiha-16-sol' }, BAD_LINK), ''); // The valiha in Sol.
});

// A zip with deflate entries (method 8), as most zip tools write it. Sizes only in the central directory, as with
// bit 3 of the flags (data descriptor).
function zipDeflate(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = deflateRawSync(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(6, 8, true); local.setUint16(8, 8, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(10, 8, true); c.setUint32(16, crc32(f.data), true);
    c.setUint32(20, data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Uint8Array(Buffer.concat([...parts, ...central, new Uint8Array(end.buffer)]));
}

test('readZip reads a studio zip (store) and a deflate zip, at the root or in one folder', async () => {
  const json = enc.encode(JSON.stringify(meta));
  for (const zip of [
    zipStore([{ name: '01-cordes/lesson.json', data: json }, { name: '01-cordes/song.mid', data: midi }]),
    zipStore([{ name: 'song.mid', data: midi }, { name: 'lesson.json', data: json }]),
    zipDeflate([{ name: 'readme.txt', data: enc.encode('x') }, { name: 'a/lesson.json', data: json }, { name: 'a/song.mid', data: midi }]),
  ]) {
    const d = await readZip(zip);
    assert.deepEqual(d.meta, meta);
    assert.deepEqual(d.midi, midi);
  }
});

test('readZip refuses a file that is not a disc', async () => {
  const json = enc.encode(JSON.stringify(meta));
  for (const bytes of [
    enc.encode('not a zip'),
    zipStore([{ name: 'lesson.json', data: json }]), // no song.mid
    zipStore([{ name: 'a/lesson.json', data: json }, { name: 'b/song.mid', data: midi }]), // not in the same folder
    zipStore([{ name: 'a/b/lesson.json', data: json }, { name: 'a/b/song.mid', data: midi }]), // two folders deep
    zipStore([{ name: 'lesson.json', data: enc.encode('{') }, { name: 'song.mid', data: midi }]),
  ]) await assert.rejects(readZip(bytes), { message: BAD_FILE });
});

test('loadDisks keeps the valid entries only, saveDisks writes { list }', () => {
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadDisks(storage), []);
  const good = { id: 'recu-0a1b2c3d', meta, midi: toBase64(midi), added: '2026-12-09' };
  assert.equal(saveDisks([good, { id: 'x', meta, midi: '', added: '' }, null, { ...good, midi: 3 }], storage), true);
  assert.deepEqual(loadDisks(storage), [good]);
  assert.deepEqual(fromBase64(loadDisks(storage)[0].midi), midi);
  mem.set(DISKS_KEY, '{bad');
  assert.deepEqual(loadDisks(storage), []);
  assert.deepEqual(loadDisks({ getItem() { throw new Error('blocked'); } }), []);
  assert.equal(saveDisks([good], { setItem() { throw new Error('full'); } }), false);
});

test(`toReplay: played once or more, last play ${REPLAY_DAYS} days ago or more`, () => {
  assert.equal(REPLAY_DAYS, 21);
  const rec = { best: 0.8, plays: 2, last: '2026-11-18' };
  assert.equal(toReplay(rec, '2026-12-09'), true); // 21 days
  assert.equal(toReplay(rec, '2026-12-08'), false); // 20 days
  assert.equal(toReplay({ ...rec, last: '2026-02-20' }, '2026-03-13'), true); // across the end of February
  assert.equal(toReplay(undefined, '2026-12-09'), false);
  assert.equal(toReplay({ best: 0, plays: 0, last: '2026-01-01' }, '2026-12-09'), false);
  assert.equal(toReplay({ best: 0.5, plays: 1 }, '2026-12-09'), false);
  assert.equal(toReplay({ best: 0.5, plays: 1, last: 'hier' }, '2026-12-09'), false);
});
