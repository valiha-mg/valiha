// "Mes disques": share codes of a disc, zip reading, and the received discs in storage. Pure, no DOM.
// A disc is a lesson folder of FORMAT.md: the lesson.json object (meta) and the song.mid bytes (midi).
import { crc32, toBase64 } from './studio-midi.js';
import { t } from './i18n.js';

export const DISKS_KEY = 'valiha.disks.v1';
export const TUNINGS = ['valiha-16', 'valiha-16-sol']; // The tunings that the app can play (KEYS of tuning.js).
export const BAD_LINK = t('Ce lien de disque est abîmé ou incomplet.');
export const BAD_FILE = t("Ce fichier n'est pas un disque lisible. Choisissez le .zip exporté par le studio, ou lesson.json et song.mid ensemble.");
const FORMAT = 1; // First byte of a share code.
const MAX_CODE = 100_000; // Characters of a share code.
const MAX_BYTES = 262_144; // Bytes of a decoded code, and of one file of a zip.

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

async function deflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}
// Stops as soon as the output is larger than max, so that a small code cannot fill the memory.
async function inflate(bytes, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return concat(parts);
    size += value.length;
    if (size > max) { reader.cancel().catch(() => {}); throw new Error('too large'); }
    parts.push(value);
  }
}

export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Share code: [format byte][meta length, 4 bytes big endian][meta JSON, UTF-8][song.mid], deflate-raw, base64url.
export async function encodeDisk(meta, midiBytes) {
  const json = new TextEncoder().encode(JSON.stringify(meta)), head = new Uint8Array(5);
  head[0] = FORMAT;
  new DataView(head.buffer).setUint32(1, json.length);
  return toBase64(await deflate(concat([head, json, midiBytes]))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Returns { meta, midi }. Throws an Error with a message for the learner on any bad code.
export async function decodeDisk(code) {
  try {
    if (typeof code !== 'string' || !code || code.length > MAX_CODE || !/^[\w-]+$/.test(code)) throw new Error();
    const bytes = await inflate(fromBase64(code.replace(/-/g, '+').replace(/_/g, '/')), MAX_BYTES);
    if (bytes.length < 6 || bytes[0] !== FORMAT) throw new Error();
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1);
    if (5 + size >= bytes.length) throw new Error(); // song.mid has 1 byte at least.
    const meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(5, 5 + size)));
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error();
    return { meta, midi: bytes.slice(5 + size) };
  } catch {
    throw new Error(BAD_LINK);
  }
}

// <page URL without hash>#disque=<code>. base: location, or a URL.
export async function shareUrl(meta, midiBytes, base = globalThis.location) {
  return `${base.href.split('#')[0]}#disque=${await encodeDisk(meta, midiBytes)}`;
}

// Id of a received disc: 'recu-' and 8 hex characters of the crc32 of its share code.
export const diskId = (code) => `recu-${crc32(new TextEncoder().encode(code)).toString(16).padStart(8, '0')}`;

// A lesson.json object that the app can play: a title and a known tuning. parseLesson checks the rest.
// Returns '' or the reason for the learner. bad: the reason for a bad object (BAD_LINK or BAD_FILE).
export function metaProblem(meta, bad) {
  if (!meta || typeof meta !== 'object' || typeof meta.title !== 'string') return bad;
  if (!TUNINGS.includes(meta.tuning)) return t("Ce disque demande un accord que l'appli ne connaît pas.");
  return '';
}

/* ---------- Zip ---------- */

// bytes: Uint8Array of a zip. Reads the central directory (the sizes are there, also when a zip tool writes them
// after the data), then each local file header. Methods 0 (store) and 8 (deflate).
// Finds lesson.json and song.mid at the root or in one folder. Returns { meta, midi }. Throws BAD_FILE.
export async function readZip(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error();
    const files = new Map(), dec = new TextDecoder();
    for (let k = 0, at = v.getUint32(end + 16, true); k < v.getUint16(end + 10, true); k++) {
      if (v.getUint32(at, true) !== 0x02014b50) throw new Error();
      const n = v.getUint16(at + 28, true), name = dec.decode(bytes.subarray(at + 46, at + 46 + n));
      files.set(name, { method: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), local: v.getUint32(at + 42, true) });
      at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    const json = [...files.keys()].find((f) => /^([^/]+\/)?lesson\.json$/.test(f));
    const mid = json && json.replace(/lesson\.json$/, 'song.mid');
    if (!json || !files.has(mid)) throw new Error();
    const read = async ({ method, size, local }) => {
      if (v.getUint32(local, true) !== 0x04034b50 || size > MAX_BYTES) throw new Error();
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data.slice();
      if (method === 8) return inflate(data, MAX_BYTES);
      throw new Error();
    };
    return { meta: JSON.parse(dec.decode(await read(files.get(json)))), midi: await read(files.get(mid)) };
  } catch {
    throw new Error(BAD_FILE);
  }
}

/* ---------- Storage ---------- */

// { list: [{ id: 'recu-<hash>', meta, midi: base64 of song.mid, added: 'YYYY-MM-DD' }] }. Never throws: a bad
// entry is left out, no storage gives an empty list.
const valid = (e) => e && /^recu-[0-9a-f]{8}$/.test(e.id) && e.meta && typeof e.meta === 'object'
  && typeof e.midi === 'string' && typeof e.added === 'string';
export function loadDisks(storage) {
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(DISKS_KEY));
    return Array.isArray(v?.list) ? v.list.filter(valid) : [];
  } catch {
    return [];
  }
}

// Returns false when the storage refuses the write (full, blocked).
export function saveDisks(list, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(DISKS_KEY, JSON.stringify({ list }));
    return true;
  } catch {
    return false;
  }
}
