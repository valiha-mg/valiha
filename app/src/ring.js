// Ring view: the cross-section of the tube in SVG, one point per string, the hands and the guide.
import { fingersFor, FINGER_NAMES } from './fingers.js';
import { guideFingers, strike, playedFingers, drawHands } from './hands.js';
import { noteColor } from './membrane.js';
import { noteLabel, noteName, semitoneBetween } from './tuning.js';
import { t, lang } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';
const CX = 300, CY = 300;
const HAND = { left: t('Main gauche'), right: t('Main droite') };
export const handColor = (hand) => (hand === 'left' ? 'var(--left)' : 'var(--right)');

// Hand angles: left side in 202.5..360, right side in 22.5..180.
// Thus a CSS rotate transition of a hand never crosses 0.
const handAngle = (s) => (s.hand === 'left' && s.angle <= 0 ? s.angle + 360 : s.angle);
const norm = (a) => ((a % 360) + 360) % 360;
const angleTo = (a, b) => ((((a - b) % 360) + 540) % 360) - 180; // Signed difference in -180..180.
const pt = (r, a) => [CX + r * Math.sin(a * Math.PI / 180), CY - r * Math.cos(a * Math.PI / 180)];

// Hand of the demo (demo()): an index finger that points up, its tip at 0,0, about 70 units high.
const POINTER = 'M-7,30 V7 A7,7 0 0 1 7,7 V30 A7,7 0 0 1 19,33 A7,7 0 0 1 30,37 A6,6 0 0 1 34,46 L32,62 Q30,70 22,70 H-2 Q-10,70 -14,60 L-22,46 Q-26,38 -18,37 L-7,42 Z';
const DEMO_STEP = 2200; // ms, one gesture of the demo.

function el(parent, tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
}

// sheet: { name: [element], hand: [element] }, the HTML elements that name the next string, its hand and its finger
// (on the sheet, at the centre of the ring). l: the language of the note names on the ring (the video of a take).
// now: the clock in ms that groups the strings struck together (the video of a take gives the time of the take).
export function createRing(svg, tuning, sheet, l = lang, now = () => performance.now()) {
  svg.replaceChildren();
  const strings = tuning.strings;
  const touch = matchMedia('(pointer: coarse)').matches;
  // Strings of each hand in pitch order, for the start position.
  const byHand = {
    left: strings.filter((s) => s.hand === 'left').sort((a, b) => a.midi - b.midi),
    right: strings.filter((s) => s.hand === 'right').sort((a, b) => a.midi - b.midi),
  };

  // Bamboo wall with its fibres, then the hollow.
  el(svg, 'circle', { cx: CX, cy: CY, r: 196, fill: 'none', stroke: 'var(--tube)', 'stroke-width': 38 });
  for (const r of [181, 187, 193, 199, 205, 211]) el(svg, 'circle', { cx: CX, cy: CY, r, fill: 'none', stroke: 'var(--tube-deep)', 'stroke-width': 1, opacity: 0.35 });
  el(svg, 'circle', { cx: CX, cy: CY, r: 177, fill: 'var(--hollow)', stroke: 'var(--tube-deep)', 'stroke-width': 2 });
  el(svg, 'circle', { cx: CX, cy: CY, r: 215, fill: 'none', stroke: 'var(--tube-deep)', 'stroke-width': 2 });

  // Carved rosette.
  for (let k = 0; k < 24; k++) {
    const a0 = k * 15, a1 = a0 + 15, m = a0 + 7.5;
    const p = [pt(98, a0), pt(98, a1), pt(126, m)].map((q) => q.join(',')).join(' ');
    el(svg, 'polygon', { points: p, fill: 'var(--tube-deep)', opacity: k % 2 ? 0.3 : 0.7 });
    if (k % 2 === 0) el(svg, 'circle', { cx: pt(132, m)[0], cy: pt(132, m)[1], r: 2.2, fill: 'var(--tube-deep)', opacity: 0.6 });
  }
  // The centre disc: in the arrival modes "out" and "in" the app shows the next strings there (.ringhud).
  el(svg, 'circle', { cx: CX, cy: CY, r: 94, fill: 'var(--surface)', stroke: 'var(--tube-deep)', 'stroke-width': 1.5 });

  // A pair zone in each gap between two neighbour strings, outside the wall. A touch there plays both strings, or with
  // the setting "Valiha chromatique" the note between them (zoneAt in input.js, same limits). Under the hands and the
  // strings. CSS shows the zones on touch screens and with "Valiha chromatique" (root data-chromatic), and then the
  // name of the note between the strings (.pairnote, nothing when the valiha has all the notes between them).
  // Names of the strings and of the pair notes: 14 up to 22 strings, smaller above, so that neighbour names stay apart.
  const fs = Math.min(14, Math.round(300 / strings.length));
  const around = [...strings].sort((a, b) => norm(a.angle) - norm(b.angle));
  const gapAfter = (k) => (norm(around[(k + 1) % around.length].angle) - norm(around[k].angle) + 360) % 360 || 360;
  if (around.length > 1) around.forEach((s, k) => {
    const gap = gapAfter(k), a0 = s.angle + 0.3 * gap, a1 = s.angle + 0.7 * gap, big = a1 - a0 > 180 ? 1 : 0;
    const [x0, y0] = pt(228, a0), [x1, y1] = pt(288, a0), [x2, y2] = pt(288, a1), [x3, y3] = pt(228, a1);
    el(svg, 'path', { class: 'pair', 'aria-hidden': 'true', d: `M${x0},${y0} L${x1},${y1} A288,288 0 ${big} 1 ${x2},${y2} L${x3},${y3} A228,228 0 ${big} 0 ${x0},${y0} Z` });
    const p = semitoneBetween(tuning, s, around[(k + 1) % around.length]);
    if (p === null) return;
    const [x, y] = pt(258, s.angle + 0.5 * gap), n = noteName(Math.round(p), l);
    const text = el(svg, 'text', { class: 'pairnote', 'aria-hidden': 'true', x, y: y + 5, 'text-anchor': 'middle', 'font-size': fs, 'font-family': 'var(--font-text)' });
    text.textContent = n.name;
    el(text, 'tspan', { 'font-size': Math.round(fs * 0.65), dy: 3 }).textContent = n.octave;
  });

  // Hands: an arc for the palm, and up to 3 finger markers on the strings. A marker has no letter: its title names
  // its finger, the hand pictures show it and the sheet names it.
  const hands = {};
  for (const h of ['left', 'right']) {
    const col = handColor(h);
    const palm = el(svg, 'g', { class: 'rot hand' });
    const [x0, y0] = pt(256, -30), [x1, y1] = pt(256, 30);
    el(palm, 'path', { d: `M${x0},${y0} A256,256 0 0 1 ${x1},${y1}`, fill: 'none', stroke: col, 'stroke-width': 30, 'stroke-linecap': 'round', opacity: 0.16 });
    const marker = () => {
      const g = el(svg, 'g', { class: 'rot hand' });
      const c = el(g, 'circle', { cx: CX, cy: CY - 250, stroke: col, 'stroke-width': 3 });
      return { g, c, title: el(c, 'title', {}) };
    };
    hands[h] = { col, palm, markers: [marker(), marker(), marker()] };
  }

  // Strings. Bigger points on touch screens. The invisible circle of radius 24 only gives the pointer cursor: the hit
  // test is zoneAt in input.js.
  const labels = []; // labels[i]: the note name of string i inside the ring, which pulses when the string sounds.
  const strEls = strings.map((s) => {
    const g = el(svg, 'g', {
      class: 'str', 'data-i': s.index, role: 'button',
      'aria-label': t('Corde {n}, {note}, {hand}', { n: s.index + 1, note: noteLabel(Math.round(s.pitch ?? s.midi)), hand: HAND[s.hand].toLowerCase() }),
    });
    const col = handColor(s.hand);
    const [bx, by] = pt(205, s.angle), [x, y] = pt(216, s.angle), [lx, ly] = pt(156, s.angle);
    el(g, 'rect', { x: bx - 5, y: by - 3, width: 10, height: 6, rx: 1.5, fill: 'var(--tube-deep)', transform: `rotate(${s.angle} ${bx} ${by})` });
    el(g, 'circle', { class: 'glow', cx: x, cy: y, r: touch ? 12 : 8, fill: col });
    el(g, 'circle', { class: 'ring', cx: x, cy: y, r: touch ? 13 : 9 });
    el(g, 'circle', { class: 'dot', cx: x, cy: y, r: touch ? 12 : 8, fill: col, stroke: 'var(--surface)', 'stroke-width': 2 });
    const label = el(g, 'text', { x: lx, y: ly + 5, 'text-anchor': 'middle', 'font-size': fs, fill: col, 'font-family': 'var(--font-text)', 'font-weight': 600 });
    const nm = noteName(Math.round(s.pitch ?? s.midi), l);
    label.textContent = nm.name;
    label.style.transformBox = 'fill-box';
    label.style.transformOrigin = 'center';
    labels[s.index] = label;
    el(label, 'tspan', { 'font-size': Math.round(fs * 0.65), dy: 3, fill: 'var(--muted)' }).textContent = nm.octave;
    el(g, 'circle', { cx: x, cy: y, r: 24, fill: 'transparent' });
    return g;
  });
  const pics = drawHands(svg, l);

  // fingers: string index -> finger of the current guide. method: the last fingering method of the guide.
  let fingers = new Map(), method = 'courante';
  // groups: the last strings struck together by each hand (strike).
  let groups = {};
  // The finger of string i flashes on its hand picture, in the colour of the note. Strings of one hand struck together
  // share the fingers (fingersFor): all the strings of the group flash again, a new string can change their fingers.
  const finger = (i) => {
    const h = strings[i].hand;
    groups = strike(groups, i, h, now() / 1000);
    const list = groups[h].list, f = playedFingers(list, fingers, tuning, method);
    for (const j of list) pics.play(h, f.get(j), noteColor(strings[j].midi));
  };
  // A string sounds: its point flashes, and its finger on the hand picture flashes in the colour of its note.
  const flash = (i, cls, perfect = false) => {
    const g = strEls[i];
    g.classList.remove('lit', 'bad', 'perfect');
    void g.getBoundingClientRect(); // Restart the CSS animation.
    g.classList.add(cls);
    if (perfect) g.classList.add('perfect');
    finger(i);
  };

  let lastKey = '';
  let next = [];
  // group: string indices of the next notes. targets: { left: [i], right: [i] },
  // the next strings of each hand (one marker on each of the first 3, the first marker filled).
  // strum: true when the group is a strum (the starts differ), false for a chord or one note.
  // method: the fingering method (fingers.js), else the last one. Each hand gets its fingers from its targets.
  // Returns false when nothing changed.
  function guide(group, targets, strum = false, m = method) {
    const key = `${group}|${targets.left}|${targets.right}|${strum}|${m}`;
    if (key === lastKey) return false;
    lastKey = key;
    method = m;
    const play = guideFingers(targets, tuning, method);
    fingers = play.map;

    for (const i of next) strEls[i].classList.remove('next');
    next = group;
    for (const i of next) strEls[i].classList.add('next');

    const gs = group.map((i) => strings[i]);
    const sameHand = gs.length > 0 && gs.every((s) => s.hand === gs[0].hand);
    // The name and octave of each string, a dot in the colour of its note (--c, for the centre of the ring). A strum
    // shows its first and last strings with an arrow, so that a long strum fits on one line.
    const shown = strum ? [gs[0], gs.at(-1)] : gs;
    for (const e of sheet.name) e.replaceChildren(...shown.flatMap((s, k) => {
      const span = document.createElement('span'), dot = document.createElement('i'), sub = document.createElement('sub');
      span.style.setProperty('--c', noteColor(s.midi));
      dot.style.background = noteColor(s.midi);
      sub.textContent = s.octave;
      span.append(dot, s.name, sub);
      return [...(k ? [strum ? ' → ' : ' '] : []), span];
    }));
    const hands = sameHand ? HAND[gs[0].hand] : t('Deux mains');
    const hand = !gs.length ? '' : gs.length > 1 ? (strum ? t('Grattez, {hand}', { hand: hands.toLowerCase() }) : t('Ensemble, {hand}', { hand: hands.toLowerCase() }))
      : `${hands}, ${FINGER_NAMES[fingers.get(group[0]) - 1]}`;
    for (const e of sheet.hand) e.textContent = hand;

    // A hand with no next string keeps its markers where they are. The pictures light only the fingers of the
    // group to play now: the next note of the other hand comes later, so its picture shows no finger.
    for (const h of ['left', 'right']) {
      pics.show(h, targets[h].filter((i) => group.includes(i)).map((i) => fingers.get(i)));
      const list = targets[h].slice(0, 3);
      if (list.length) place(h, list.map((i) => [strings[i], fingers.get(i)]));
    }
  }

  // Markers of hand h: one per [string, finger], the first filled with the hand colour. The palm goes between them.
  function place(h, list) {
    const { col, palm, markers } = hands[h];
    const angles = list.map(([s]) => handAngle(s));
    markers.forEach((m, k) => {
      m.g.style.display = k < list.length ? '' : 'none';
      if (k >= list.length) return;
      const name = FINGER_NAMES[list[k][1] - 1], first = k === 0;
      m.c.setAttribute('r', first ? 13 : 11);
      m.c.setAttribute('fill', first ? col : 'var(--surface)');
      m.title.textContent = `${name[0].toUpperCase()}${name.slice(1)}, ${HAND[h].toLowerCase()}`;
      m.g.style.transform = `rotate(${angles[k]}deg)`;
    });
    palm.style.transform = `rotate(${(Math.min(...angles) + Math.max(...angles)) / 2}deg)`;
  }
  // Start position: each hand on its lowest string, so that the first move is short.
  for (const h of ['left', 'right']) {
    const s = byHand[h][0];
    if (s) place(h, [[s, fingersFor([s.index], tuning).get(s.index)]]);
  }

  // The tuner screen: string i is the current string (-1: none).
  const mark = (i) => strEls.forEach((g, k) => g.classList.toggle('cur', k === i));

  // grade 'perfect' gives a bigger glow in the bamboo colour.
  // String i sounds with a height h (0 to 1, the membrane height, lift): its note name grows with an elastic
  // overshoot, moves a little towards its string and takes the colour of its note, then comes back (0.5 s).
  function pulse(i, h) {
    const t = labels[i], s = strings[i];
    if (!t?.animate) return;
    const k = 1 + 0.6 * h, d = 9 * h, a = (s.angle * Math.PI) / 180, dx = d * Math.sin(a), dy = -d * Math.cos(a);
    // Resolved colours at both ends: an underlying var() colour does not interpolate (it gives black).
    const colour = getComputedStyle(svg).getPropertyValue(noteColor(s.midi).slice(4, -1)).trim(), base = getComputedStyle(t).fill;
    t.animate([
      { transform: 'none', fill: base },
      { transform: `translate(${dx}px, ${dy}px) scale(${k})`, fill: colour, offset: 0.2 },
      { transform: `scale(${1 - 0.08 * h})`, offset: 0.55 },
      { transform: 'none', fill: base },
    ], { duration: 500, easing: 'ease-out' });
  }
  // The touch gestures, for the guided tour: a hand taps a string point, taps the pair zone between this string and
  // the next one, then slides from the hollow out between them. A loop until stop(), the returned function.
  // Reduced motion: the hand stands still on the pair zone and nothing lights.
  function demo() {
    const k = around.reduce((b, s, n) => (Math.abs(angleTo(s.angle, 60)) < Math.abs(angleTo(around[b].angle, 60)) ? n : b), 0);
    const s = around[k], n = around[(k + 1) % around.length], mid = s.angle + gapAfter(k) / 2;
    const pair = [s.index, n.index];
    const g = el(svg, 'g', { class: 'demo', 'aria-hidden': 'true' });
    const trail = el(g, 'line', { opacity: 0, pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1, stroke: 'var(--bamboo)', 'stroke-width': 6, 'stroke-linecap': 'round' });
    const ripple = el(g, 'circle', { r: 14, fill: 'none', stroke: 'var(--bamboo)', 'stroke-width': 3, opacity: 0, 'vector-effect': 'non-scaling-stroke' });
    const hand = el(g, 'g', {});
    el(hand, 'path', { d: POINTER, fill: 'var(--surface)', stroke: 'var(--fg)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
    const at = (r, a, scale = 1) => { const [x, y] = pt(r, a); return `translate(${x}px, ${y}px) scale(${scale})`; };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hand.style.transform = at(258, mid);
      return () => g.remove();
    }
    hand.style.opacity = 0; // Hidden between two gestures.
    const timers = new Set();
    const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
    const light = (list) => { for (const i of list) flash(i, 'lit'); };
    // Tap: the hand comes from below, presses at 55 % of the step, the ripple grows and the strings light.
    const tap = (r, a, list) => () => {
      const [x, y] = pt(r, a), from = `translate(${x + 30}px, ${y + 60}px) scale(1)`;
      hand.animate([
        { transform: from, opacity: 0 }, { transform: at(r, a), opacity: 1, offset: 0.45 }, { transform: at(r, a, 0.9), offset: 0.55 },
        { transform: at(r, a), opacity: 1, offset: 0.8 }, { transform: at(r, a), opacity: 0 },
      ], { duration: DEMO_STEP, easing: 'ease-in-out' });
      ripple.animate([{ transform: at(r, a), opacity: 0.9 }, { transform: at(r, a, 3), opacity: 0 }], { duration: 600, delay: 0.55 * DEMO_STEP, easing: 'ease-out' });
      later(0.55 * DEMO_STEP, () => light(list));
    };
    // Slide from r 150 to r 275 between 15 % and 75 % of the step, at constant speed: the strings light at r 228.
    const slide = () => {
      const [x0, y0] = pt(150, mid), [x1, y1] = pt(275, mid);
      for (const [name, v] of [['x1', x0], ['y1', y0], ['x2', x1], ['y2', y1]]) trail.setAttribute(name, v);
      hand.animate([
        { transform: at(150, mid), opacity: 0 }, { transform: at(150, mid), opacity: 1, offset: 0.15 },
        { transform: at(275, mid), opacity: 1, offset: 0.75 }, { transform: at(275, mid), opacity: 0 },
      ], { duration: DEMO_STEP });
      trail.animate([
        { strokeDashoffset: 1, opacity: 0.8 }, { strokeDashoffset: 1, offset: 0.15 }, { strokeDashoffset: 0, offset: 0.75 }, { strokeDashoffset: 0, opacity: 0 },
      ], { duration: DEMO_STEP });
      later((0.15 + (0.6 * (228 - 150)) / (275 - 150)) * DEMO_STEP, () => light(pair));
    };
    const gestures = [tap(216, s.angle, [s.index]), tap(258, mid, pair), slide];
    let step = 0;
    const next = () => {
      gestures[step++ % gestures.length]();
      later(DEMO_STEP, next);
    };
    next();
    return () => {
      for (const id of timers) clearTimeout(id);
      for (const a of g.getAnimations({ subtree: true })) a.cancel();
      g.remove();
    };
  }

  // finger(i): only the finger flash, for a string that sounds but does not count (a weak string on the microphone).
  // keys(map): the key letters on the hand pictures (drawHands).
  return { guide, light: (i, grade) => flash(i, 'lit', grade === 'perfect'), wrong: (i) => flash(i, 'bad'), finger, pulse, mark, demo, keys: pics.keys };
}
