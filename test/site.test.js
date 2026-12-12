import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TEXTS, interestReport } from '../site/content.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const text = (p) => read(p).toString().replace(/\r\n/g, '\n');
const html = text('site/index.html');
const TEXT_FILES = readdirSync(new URL('../site/', import.meta.url), { recursive: true })
  .filter((f) => /\.(html|css|js|svg)$/.test(f)).map((f) => `site/${f}`);

test('TEXTS: French and English have the same keys, no empty text', () => {
  assert.deepEqual(Object.keys(TEXTS.en).sort(), Object.keys(TEXTS.fr).sort());
  for (const l of ['fr', 'en']) for (const [k, v] of Object.entries(TEXTS[l])) assert.ok(v.trim(), `${l}.${k}`);
});

test('TEXTS: each data-i18n and data-i18n-label of index.html has a text', () => {
  const keys = [...html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 30);
  for (const k of keys) assert.ok(k in TEXTS.fr, k);
});

test('tokens.css is the copy of the tokens of app/style.css', () => {
  const tokens = text('site/tokens.css').split('\n').slice(1).join('\n');
  assert.ok(tokens.length > 1000);
  assert.ok(text('app/style.css').includes(tokens));
});

test('site/: no em dash, no "la valiha"', () => {
  assert.ok(TEXT_FILES.includes('site/index.html') && TEXT_FILES.includes('site/site.js'));
  for (const f of TEXT_FILES) {
    const s = text(f);
    assert.ok(!s.includes('\u2014'), `em dash in ${f}`);
    assert.ok(!/la valiha/i.test(s), `"la valiha" in ${f}`);
  }
});

test('index.html: no inline script (CSP script-src self)', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(scripts.length > 0);
  for (const s of scripts) assert.match(s, /\ssrc="/);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
});

test('brand files and apple-touch-icon are copies of app/', () => {
  for (const f of ['brand/emblem.svg', 'brand/horizontal.svg', 'brand/horizontal-dark.svg', 'apple-touch-icon.png']) {
    assert.ok(read(`site/${f}`).equals(read(`app/${f}`)), f);
  }
});

test('interestReport: the body that api/feedback takes', () => {
  for (const lang of ['fr', 'en']) {
    const r = interestReport({ email: '  a@b.mg ', ms: 4200.6, lang });
    assert.match(r.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.equal(r.kind, 'idea');
    assert.equal(r.page, 'studio');
    assert.equal(r.lang, lang);
    assert.equal(r.context, null);
    assert.equal(r.email, 'a@b.mg');
    assert.equal(r.hp, '');
    assert.equal(r.ms, 4201);
    assert.ok(Number.isInteger(r.ms));
    assert.ok(r.text.length >= 10 && r.text.length <= 4000);
  }
  assert.equal(interestReport({ ms: 0, lang: 'fr' }).text, "Classes en ligne : ça m'intéresse (depuis valiha.mg).");
  assert.equal(interestReport({ ms: 0, lang: 'en' }).text, 'Online classes: I am interested (from valiha.mg).');
  assert.deepEqual(interestReport({ ms: 3000, lang: 'en', hp: 'x', id: 'i' }),
    { id: 'i', kind: 'idea', text: 'Online classes: I am interested (from valiha.mg).', email: '', page: 'studio', lang: 'en', context: null, hp: 'x', ms: 3000 });
});

test('index.html: each data-video is a known clip, the library has none', () => {
  const clips = [...html.matchAll(/data-video="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(clips, ['p1-ecran', 'p2-micro', 'p3-partage', 'p4-impro', 'p5-valiha', 'p6-cours']);
  const lib = html.indexOf('id="p-lib"');
  assert.ok(lib > 0);
  assert.ok(!html.slice(lib, html.indexOf('</section>', lib)).includes('data-video'));
});
