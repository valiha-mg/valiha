import test from 'node:test';
import assert from 'node:assert/strict';
import { videoFormat, frameAt, videoOptions, videoWords, layout, sliceJournal, songTime, reachedAt, PRE, LINE, BAND } from '../app/src/recvideo.js';
import { t } from '../app/src/i18n.js';
import { noteName } from '../app/src/tuning.js';
import { DEFAULTS } from '../app/src/settings.js';

// A fake window whose MediaRecorder accepts the formats that ok() accepts.
const win = (ok, capture = true) => ({
  MediaRecorder: { isTypeSupported: ok },
  HTMLCanvasElement: { prototype: capture ? { captureStream() {} } : {} },
});

test('videoFormat: null with no MediaRecorder, no captureStream or no format', () => {
  assert.equal(videoFormat({ HTMLCanvasElement: win(() => true).HTMLCanvasElement }), null);
  assert.equal(videoFormat(win(() => true, false)), null);
  assert.equal(videoFormat(win(() => false)), null);
});

test('videoFormat: the first accepted format, mp4 before webm', () => {
  assert.deepEqual(videoFormat(win((m) => m === 'video/webm;codecs=vp8,opus')), { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' });
  assert.deepEqual(videoFormat(win((m) => m.startsWith('video/'))), { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' });
  assert.equal(videoFormat(win((m) => m === 'video/mp4')).ext, 'mp4');
  // Plain mp4 with no H.264 (Chromium): WebM first.
  assert.equal(videoFormat(win((m) => !m.includes('avc1'))).mime, 'video/webm;codecs=vp9,opus');
});

test('frameAt: nothing before the first note, a bump and the centre just after it, nothing 10 s later', () => {
  const events = [{ string: 3, ms: 1000, velocity: 100 }];
  const before = frameAt(events, 0.5, 16);
  assert.ok(before.levels.every((v) => v === 0));
  assert.equal(before.centre, null);
  const after = frameAt(events, 1.1, 16);
  assert.ok(after.levels[3] > 0);
  assert.ok(after.levels.every((v, i) => i === 3 || v === 0));
  assert.equal(after.centre.string, 3);
  assert.ok(after.centre.scale > 1);
  const late = frameAt(events, 11, 16);
  assert.ok(late.levels.every((v) => v === 0));
  assert.equal(late.centre, null);
});

test('frameAt: the last note takes the centre, both strings keep their bump, unsorted events', () => {
  const f = frameAt([{ string: 5, ms: 1200, velocity: 100 }, { string: 3, ms: 1000, velocity: 100 }], 1.3, 16);
  assert.equal(f.centre.string, 5);
  assert.ok(f.levels[3] > 0 && f.levels[5] > 0);
  assert.ok(f.levels[5] > f.levels[3]);
});

test('frameAt: a stronger note gives a higher bump; a new note on a string starts its bump again', () => {
  const soft = frameAt([{ string: 2, ms: 0, velocity: 20 }], 0.2, 16).levels[2];
  const loud = frameAt([{ string: 2, ms: 0, velocity: 127 }], 0.2, 16).levels[2];
  assert.ok(loud > soft && soft > 0);
  const again = frameAt([{ string: 2, ms: 0, velocity: 100 }, { string: 2, ms: 1000, velocity: 100 }], 1.2, 16).levels[2];
  assert.ok(Math.abs(again - frameAt([{ string: 2, ms: 0, velocity: 100 }], 0.2, 16).levels[2]) < 1e-9);
});

test('videoOptions: as the screen at the stop of the take, then the choices of the learner', () => {
  const o = videoOptions(DEFAULTS, { acc: 0.92 });
  assert.deepEqual(o, {
    names: true, centre: true, membrane: true, lights: true, guide: true, pics: true, arrival: 'in', theme: 'light',
    format: 'square', place: 'under', title: '', subtitle: null, by: '', duration: true, lyrics: true, lang: 'fr', acc: 0.92, listened: false,
  });
  const off = videoOptions({ ...DEFAULTS, effects: false, handGuide: false, handPictures: false, arrival: 'fall', theme: 'dark' });
  assert.equal(off.membrane, false);
  assert.equal(off.lights, false);
  assert.equal(off.guide, false);
  assert.equal(off.pics, false);
  assert.equal(off.arrival, 'out');
  assert.equal(off.theme, 'dark');
  assert.equal(videoOptions(DEFAULTS, { l: 'en' }).lang, 'en');
  const pics = videoOptions({ ...DEFAULTS, handGuide: false });
  assert.deepEqual([pics.guide, pics.pics], [false, true]); // The pictures stay.
  assert.equal(videoOptions(DEFAULTS, { dark: true }).theme, 'dark'); // theme 'system' follows the system.
  const mine = videoOptions({ ...DEFAULTS, video: { arrival: 'none', theme: 'dark', format: 'vertical', place: 'top', lang: 'en', by: 'Rado', names: false } });
  assert.deepEqual([mine.arrival, mine.theme, mine.format, mine.place, mine.lang, mine.by, mine.names, mine.centre], ['none', 'dark', 'vertical', 'top', 'en', 'Rado', false, true]);
  assert.equal(mine.subtitle, null); // Title and subtitle are never kept.
});

test('layout: the ring box at 80 % (square) or 92 % (vertical) of the width, the text under it, no big empty band', () => {
  for (const [format, part] of [['square', 0.8], ['vertical', 0.92]]) {
    const L = layout(format), half = 350 * L.unit;
    assert.equal(L.W, 1080);
    assert.equal(L.H, format === 'square' ? 1080 : 1920);
    assert.ok(Math.abs((2 * half) / L.W - part) < 1e-9, format);
    assert.ok(L.cx - half >= 0 && L.cx + half <= L.W && L.cy - half >= 0, format); // The radial lanes are never cut.
    assert.ok(L.title.y - L.title.size > L.cy + half, format);
    const last = L.title.y + LINE * (L.sub.size + L.by.size), free = L.foot.y - L.foot.size - last;
    assert.ok(free > 0 && L.foot.y < L.H, format);
    if (format === 'square') assert.ok(free < 40 && L.cy - half <= 24, format);
    else assert.ok(Math.abs(free - (L.cy - half)) < 2 * L.foot.size, format); // The free height is shared out.
  }
  const sq = layout('square'), v = layout('vertical');
  assert.ok(v.title.size > sq.title.size && v.foot.size > sq.foot.size && v.unit > sq.unit);
  assert.equal(sq.band, null);
});

test('layout with lyrics: the band over the scene, never on the ring or on the title', () => {
  for (const format of ['square', 'vertical']) {
    const L = layout(format, true), plain = layout(format), half = 350 * L.unit;
    assert.ok(L.band.y >= 0 && L.band.y + BAND * L.band.size <= L.cy - half + 1e-9, format); // Over the box of the scene.
    assert.ok(L.title.y - L.title.size > L.cy + half, format);
    assert.ok(L.title.y + LINE * (L.sub.size + L.by.size) < L.foot.y - L.foot.size, format);
    if (format === 'square') assert.ok(L.unit < plain.unit && Math.abs(L.title.y - plain.title.y) < 1e-9); // A smaller ring, the text in place.
    else assert.equal(L.unit, plain.unit);
  }
});

test('layout place: texts centred at the top or at the bottom, never on the scene, the band or the foot line', () => {
  for (const format of ['square', 'vertical']) for (const lyrics of [false, true]) {
    const under = layout(format, lyrics), half = 350 * under.unit;
    assert.equal(under.align, 'left');
    assert.deepEqual(layout(format, lyrics, 'under'), under);
    const top = layout(format, lyrics, 'top'), sceneTop = (L) => L.cy - half - (lyrics ? BAND * L.band.size : 0);
    const words = (L) => L.title.y + LINE * (L.sub.size + L.by.size); // The baseline of "Joué par".
    assert.equal(top.align, 'center');
    assert.ok(top.title.y - top.title.size >= 0 && words(top) < sceneTop(top), `${format} ${lyrics}`);
    assert.ok(top.cy + half < top.foot.y - top.foot.size, `${format} ${lyrics}`);
    const bottom = layout(format, lyrics, 'bottom');
    assert.equal(bottom.align, 'center');
    assert.ok(sceneTop(bottom) >= 0 && bottom.title.y - bottom.title.size > bottom.cy + half, `${format} ${lyrics}`);
    assert.ok(words(bottom) < bottom.foot.y - bottom.foot.size, `${format} ${lyrics}`);
    if (format === 'vertical') assert.ok(bottom.title.y > under.title.y && top.title.y < under.title.y - half);
  }
});

test('sliceJournal: ms from the trim, the last state before it, recent effects only, nothing after it', () => {
  const view = {
    entries: [
      [100, 'guide', [[1], 'a']], [900, 'guide', [[2], 'b']], [800, 'grade', [7, 'perfect']], [500, 'grade', [7, 'good']],
      [5000 - PRE - 1, 'light', [3]], [200, 'lyrics', [[], []]], [5000 - PRE + 1, 'bump', [3, 0.5, false]], [4000, 'notes', [[], 1]],
      [6000, 'finger', [2]], [5500, 'light', [4, 'perfect']], [9000, 'light', [5]],
    ],
    frames: [1000, 1, 4900, 4.9, 4950, 4.95, 5010, 5.01, 8990, 8.99, 9010, 9.01, 9050, 9.05],
  };
  const { entries, frames } = sliceJournal(view, 5000, 9000);
  assert.deepEqual(entries.map(([ms, k]) => [ms, k]), [
    [-4800, 'lyrics'], [-4100, 'guide'], [-4200, 'grade'], [-1000, 'notes'], [1 - PRE, 'bump'], [500, 'light'], [1000, 'finger'],
  ].sort((a, b) => a[0] - b[0]));
  assert.deepEqual(entries.find(([, k]) => k === 'guide')[2], [[2], 'b']);
  assert.deepEqual(entries.find(([, k]) => k === 'grade')[2], [7, 'perfect']); // The latest by time, not by order.
  assert.deepEqual(frames, [-50, 4.95, 10, 5.01, 3990, 8.99, 4010, 9.01]);
  assert.deepEqual(sliceJournal(null, 0, 1000), { entries: [], frames: [] });
});

test('songTime: null with no frame, a line between near frames, the time held over a pause', () => {
  assert.equal(songTime([], 10), null);
  const f = [0, 1, 20, 1.02, 40, 1.04, 2000, 1.05];
  assert.equal(songTime(f, -5), 1);
  assert.ok(Math.abs(songTime(f, 10) - 1.01) < 1e-9);
  assert.equal(songTime(f, 40), 1.04);
  assert.equal(songTime(f, 1000), 1.04); // 40 to 2000 ms: a pause.
  assert.equal(songTime(f, 3000), 1.05);
});

test('reachedAt: the ms when the song time came to a start, on the clock of the video', () => {
  const f = [0, 1, 20, 1.02, 40, 1.04, 2000, 1.05, 2020, 1.07, 2040, 3, 2060, 3.02];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(reachedAt(f, 40, 1.01, 500), 10); // In a line between two near frames.
  near(reachedAt(f, 40, 1.04, 500), 40);
  assert.equal(reachedAt(f, 30, 1.04, 500), -Infinity); // Not there yet.
  assert.equal(reachedAt(f, 30, 1, 500), -Infinity); // Before the first frame.
  near(reachedAt(f, 2000, 1.045, 5000), 2000); // After a pause the time steps at the next frame, as songTime.
  near(reachedAt(f, 2010, 1.06, 500), 2010);
  assert.equal(reachedAt(f, 1000, 1.01, 500), -Infinity); // Longer ago than `within`.
  assert.equal(reachedAt(f, 2050, 2, 500), -Infinity); // A jump of the song time (a seek): no animation.
  near(reachedAt(f, 2060, 3.01, 500), 2050);
  assert.equal(reachedAt([], 10, 1, 500), -Infinity);
});

test('language of the video: fixed words and note names in French or English, the texts of the learner as they are', () => {
  assert.equal(t('Jeu libre', null, 'en'), 'Free play');
  assert.equal(t('Jeu libre', null, 'fr'), 'Jeu libre');
  assert.equal(t('Jeu libre'), 'Jeu libre'); // Node: the interface language is French.
  assert.equal(t('{n} %', { n: 5 }, 'en'), '5%');
  const o = { subtitle: null, by: 'Rado', lang: 'en', acc: 0.92, listened: false };
  assert.deepEqual(videoWords(o), { subtitle: 'Accuracy 92%', by: 'Played by Rado' });
  assert.deepEqual(videoWords({ ...o, lang: 'fr' }), { subtitle: 'Précision 92 %', by: 'Joué par Rado' });
  assert.equal(videoWords({ ...o, acc: null, listened: true }).subtitle, 'Listening to the lesson');
  assert.equal(videoWords({ ...o, acc: null, listened: true, lang: 'fr' }).subtitle, 'Écoute de la leçon');
  assert.equal(videoWords({ ...o, acc: null }).subtitle, ''); // Free play: the title says it.
  assert.deepEqual(videoWords({ subtitle: 'Ma leçon', by: '', lang: 'en' }), { subtitle: 'Ma leçon', by: '' });
  assert.deepEqual(videoWords({ subtitle: '', by: '', lang: 'en' }), { subtitle: '', by: '' });
  // The note names of the ring and of the centre (noteName with the language of the video).
  assert.deepEqual([60, 62, 64, 66].map((m) => noteName(m, 'fr').name), ['do', 'ré', 'mi', 'fa♯']);
  assert.deepEqual([60, 62, 64, 66].map((m) => noteName(m, 'en').name), ['C', 'D', 'E', 'F♯']);
  assert.equal(noteName(60, 'en').octave, 4);
});
