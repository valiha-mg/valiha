// Share video: a square video of the valiha ring that moves with a take. Each string that sounds pushes a bump in
// the colour of its note, and the name of the note grows at the centre. makePoster gives a still image instead.
import { noteToken, bell, reach, lift, tapLevel, REST, RISE, ATTACK, END } from './membrane.js';
import { rgba } from './radial.js';
import { clockText } from './record.js';

const SIZE = 1080; // px. Side of the video and of the poster.
const FPS = 30;
// H.264 first: WhatsApp and the iPhone play it. A plain 'video/mp4' comes last: Chromium with no H.264 puts VP9 in it,
// which the iPhone does not play; Safari, with no WebM, records H.264 there.
const MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const LEAD = 0.1, TAIL = 0.5; // s. Silence before the sound starts, and after it ends.
// Layout, in parts of the side: the ring (600 units of ring.js) takes RING of the side, its centre is at RING_Y.
const RING = 0.74, RING_Y = 0.4, MARGIN = 0.07, TITLE_Y = 0.865, LINE_Y = 0.94;

const pt = (r, a) => [300 + r * Math.sin(a * Math.PI / 180), 300 - r * Math.cos(a * Math.PI / 180)];

// { mime, ext } of the first format that the browser can record, else null.
export function videoFormat(win = globalThis) {
  const MR = win.MediaRecorder;
  if (typeof MR?.isTypeSupported !== 'function' || typeof win.HTMLCanvasElement?.prototype?.captureStream !== 'function') return null;
  const mime = MIMES.find((m) => MR.isTypeSupported(m));
  return mime ? { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' } : null;
}

// The scene at t seconds. levels[i]: the bump of string i, from its last note that started. centre: the last note
// that started and still sounds.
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

// The colours of the theme tokens, as #rrggbb (radial.js rgba needs this form), and the font of the page.
// A token can name another token: the browser resolves it on a hidden element, the canvas gives the hex form.
export function readColors(doc = document) {
  const probe = doc.createElement('i'), pen = doc.createElement('canvas').getContext('2d');
  probe.hidden = true;
  doc.body.append(probe);
  const style = doc.defaultView.getComputedStyle(probe);
  const read = (name) => { probe.style.color = `var(--${name})`; pen.fillStyle = style.color; return pen.fillStyle; };
  const out = {
    bg: read('bg'), fg: read('fg'), muted: read('muted'), tube: read('tube'), tubeDeep: read('tube-deep'),
    hollow: read('hollow'), surface: read('surface'), font: style.fontFamily,
    notes: Object.fromEntries(['do', 're', 'mi', 'fa', 'sol', 'la', 'si'].map((k) => [k, read(`note-${k}`)])),
  };
  probe.remove();
  return out;
}

// The emblem, loaded once. emblemReady() resolves when it is loaded or failed: with no emblem, the word "valiha" stays alone.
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

// One image of the scene at t seconds, on a square canvas.
export function drawFrame(canvas, t, { tuning, title = '', durationS = 0, events = [], colors: C }) {
  const S = canvas.width, x = canvas.getContext('2d'), strings = tuning.strings, n = strings.length, w = reach(n);
  const { levels, centre } = frameAt(events, t, n);
  emblemReady(); // A preview drawn before makeVideo or makePoster gets the emblem from its next frame.
  const col = (i) => C.notes[noteToken(strings[i].midi)];
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.fillStyle = C.bg;
  x.fillRect(0, 0, S, S);

  // The ring in the units of ring.js (viewBox 600).
  const u = (S * RING) / 600;
  x.setTransform(u, 0, 0, u, S / 2 - 300 * u, S * RING_Y - 300 * u);
  const circle = (r, fill, stroke, lw, alpha = 1) => {
    x.globalAlpha = alpha;
    x.beginPath();
    x.arc(300, 300, r, 0, 2 * Math.PI);
    if (fill) { x.fillStyle = fill; x.fill(); }
    if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
    x.globalAlpha = 1;
  };
  circle(196, null, C.tube, 38);
  for (const r of [181, 187, 193, 199, 205, 211]) circle(r, null, C.tubeDeep, 1, 0.35);
  circle(177, C.hollow, C.tubeDeep, 2);
  circle(215, null, C.tubeDeep, 2);
  circle(94, C.surface, C.tubeDeep, 1.5);

  // Membrane: the base line, then one lobe per sounding string (fill at 45 %, as in style.css).
  const live = strings.map((s, i) => i).filter((i) => levels[i] > 0);
  const radius = (a) => REST + RISE * live.reduce((sum, i) => sum + levels[i] * bell(a - strings[i].angle, n), 0);
  const path = (points) => { x.beginPath(); points.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); };
  path(Array.from({ length: 160 }, (_, k) => pt(radius((360 * k) / 160), (360 * k) / 160)));
  x.globalAlpha = 0.4;
  x.strokeStyle = C.tubeDeep;
  x.lineWidth = 1.5;
  x.stroke();
  x.globalAlpha = 1;
  x.lineJoin = 'round';
  for (const i of live) {
    const a = strings[i].angle, out = [], back = [];
    for (let k = 0; k <= 48; k++) {
      const d = -w + (2 * w * k) / 48;
      out.push(pt(REST + RISE * levels[i] * bell(d, n), a + d));
      back.unshift(pt(REST, a + d));
    }
    path([...out, ...back]);
    x.fillStyle = rgba(col(i), 0.45);
    x.fill();
    x.strokeStyle = col(i);
    x.stroke();
  }

  // Strings: the bridge on the wall and a point in the colour of the note, bigger while it sounds.
  strings.forEach((s, i) => {
    const [bx, by] = pt(205, s.angle), [px, py] = pt(216, s.angle);
    x.save();
    x.translate(bx, by);
    x.rotate((s.angle * Math.PI) / 180);
    x.fillStyle = C.tubeDeep;
    x.fillRect(-5, -3, 10, 6);
    x.restore();
    x.beginPath();
    x.arc(px, py, 8 + 4 * Math.min(1, levels[i]), 0, 2 * Math.PI);
    x.fillStyle = col(i);
    x.fill();
    x.strokeStyle = C.surface;
    x.lineWidth = 2;
    x.stroke();
  });

  // The note at the centre: its name in its colour, the octave smaller in the muted colour.
  if (centre) {
    const s = strings[centre.string], big = 48 * centre.scale, small = big * 0.6;
    x.textBaseline = 'alphabetic';
    x.textAlign = 'left';
    x.font = `600 ${big}px ${C.font}`;
    const wn = x.measureText(s.name).width;
    x.font = `600 ${small}px ${C.font}`;
    const wo = x.measureText(String(s.octave)).width, x0 = 300 - (wn + wo) / 2, y0 = 300 + big * 0.35;
    x.fillStyle = C.muted;
    x.fillText(String(s.octave), x0 + wn, y0 + small * 0.3);
    x.font = `600 ${big}px ${C.font}`;
    x.fillStyle = col(centre.string);
    x.fillText(s.name, x0, y0);
  }

  // Bottom: the title on one line, then the duration and the brand.
  x.setTransform(1, 0, 0, 1, 0, 0);
  const m = S * MARGIN, line = S * 0.032;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.font = `600 ${S * 0.045}px ${C.font}`;
  x.fillStyle = C.fg;
  x.fillText(fit(x, title, S - 2 * m), m, S * TITLE_Y);
  x.font = `400 ${line}px ${C.font}`;
  x.fillStyle = C.muted;
  x.fillText(clockText(Math.round(durationS)), m, S * LINE_Y);
  x.font = `600 ${line}px ${C.font}`;
  x.fillStyle = C.fg;
  x.textAlign = 'right';
  x.fillText('valiha', S - m, S * LINE_Y);
  if (emblemImg) {
    const e = line * 1.4, ex = S - m - x.measureText('valiha').width - line * 0.4 - e;
    x.drawImage(emblemImg, ex, S * LINE_Y - line * 0.35 - e / 2, e, e);
  }
}

const abortError = () => new DOMException('The video was stopped.', 'AbortError');

// The video of the take, made in real time (it takes as long as the sound). wav: the trimmed take (Blob).
// ponytail: requestAnimationFrame stops in a hidden tab, so the video freezes there; a worker clock if users need it.
export async function makeVideo({ canvas, wav, events = [], tuning, title, durationS, onProgress = () => {}, signal } = {}) {
  const format = videoFormat();
  if (!format) throw new DOMException('No video format.', 'NotSupportedError');
  if (signal?.aborted) throw abortError();
  canvas.width = canvas.height = SIZE;
  const opts = { tuning, title, durationS, events, colors: readColors() };
  const ctx = new AudioContext();
  let raf = 0, stream = null;
  try {
    const [buffer] = await Promise.all([wav.arrayBuffer().then((b) => ctx.decodeAudioData(b)), emblemReady()]);
    if (signal?.aborted) throw abortError();
    await ctx.resume();
    const src = ctx.createBufferSource(), dest = ctx.createMediaStreamDestination();
    src.buffer = buffer;
    src.connect(dest);
    stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 2.5e6 });
    const chunks = [];
    drawFrame(canvas, 0, opts);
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
        if (!stopped) resolve(new Blob(chunks, { type: format.mime }));
      };
      const t0 = ctx.currentTime + LEAD, end = buffer.duration + TAIL;
      const frame = () => {
        const t = Math.max(0, ctx.currentTime - t0);
        drawFrame(canvas, t, opts);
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
    ctx.close().catch(() => {});
  }
}

// The share card on the canvas: the scene at the top of the strongest note (t = 0 with no note). It is also the
// preview of the video before it is made.
export async function drawPoster({ canvas, events = [], tuning, title, durationS }) {
  canvas.width = canvas.height = SIZE;
  await emblemReady();
  const top = events.reduce((a, e) => (!a || (e.velocity ?? 100) > (a.velocity ?? 100) ? e : a), null);
  drawFrame(canvas, top ? top.ms / 1000 + ATTACK : 0, { tuning, title, durationS, events, colors: readColors() });
}

// The share card as a PNG Blob.
export async function makePoster(o) {
  await drawPoster(o);
  return new Promise((resolve, reject) => o.canvas.toBlob((b) => (b ? resolve(b) : reject(new DOMException('No image.', 'EncodingError'))), 'image/png'));
}
