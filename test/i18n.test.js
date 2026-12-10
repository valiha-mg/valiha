import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { t, tn, fill } from '../app/src/i18n.js';
import { noteName, noteLabel } from '../app/src/tuning.js';
import EN from '../app/src/en.js';

const read = (f) => fs.readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
const dir = (d) => fs.readdirSync(new URL(`../app/${d}`, import.meta.url)).map((f) => `${d}/${f}`);
const JS = dir('src').filter((f) => f.endsWith('.js') && !/^src\/en(-\w+)?\.js$/.test(f));
const HTML = ['index.html', 'studio.html'];
const norm = (s) => s.trim().replace(/\s+/g, ' ');
const unquote = (s) => s.replace(/\\(.)/g, '$1');

test('t: the French text, with its values; tn: French plural', () => {
  assert.equal(t('Accorder'), 'Accorder');
  assert.equal(t('Annuler|défaire'), 'Annuler');
  assert.equal(t('{n} cordes, {a}', { n: 3 }), '3 cordes, {a}');
  assert.equal(fill('{a} et {a}', { a: 0 }), '0 et 0');
  assert.equal(tn(0, '{n} corde', '{n} cordes'), '0 corde');
  assert.equal(tn(1, '{n} corde', '{n} cordes'), '1 corde');
  assert.equal(tn(2, '{n} corde', '{n} cordes'), '2 cordes');
});

test('note names: solfege in French, letters in English', () => {
  assert.deepEqual(noteName(61), { name: 'do♯', octave: 4 });
  assert.deepEqual(noteName(61, 'en'), { name: 'C♯', octave: 4 });
  assert.equal(noteLabel(62), 'ré 4');
  assert.equal(noteLabel(62, 'en'), 'D4');
  assert.equal(noteLabel(71, 'en'), 'B4');
});

// The keys of the t and tn calls of the modules, and the static text of the pages.
function keysOfJs(src) {
  const out = [], q = String.raw`(['"\`])((?:\\.|(?!\1).)*?)\1`;
  for (const m of src.matchAll(new RegExp(String.raw`\bt\(\s*${q}`, 'g'))) if (!m[2].includes('${')) out.push(unquote(m[2]));
  for (const m of src.matchAll(new RegExp(String.raw`\btn\([^,]+,\s*${q}\s*,\s*${q.replace('\\1', '\\3')}`, 'g'))) out.push(unquote(m[2]), unquote(m[4]));
  return out;
}
function keysOfHtml(html) {
  const out = [];
  html = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
  html = html.replace(/<(\w+)([^>]*data-i18n-html[^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, attrs, inner) => { out.push(norm(inner)); return `<${tag}${attrs}></${tag}>`; });
  for (const m of html.matchAll(/\s(?:aria-label|title|placeholder|data-i18n)="([^"]*)"/g)) out.push(norm(m[1]));
  for (const m of html.matchAll(/>([^<]+)</g)) out.push(norm(m[1]));
  return out.filter((s) => /\p{L}{2}/u.test(s)).map((s) => s.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' '));
}

test('every key of the code and of the pages has an English text', () => {
  const missing = [];
  for (const f of JS) for (const k of keysOfJs(read(f))) if (!(k in EN)) missing.push(`${f}: ${k}`);
  for (const f of HTML) for (const k of keysOfHtml(read(f))) if (!(k in EN)) missing.push(`${f}: ${k}`);
  assert.deepEqual(missing, []);
});

test('every English text keeps the {values} of its key and is used', () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const all = [...JS, ...HTML, ...dir('tunings')].map((f) => norm(read(f))).join('\n');
  const used = new Set([...JS.flatMap((f) => keysOfJs(read(f))), ...HTML.flatMap((f) => keysOfHtml(read(f)))]);
  const bad = Object.entries(EN).filter(([k, v]) => typeof v !== 'string' || vars(k) !== vars(v) || /\u2014/.test(v)).map(([k]) => k);
  const unused = Object.keys(EN).filter((k) => !used.has(k) && !all.includes(k));
  assert.deepEqual(bad, []);
  assert.deepEqual(unused, []);
});
