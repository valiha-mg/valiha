// Share video of a take: the screen of the take played again, with the real components. The journal of the take
// (app.js: the calls of the ring, the bumps of the membrane, the song time of each frame, the notes and their grades)
// goes to hidden copies of ring.js, membrane.js and radial.js, at the times of the sound of the take. makePoster gives
// a still image instead.
//
// Render of one frame: the copy of the ring is in a hidden iframe with the style sheets of the page and the chosen
// theme, so that the CSS of the screen applies as it is. Its CSS animations and transitions are paused and set to the
// time of the take (drive). The svg goes to an image with the computed style of each element written in it (an svg in
// an image sees no style sheet), the text of the svg is drawn on the canvas with the fonts of the page (an svg in an
// image has no web font). The part of the svg that never changes (tube, rosette, pair zones) is drawn once.
import { createMembrane, noteToken, lift, tapLevel, ATTACK, END } from './membrane.js';
import { createRing } from './ring.js';
import { createRadial, zapAt, sparks, rgb, ZAP } from './radial.js';
import { clockText } from './record.js';
import { noteName } from './tuning.js';
import { t, lang } from './i18n.js';
import { bandAt, syllableNotes } from './lyrics.js';

const FPS = 30;
// H.264 first: WhatsApp and the iPhone play it. A plain 'video/mp4' comes last: Chromium with no H.264 puts VP9 in it,
// which the iPhone does not play; Safari, with no WebM, records H.264 there.
const MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const LEAD = 0.1, TAIL = 0.5; // s. Silence before the sound starts, and after it ends.
const NS = 'http://www.w3.org/2000/svg';
const BOX = 700; // Units of ring.js (viewBox 600) in the scene: the radial lanes go 350 units out from the centre.
export const PRE = 2000; // ms. A light, a bump or a finger this long before the trim still shows at its start.
const STATE = new Set(['guide', 'mark', 'notes', 'waiting', 'lyrics']); // Journal entries that set a state (the last one counts).
const DEBUG = () => globalThis.localStorage?.getItem('valiha.debug') === 'video';

// { mime, ext } of the first format that the browser can record, else null.
export function videoFormat(win = globalThis) {
  const MR = win.MediaRecorder;
  if (typeof MR?.isTypeSupported !== 'function' || typeof win.HTMLCanvasElement?.prototype?.captureStream !== 'function') return null;
  const mime = MIMES.find((m) => MR.isTypeSupported(m));
  return mime ? { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' } : null;
}

// The options of the render. s: the settings (settings.js); s.video holds the choices that the learner made in the
// dialog of a take, the other options are as the screen was at the stop of the take. dark: the system theme is dark.
// l: the interface language. acc: the accuracy of a lesson of the take (0 to 1), else null. listened: a lesson played
// in listen mode during the take. The title comes from the field "Titre".
// names: the note names on the ring. centre: the note played at the centre. membrane. lights: the radial effects and
// the flash of the strings. guide: the palms and the finger markers on the ring. pics: the hand pictures. arrival: 'out' | 'in' | 'none'
// (no radial lanes). theme: 'light' | 'dark'. format: 'square' | 'vertical'. place: 'under' | 'top' | 'bottom', the place of the
// title, the subtitle and "Joué par" (layout). subtitle: null gives the default
// subtitle in the language of the video (videoWords), "" no line. by: "Joué par" (empty: no line). duration: the
// length of the take at the bottom. lyrics: the band of the lyrics over the ring, for a take of a lesson with lyrics.
// lang: 'fr' | 'en', the language of the note names and of the fixed words of the
// video (never of the title and of a subtitle that the learner wrote).
export function videoOptions(s, { dark = false, l = lang, acc = null, listened = false } = {}) {
  return {
    names: true, centre: true, membrane: s.effects, lights: s.effects, guide: s.handGuide, pics: s.handPictures,
    arrival: s.arrival === 'in' ? 'in' : 'out', theme: s.theme === 'system' ? (dark ? 'dark' : 'light') : s.theme,
    format: 'square', place: 'under', by: '', duration: true, lyrics: true, lang: l, ...s.video, title: '', subtitle: null, acc, listened,
  };
}

// The place of each part, in px. unit: px per unit of ring.js. cx, cy: the centre of the ring. The scene (BOX units,
// the ring and its radial lanes) takes 80 % of the width in the square format, 92 % in the vertical one. title: the
// baseline and the font size of the title. sub, by: the font size of the subtitle and of "Joué par", each LINE times
// its size under the line before. foot: the line of the duration and the signature, at the bottom. lyrics: the band of
// the lyrics (band: its top and the font size of its line, BAND times this size high) goes over the scene; in the
// square format the scene is smaller by its height, so that the text keeps its place. With no lyrics, band is null.
// place: where the title, the subtitle and "Joué par" go. 'under': under the scene, from the left margin; vertical, the
// scene and the text are in the middle of the height above the foot line. 'top': centred at the top, the scene under
// them. 'bottom': centred just above the foot line, the scene over them. align: 'left' or 'center' for these texts.
export const LINE = 1.45, BAND = 3.1;
export function layout(format = 'square', lyrics = false, place = 'under') {
  const v = format === 'vertical', W = 1080, H = v ? 1920 : 1080, size = v ? 56 : 36, b = lyrics ? BAND * size : 0;
  const unit = ((v ? 0.92 : 0.8) * W - (v ? 0 : b)) / BOX, margin = v ? 90 : 64, top0 = v ? margin : 20;
  const title = v ? 68 : 40, sub = v ? 46 : 26, by = v ? 40 : 24, foot = { y: H - (v ? 100 : 28), size: v ? 36 : 24 };
  // gap: from the scene to the baseline of the title (0.8 of it over the title, 0.5 between the text and the scene).
  const scene = b + BOX * unit, words = LINE * (sub + by), gap = 1.3 * title, room = foot.y - 2 * foot.size;
  let top, y; // The top of the scene (the band first) and the baseline of the title.
  if (place === 'top') {
    y = top0 + 0.8 * title;
    const end = y + words + 0.5 * title;
    top = v ? end + (room - end - scene) / 2 : end;
  } else if (place === 'bottom') {
    top = Math.max(top0, top0 + (room - words - gap - scene - top0) / 2);
    y = Math.max(room - words, top + scene + gap);
  } else {
    top = v ? (room - scene - gap - words) / 2 : 20;
    y = top + scene + gap;
  }
  return {
    W, H, unit, cx: W / 2, cy: top + b + (BOX / 2) * unit, margin, band: lyrics ? { y: top, size } : null,
    title: { y, size: title }, sub: { size: sub }, by: { size: by }, foot, align: place === 'under' ? 'left' : 'center',
  };
}

// The part [fromMs, toMs) of the journal of a take, in ms from fromMs. view: { entries: [[ms, kind, args]], frames:
// [ms, songTime, ms, songTime, ...] } (app.js). Before fromMs: the last entry of each state, the last grade of each
// note, and the lights, bumps and fingers of the last PRE ms. Frames: from the last one at or before fromMs to the
// first one at or after toMs. Entries come out sorted by time.
export function sliceJournal(view, fromMs, toMs) {
  if (!view) return { entries: [], frames: [] };
  const last = new Map(), kept = [];
  for (const e of view.entries) {
    const [ms, k, a] = e;
    if (ms >= toMs) continue;
    if (ms < fromMs) {
      const key = STATE.has(k) ? k : k === 'grade' ? `grade ${a[0]}` : null;
      if (key) { if (!(last.get(key)?.[0] > ms)) last.set(key, e); continue; }
      if (ms < fromMs - PRE) continue;
    }
    kept.push(e);
  }
  const entries = [...last.values(), ...kept].map(([ms, k, a]) => [ms - fromMs, k, a]).sort((p, q) => p[0] - q[0]);
  const f = view.frames, frames = [];
  for (let j = 0; j < f.length; j += 2) {
    if (j + 2 < f.length && f[j + 2] <= fromMs) continue;
    frames.push(f[j] - fromMs, f[j + 1]);
    if (f[j] >= toMs) break;
  }
  return { entries, frames };
}

// The song time at ms of the frames of sliceJournal, null with no frame. Between two frames less than 0.1 s apart the
// time moves on in a line; a longer gap (a pause) keeps the time of the frame before.
export function songTime(frames, ms) {
  const n = frames.length / 2;
  if (!n) return null;
  if (ms < frames[0]) return frames[1];
  const lo = frameBefore(frames, ms), m0 = frames[2 * lo], t0 = frames[2 * lo + 1];
  if (lo + 1 >= n || frames[2 * lo + 2] - m0 >= 100) return t0;
  return t0 + ((ms - m0) / (frames[2 * lo + 2] - m0)) * (frames[2 * lo + 3] - t0);
}
// The index of the last frame at or before ms (0 when ms is before the first frame).
function frameBefore(frames, ms) {
  let lo = 0, hi = frames.length / 2 - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[2 * mid] <= ms) lo = mid; else hi = mid - 1; }
  return lo;
}

// The ms of the trim when the song time (songTime) last came to `start` (s), at or before ms: the start of the hit
// animation of a syllable in the video, on the clock of the video. -Infinity when the song time at ms is before start,
// when it came there before the first frame, by a jump, or more than `within` ms before ms (the search stops there).
export function reachedAt(frames, ms, start, within) {
  const now = songTime(frames, ms);
  if (now === null || now < start || ms < frames[0]) return -Infinity;
  let b = ms, sb = now;
  for (let i = frameBefore(frames, ms); i >= 0 && b >= ms - within; i--) {
    const a = frames[2 * i], sa = frames[2 * i + 1];
    // Between frame i and the point after it: a line, or a step at the next frame after a pause (as songTime). A jump
    // of the song time (a seek, more than 0.5 s) starts no animation, as on the screen.
    if (sa < start) return sb - sa > 0.5 ? -Infinity : frames[2 * i + 2] - a < 100 ? a + ((start - sa) / (sb - sa)) * (b - a) : b;
    b = a; sb = sa;
  }
  return -Infinity;
}

// The scene at t seconds: the last note that started and still sounds, and its scale (1 to 1.35), for the note at the
// centre. levels[i]: the bump of string i, from its last note that started.
export function frameAt(events, t, n) {
  const last = new Array(n).fill(null);
  for (const e of events) {
    const s = e.ms / 1000;
    if (s <= t && e.string >= 0 && e.string < n && (!last[e.string] || s >= last[e.string].ms / 1000)) last[e.string] = e;
  }
  const levels = new Float64Array(n);
  let centre = null, start = -Infinity;
  last.forEach((e, i) => {
    if (!e) return;
    const dt = t - e.ms / 1000;
    if (dt > ATTACK && tapLevel(dt) < END) return;
    levels[i] = tapLevel(dt) * lift((e.velocity ?? 100) / 127);
    if (e.ms / 1000 > start) { start = e.ms / 1000; centre = { string: i, scale: 1 + 0.35 * levels[i] }; }
  });
  return { levels, centre };
}

// The emblem, loaded once. emblemReady() resolves when it is loaded or failed: with no emblem, the words stay alone.
let emblem = null, emblemImg = null;
function emblemReady() {
  emblem ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { emblemImg = img; resolve(); };
    img.onerror = () => resolve();
    img.src = new URL('../brand/emblem.svg', import.meta.url).href;
  });
  return emblem;
}

// text, cut with an ellipsis to fit in w px with the current font.
function fit(x, text, w) {
  if (x.measureText(text).width <= w) return text;
  let k = text.length;
  while (k > 0 && x.measureText(`${text.slice(0, k).trimEnd()}…`).width > w) k--;
  return `${text.slice(0, k).trimEnd()}…`;
}

// The computed style of the svg that an image needs. Text is not in the image (textSpecs).
const PROPS = ['display', 'visibility', 'opacity', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'transform', 'transform-origin', 'transform-box', 'vector-effect'];
// Initial values: left out of the image when no attribute of the element sets another value, so that the text is short.
const INITIAL = { display: 'inline', visibility: 'visible', opacity: '1', 'fill-opacity': '1', 'stroke-opacity': '1', 'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter', 'stroke-dasharray': 'none', 'vector-effect': 'none' };
const isText = (e) => e.closest('text, title') !== null;

// The svg text of one node of the stage, each element with its computed style. A text gives "" (textSpecs).
function nodeSvg(node, win) {
  if (isText(node)) return '';
  const copy = node.cloneNode(true), from = [node, ...node.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((e, k) => {
    const d = to[k];
    if (isText(e)) { d.remove(); return; }
    const cs = win.getComputedStyle(e), moved = cs.transform !== 'none', style = [];
    for (const p of PROPS) {
      const v = cs.getPropertyValue(p);
      // A transform attribute can compute to 'none' in some browsers: it then stays as an attribute.
      if (!v || (v === INITIAL[p] && !e.hasAttribute(p)) || (!moved && p.startsWith('transform'))) continue;
      style.push(`${p}:${v}`);
    }
    d.setAttribute('style', style.join(';'));
    d.removeAttribute('class');
  });
  return new XMLSerializer().serializeToString(copy);
}

// The svg of the scene (BOX units, px wide) around the svg texts of the nodes. The ring is in its own viewport of
// origin 0, 0, as on the screen: the hand markers turn about 300, 300 of its view box.
const sceneSvg = (inner, px) => `<svg xmlns="${NS}" viewBox="${(600 - BOX) / 2} ${(600 - BOX) / 2} ${BOX} ${BOX}" width="${px}" height="${px}">`
  + `<svg width="600" height="600" viewBox="0 0 600 600" overflow="visible">${inner}</svg></svg>`;

// An image of an svg text, or null.
function toImage(text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), img = new Image();
  return new Promise((resolve) => {
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

// The <text> of a node (the node itself or in it) as paintTexts draws them: computed fill, font, opacity and transform
// (the pulse of a note name). A text is its words and one <tspan> (the octave), as ring.js and hands.js write it.
// skip(text): true for a text that the options take out. A hidden text (CSS) gives nothing.
let pen = null; // A canvas context to measure the words.
function textSpecs(node, win, skip) {
  pen ??= document.createElement('canvas').getContext('2d');
  const out = [];
  for (const el of node.tagName === 'text' ? [node] : node.querySelectorAll('text')) {
    if (skip(el) || el.checkVisibility?.({ visibilityProperty: true }) === false) continue;
    const cs = win.getComputedStyle(el), sub = el.querySelector('tspan'), ss = sub && win.getComputedStyle(sub);
    if (cs.fill === 'none' || cs.display === 'none') continue;
    const font = (c) => `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const words = el.firstChild?.nodeType === 3 ? el.firstChild.nodeValue : '', small = sub?.textContent ?? '';
    const X = el.x.baseVal[0]?.value ?? 0, Y = el.y.baseVal[0]?.value ?? 0, dy = sub?.dy.baseVal[0]?.value ?? 0;
    pen.font = font(cs);
    const w = pen.measureText(words).width;
    let ws = 0;
    if (ss) { pen.font = font(ss); ws = pen.measureText(small).width; }
    let m = null;
    if (cs.transform !== 'none') {
      const b = cs.transformBox === 'fill-box' ? el.getBBox() : { x: 0, y: 0 }, [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
      m = { px: b.x + ox, py: b.y + oy, matrix: new DOMMatrix(cs.transform) };
    }
    const x0 = X - (cs.textAnchor === 'middle' ? (w + ws) / 2 : cs.textAnchor === 'end' ? w + ws : 0);
    out.push({ alpha: Number(cs.opacity), m, font: font(cs), fill: cs.fill, words, x0, Y,
      sub: ss && { font: font(ss), fill: ss.fill, text: small, x: x0 + w, y: Y + dy } });
  }
  return out;
}

// The texts of textSpecs on the canvas x (in units of ring.js).
function paintTexts(x, specs) {
  for (const s of specs) {
    x.save();
    x.globalAlpha = s.alpha;
    if (s.m) {
      const { px, py, matrix: k } = s.m;
      x.translate(px, py);
      x.transform(k.a, k.b, k.c, k.d, k.e, k.f);
      x.translate(-px, -py);
    }
    x.textAlign = 'left';
    x.textBaseline = 'alphabetic';
    if (s.sub) { x.font = s.sub.font; x.fillStyle = s.sub.fill; x.fillText(s.sub.text, s.sub.x, s.sub.y); }
    x.font = s.font;
    x.fillStyle = s.fill;
    x.fillText(s.words, s.x0, s.Y);
    x.restore();
  }
}

// The copy of the screen in a hidden iframe, which replays the journal. The scene of a take: tuning (the valiha of the
// learner), view (sliceJournal), events (strings played, ms from the trim), samples (Int16Array of the trim) and rate
// (the membrane of a string heard on the microphone follows them), durationS, options (videoOptions with the title).
// Returns { draw(canvas, ms), close() }.
async function createStage(scene) {
  const o = scene.options, root = document.documentElement, frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // Rendered (so that its CSS runs and its texts have a box) but out of the window.
  Object.assign(frame.style, { position: 'fixed', left: '-30000px', top: '0', width: '1080px', height: '1080px', border: '0', pointerEvents: 'none' });
  const attrs = ['hands', 'chromatic'].filter((k) => k in root.dataset).map((k) => ` data-${k}="${root.dataset[k]}"`).join('');
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${l.href}">`).join('');
  const cls = ['app', !o.guide && 'no-hands', !o.pics && 'no-handpics', !o.lights && 'nolights'].filter(Boolean).join(' ');
  frame.srcdoc = `<!doctype html><html data-theme="${o.theme}"${attrs}><head>${sheets}<style>.nolights .str .glow { display: none; } /* The pair zones are touch zones, not music. */ #ring .pair { display: none !important; }</style></head>`
    + `<body><div class="${cls}"><div class="tube"><svg id="ring" viewBox="0 0 600 600"></svg></div></div></body></html>`;
  const loaded = new Promise((resolve) => { frame.onload = resolve; });
  document.body.append(frame);
  try {
    await loaded;
    return await replay(frame, scene);
  } catch (e) {
    frame.remove();
    throw e;
  }
}
// The stage in the loaded iframe frame.
async function replay(frame, { tuning, view, events, samples, rate, durationS, options: o }) {
  const sung = o.lyrics && view.entries.some(([, k, a]) => k === 'lyrics' && a[0].length);
  const L = layout(o.format, sung, o.place), px = Math.round(BOX * L.unit);
  const win = frame.contentWindow, doc = frame.contentDocument, svg = doc.getElementById('ring');
  let clock = 0; // ms of the replay: the time of the entry that applies, then the time of the frame.
  const ring = createRing(svg, tuning, { name: [], hand: [] }, o.lang, () => clock);
  const membrane = o.membrane ? createMembrane(svg, tuning, () => clock / 1000) : null;
  const cs = win.getComputedStyle(doc.querySelector('.tube')), token = (k) => cs.getPropertyValue(`--${k}`).trim();
  const C = Object.fromEntries(['bg', 'fg', 'muted', 'lane', 'glow', ...['do', 're', 'mi', 'fa', 'sol', 'la', 'si'].map((n) => `note-${n}`)].map((k) => [k, token(k)]));
  const font = win.getComputedStyle(doc.body).fontFamily, mono = token('font-mono') || 'monospace';
  const lanes = document.createElement('canvas');
  const radial = o.arrival === 'none' ? null : createRadial(lanes, svg, tuning, C, false, px);
  await Promise.all([emblemReady(), document.fonts?.load(`600 48px ${font}`)?.catch(() => {}),
    sung && document.fonts?.load(`700 20px ${mono}`)?.catch(() => {})]);

  // The static layer (all before the membrane or the hands), drawn once, and the layer of each frame.
  const kids = [...svg.children], cut = kids.findIndex((k) => k.matches('g.membrane, g.rot'));
  const still = kids.slice(0, cut), moving = () => [...svg.children].slice(cut);
  const skip = (el) => (el.closest('.handcap') ? !o.pics : !o.names);
  const base = document.createElement('canvas');
  base.width = base.height = px;
  const img = await toImage(sceneSvg(still.map((n) => nodeSvg(n, win)).join(''), px)), bx = base.getContext('2d');
  if (img) bx.drawImage(img, 0, 0, px, px);
  bx.setTransform(px / BOX, 0, 0, px / BOX, ((BOX - 600) / 2) * (px / BOX), ((BOX - 600) / 2) * (px / BOX));
  paintTexts(bx, still.flatMap((n) => textSpecs(n, win, skip)));

  // Cache of the layer of each frame: the svg text and the texts of each top node of the svg. A node is made again
  // only when it changed: a mutation in it (class, style, path), or an animation in it (running or just ended).
  const parts = new Map(), dirty = new Set();
  const topOf = (n) => { while (n && n.parentNode !== svg) n = n.parentNode; return n; };
  const mark = (records) => { for (const r of records) if (r.target === svg) parts.clear(); else dirty.add(topOf(r.target)); };
  const watch = new win.MutationObserver(mark);
  watch.observe(svg, { subtree: true, attributes: true, childList: true, characterData: true });
  const part = (n) => {
    if (dirty.has(n) || !parts.has(n)) parts.set(n, { svg: nodeSvg(n, win), texts: textSpecs(n, win, skip) });
    return parts.get(n);
  };
  let lastSvg = '', lastImg = null;

  // Animations: each one starts at the replay time when it shows up, and stays paused at the time of the frame.
  const started = new Map();
  const catchUp = () => { for (const a of doc.getAnimations()) if (!started.has(a)) { started.set(a, clock); a.pause(); } };
  const drive = (ms) => {
    for (const [a, from] of started) {
      const at = ms - from;
      dirty.add(topOf(a.effect?.target));
      // idle: the CSS dropped it (a new flash of the same string); setting its time would play it again.
      if (a.playState === 'idle' || at > (a.effect?.getComputedTiming().endTime ?? 0)) { a.cancel(); started.delete(a); }
      else a.currentTime = Math.max(0, at);
    }
  };
  catchUp();

  const E = view.entries, frames = view.frames, grades = new Map(), gradeAt = new Map();
  let next = 0, notes = [], beat = 0, waiting = new Set(), fed = 0, lyrics = null;
  // The lyrics of a lesson (journal entry 'lyrics': the aligned lines and the notes of the lesson) and the colour of
  // each syllable: the note of the highest string of its onset, as on the screen.
  const sing = ([aligned, all]) => {
    const midi = (n) => tuning.strings[n.string]?.midi ?? -1;
    lyrics = sung && aligned.length ? { aligned, colors: syllableNotes(aligned, all).map((l) => l.map((ns) => {
      const m = Math.max(-1, ...ns.map(midi));
      return m < 0 ? null : C[`note-${noteToken(m)}`];
    })) } : null;
  };
  const apply = (ms) => {
    for (; next < E.length && E[next][0] <= ms; next++) {
      const [at, k, a] = E[next];
      clock = at;
      if (k === 'bump') { membrane?.pluck(a[0], a[1], a[2]); ring.pulse(a[0], lift(a[1])); }
      else if (k === 'notes') [notes, beat] = a;
      else if (k === 'waiting') waiting = new Set(a);
      else if (k === 'lyrics') sing(a);
      else if (k === 'grade') { grades.set(a[0], a[1]); gradeAt.set(a[0], at / 1000); }
      else ring[k]?.(...a);
      catchUp();
    }
    clock = ms;
  };
  // The samples of the trim up to ms, for the membrane of the strings heard on the microphone.
  const feed = (ms) => {
    const end = Math.min(samples?.length ?? 0, Math.round((ms / 1000) * rate)), start = Math.max(fed, end - 4096);
    if (membrane && end > start) membrane.samples(Float32Array.from(samples.subarray(start, end), (v) => v / 32768), rate);
    fed = end;
  };

  return {
    // The frame at ms of the trim, on the canvas (its size is set here).
    async draw(canvas, ms) {
      apply(ms);
      feed(ms);
      membrane?.draw();
      catchUp();
      drive(ms);
      mark(watch.takeRecords());
      const layer = moving().map(part), text = sceneSvg(layer.map((q) => q.svg).join(''), px);
      dirty.clear();
      if (text !== lastSvg) { lastSvg = text; lastImg = await toImage(text); } // Nothing moved: the same image.
      const top = lastImg, song = songTime(frames, ms);
      radial?.draw(song ?? 0, song === null ? [] : notes, (id) => grades.get(id) ?? null, ms / 1000,
        { mode: o.arrival, waiting, beat, effects: o.lights, gradeAt: (id) => gradeAt.get(id) });
      if (canvas.width !== L.W || canvas.height !== L.H) { canvas.width = L.W; canvas.height = L.H; }
      const x = canvas.getContext('2d'), left = L.cx - (BOX / 2) * L.unit, y0 = L.cy - (BOX / 2) * L.unit;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalAlpha = 1;
      x.fillStyle = C.bg;
      x.fillRect(0, 0, L.W, L.H);
      x.drawImage(base, left, y0, px, px);
      if (top) x.drawImage(top, left, y0, px, px);
      x.setTransform(L.unit, 0, 0, L.unit, L.cx - 300 * L.unit, L.cy - 300 * L.unit); // Units of ring.js.
      paintTexts(x, layer.flatMap((q) => q.texts));
      x.setTransform(1, 0, 0, 1, 0, 0);
      if (radial) x.drawImage(lanes, left, y0, px, px);
      if (o.centre) centre(x, L, tuning, frameAt(events, ms / 1000, tuning.strings.length).centre, C, font, o.lang);
      if (lyrics && song !== null) band(x, L, lyrics, song, C, font, mono, o.lights ? (start) => (ms - reachedAt(frames, ms, start, ZAP * 1000)) / 1000 : null);
      texts(x, L, o, C, font, durationS);
    },
    close: () => { watch.disconnect(); frame.remove(); },
  };
}

// The note at the centre of the ring: its name in its colour, the octave smaller in the muted colour.
function centre(x, L, tuning, c, C, font, l) {
  if (!c) return;
  const str = tuning.strings[c.string], s = { ...noteName(Math.round(str.pitch ?? str.midi), l), midi: str.midi }, big = 48 * c.scale * L.unit, small = big * 0.6;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.font = `600 ${big}px ${font}`;
  const wn = x.measureText(s.name).width;
  x.font = `600 ${small}px ${font}`;
  const wo = x.measureText(String(s.octave)).width, x0 = L.cx - (wn + wo) / 2, y0 = L.cy + big * 0.35;
  x.fillStyle = C.muted;
  x.fillText(String(s.octave), x0 + wn, y0 + small * 0.3);
  x.font = `600 ${big}px ${font}`;
  x.fillStyle = C[`note-${noteToken(s.midi)}`];
  x.fillText(s.name, x0, y0);
}

// The band of the lyrics at the song time t, centred over the scene, as on the screen (style.css, .lyrband): the line
// with its chords over the syllables, the syllable of t underlined, then the next line in --fg at 60 % with no chord. The
// syllables that started take the colour of their note (as in listen mode: no grade in a video). A line too wide gets a
// smaller font, never cut. ageOf(start): the seconds of video since the song time came to start, for the hit animation
// of a syllable that started (zapAt and sparks, as on the screen); null: no animation (option "Lumières" off).
function band(x, L, lyr, t, C, font, mono, ageOf) {
  const { first, line, syllable } = bandAt(lyr.aligned, t);
  if (first < 0) return;
  const w = L.W - 2 * L.margin, size = L.band.size, chordY = L.band.y + 0.55 * size, lineY = chordY + 0.14 * size + 0.8 * size;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  // The font size for a text that is `wide` px wide at size s: smaller when it is wider than w.
  const fitted = (s, wide) => (wide > w ? (s * w) / wide : s);
  const dark = rgb(C.fg).reduce((m, v) => m + v, 0) / 3 > 128; // As radial.js: light text, dark theme.
  const cur = lyr.aligned[first], parts = cur.syllables.map((s) => ({ s, text: (s.space ? ' ' : '') + s.text }));
  x.font = `600 ${size}px ${font}`;
  const s1 = fitted(size, x.measureText(parts.map((p) => p.text).join('')).width);
  x.font = `600 ${s1}px ${font}`;
  let at = L.cx - x.measureText(parts.map((p) => p.text).join('')).width / 2;
  parts.forEach(({ s, text }, si) => {
    const lead = s.space ? x.measureText(' ').width : 0, wide = x.measureText(text).width;
    const hit = s.start !== null && s.start <= t && lyr.colors[first][si], color = hit || C.fg;
    if (s.chord) {
      x.font = `700 ${0.55 * s1}px ${mono}`;
      x.fillStyle = C.muted;
      x.fillText(s.chord, at + lead, chordY);
      x.font = `600 ${s1}px ${font}`;
    }
    // The hit animation: the text grows from its centre, glows and shakes (1 px at 20 px), bolts jump out of it.
    const seed = first * 101 + si, z = hit && ageOf ? zapAt(ageOf(s.start), seed) : null;
    const cx = at + (lead + wide) / 2, cy = lineY - 0.35 * s1;
    x.save();
    if (z) {
      x.translate(cx + (z.jolt[0] * s1) / 20, cy + (z.jolt[1] * s1) / 20);
      x.scale(z.scale, z.scale);
      x.translate(-cx, -cy);
      x.shadowColor = color;
      x.shadowBlur = 0.7 * z.glow * s1;
    }
    x.fillStyle = color;
    x.fillText(s.text, at + lead, lineY);
    x.shadowBlur = 0;
    if (first === line && si === syllable) x.fillRect(at + lead, lineY + 0.18 * s1, wide - lead, Math.max(2, 0.1 * s1));
    x.restore();
    if (z) sparks(x, cx, cy, wide - lead, 1.15 * s1, color, z.spark, seed, dark);
    at += wide;
  });
  const nx = lyr.aligned[first + 1];
  if (!nx) return;
  x.font = `400 ${0.7 * size}px ${font}`;
  const s2 = fitted(0.7 * size, x.measureText(nx.text).width);
  x.font = `400 ${s2}px ${font}`;
  x.fillStyle = C.fg;
  x.globalAlpha = 0.6; // As .lyrband .nx: --muted is too dark in the dark theme.
  x.textAlign = 'center';
  x.fillText(nx.text, L.cx, lineY + 0.3 * size + 0.95 * 0.7 * size);
  x.globalAlpha = 1;
}

// The subtitle and the "Joué par" line of the video, in its language. The default subtitle (subtitle null): the
// accuracy of the lesson of the take, else "Écoute de la leçon" after listen mode, else none. A text of the learner
// stays as it is.
export const videoWords = (o) => ({
  subtitle: o.subtitle ?? (o.acc !== null && o.acc !== undefined
    ? t('Précision {acc}', { acc: t('{n} %', { n: Math.round(100 * o.acc) }, o.lang) }, o.lang)
    : o.listened ? t('Écoute de la leçon', null, o.lang) : ''),
  by: o.by ? t('Joué par {name}', { name: o.by }, o.lang) : '',
});

// The texts: the title on one line, the subtitle and "Joué par" when they have a text, then the
// duration and the signature (emblem and "valiha.mg").
function texts(x, L, o, C, font, durationS) {
  const m = L.margin, w = L.W - 2 * m;
  x.textBaseline = 'alphabetic';
  x.textAlign = L.align;
  const tx = L.align === 'center' ? L.cx : m;
  let y = L.title.y;
  x.font = `600 ${L.title.size}px ${font}`;
  x.fillStyle = C.fg;
  x.fillText(fit(x, o.title ?? '', w), tx, y);
  const words = videoWords(o);
  for (const [line, f] of [[words.subtitle, L.sub], [words.by, L.by]]) {
    if (!line) continue;
    y += f.size * LINE;
    x.font = `400 ${f.size}px ${font}`;
    x.fillStyle = C.muted;
    x.fillText(fit(x, line, w), tx, y);
  }
  x.textAlign = 'left';
  const f = L.foot;
  if (o.duration) {
    x.font = `400 ${f.size}px ${font}`;
    x.fillStyle = C.muted;
    x.fillText(clockText(Math.round(durationS)), m, f.y);
  }
  x.font = `600 ${f.size}px ${font}`;
  x.fillStyle = C.fg;
  x.textAlign = 'right';
  x.fillText('valiha.mg', L.W - m, f.y);
  if (emblemImg) {
    const e = f.size * 1.4, ex = L.W - m - x.measureText('valiha.mg').width - f.size * 0.4 - e;
    x.drawImage(emblemImg, ex, f.y - f.size * 0.35 - e / 2, e, e);
  }
}

const abortError = () => new DOMException('The video was stopped.', 'AbortError');
const debug = (what, ms, n) => { if (DEBUG() && n) console.log(`valiha video: ${what}, ${n} frames, ${(ms / n).toFixed(1)} ms per frame`); };

// The video of the take, made in real time (it takes as long as the sound). wav: the trimmed take (Blob).
// ponytail: requestAnimationFrame stops in a hidden tab, so the video freezes there; a worker clock if users need it.
export async function makeVideo({ canvas, wav, onProgress = () => {}, signal, ...scene } = {}) {
  const format = videoFormat();
  if (!format) throw new DOMException('No video format.', 'NotSupportedError');
  if (signal?.aborted) throw abortError();
  const ctx = new AudioContext(), staged = createStage(scene);
  let raf = 0, stream = null, cost = 0, count = 0;
  try {
    const [buffer, stage] = await Promise.all([wav.arrayBuffer().then((b) => ctx.decodeAudioData(b)), staged]);
    if (signal?.aborted) throw abortError();
    await ctx.resume();
    await stage.draw(canvas, 0);
    const src = ctx.createBufferSource(), dest = ctx.createMediaStreamDestination();
    src.buffer = buffer;
    src.connect(dest);
    stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: scene.options.format === 'vertical' ? 4e6 : 2.5e6 });
    const chunks = [];
    return await new Promise((resolve, reject) => {
      let stopped = false;
      const abort = () => {
        stopped = true;
        cancelAnimationFrame(raf);
        if (rec.state !== 'inactive') rec.stop();
        reject(abortError());
      };
      signal?.addEventListener('abort', abort, { once: true });
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onerror = (e) => { signal?.removeEventListener('abort', abort); reject(e.error ?? new DOMException('Recording failed.', 'UnknownError')); };
      rec.onstop = () => {
        signal?.removeEventListener('abort', abort);
        debug('make', cost, count);
        if (!stopped) resolve(new Blob(chunks, { type: format.mime }));
      };
      const t0 = ctx.currentTime + LEAD, end = buffer.duration + TAIL;
      const frame = async () => {
        const t = Math.max(0, ctx.currentTime - t0), p = performance.now();
        try {
          await stage.draw(canvas, t * 1000);
        } catch (e) {
          stopped = true;
          if (rec.state !== 'inactive') rec.stop();
          reject(e);
          return;
        }
        cost += performance.now() - p;
        count++;
        if (stopped) return;
        onProgress(Math.min(1, t / end));
        if (t >= end) rec.stop();
        else raf = requestAnimationFrame(frame);
      };
      rec.start();
      src.start(t0);
      raf = requestAnimationFrame(frame);
    });
  } finally {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((track) => track.stop());
    staged.then((stage) => stage.close(), () => {});
    ctx.close().catch(() => {});
  }
}

// The share card on the canvas: the scene at the top of the strongest note (t = 0 with no note). It is also the
// preview of the video before it is made.
export async function drawPoster({ canvas, ...scene }) {
  const top = scene.events.reduce((a, e) => (!a || (e.velocity ?? 100) > (a.velocity ?? 100) ? e : a), null);
  const stage = await createStage(scene), p = performance.now();
  try {
    await stage.draw(canvas, top ? top.ms + ATTACK * 1000 : 0);
    debug('poster', performance.now() - p, 1);
  } finally {
    stage.close();
  }
}

// The share card as a PNG Blob.
export async function makePoster(o) {
  await drawPoster(o);
  return new Promise((resolve, reject) => o.canvas.toBlob((b) => (b ? resolve(b) : reject(new DOMException('No image.', 'EncodingError'))), 'image/png'));
}
