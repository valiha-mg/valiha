// Ring view: the cross-section of the tube in SVG, one point per string, the hands and the guide.
import { fingersFor, FINGER_NAMES, FINGER_LETTERS } from './fingers.js';
import { guideFingers, playedFinger, drawHands } from './hands.js';
import { noteColor } from './membrane.js';

const NS = 'http://www.w3.org/2000/svg';
const CX = 300, CY = 300;
const HAND = { left: 'Main gauche', right: 'Main droite' };
export const handColor = (hand) => (hand === 'left' ? 'var(--left)' : 'var(--right)');

// Hand angles: left side in 202.5..360, right side in 22.5..180.
// Thus a CSS rotate transition of a hand never crosses 0.
const handAngle = (s) => (s.hand === 'left' && s.angle <= 0 ? s.angle + 360 : s.angle);
const pt = (r, a) => [CX + r * Math.sin(a * Math.PI / 180), CY - r * Math.cos(a * Math.PI / 180)];

function el(parent, tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
}

export function createRing(svg, tuning) {
  svg.replaceChildren();
  const strings = tuning.strings;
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
  el(svg, 'circle', { cx: CX, cy: CY, r: 94, fill: 'var(--surface)', stroke: 'var(--tube-deep)', 'stroke-width': 1.5 });
  const nextLabel = el(svg, 'text', { x: CX, y: 262, 'text-anchor': 'middle', 'font-size': 11, 'letter-spacing': '.12em', fill: 'var(--muted)', 'font-family': 'var(--font-text)', 'font-weight': 600 });
  const nextName = el(svg, 'text', { x: CX, y: 318, 'text-anchor': 'middle', 'font-family': 'var(--font-display)', 'font-weight': 700 });
  const nextHand = el(svg, 'text', { x: CX, y: 344, 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--muted)', 'font-family': 'var(--font-text)' });

  // Hands: an arc for the palm, and up to 3 finger markers on the strings, each with the letter of its finger.
  const hands = {};
  for (const h of ['left', 'right']) {
    const col = handColor(h);
    const palm = el(svg, 'g', { class: 'rot hand' });
    const [x0, y0] = pt(256, -30), [x1, y1] = pt(256, 30);
    el(palm, 'path', { d: `M${x0},${y0} A256,256 0 0 1 ${x1},${y1}`, fill: 'none', stroke: col, 'stroke-width': 30, 'stroke-linecap': 'round', opacity: 0.16 });
    const marker = () => {
      const g = el(svg, 'g', { class: 'rot hand' });
      const c = el(g, 'circle', { cx: CX, cy: CY - 250, stroke: col, 'stroke-width': 3 });
      const t = el(g, 'g', { class: 'rot' });
      t.style.transformOrigin = `${CX}px ${CY - 250}px`;
      const label = el(t, 'text', { x: CX, 'text-anchor': 'middle', 'font-weight': 700, 'font-family': 'var(--font-text)' });
      return { g, t, c, label };
    };
    hands[h] = { col, palm, markers: [marker(), marker(), marker()] };
  }
  const rot = (f, a) => { f.g.style.transform = `rotate(${a}deg)`; f.t.style.transform = `rotate(${-a}deg)`; };

  // Strings. The invisible circle of radius 24 is the touch target: neighbours on the circle of radius 216 are
  // 2 * 216 * sin(180 / n) apart, 56 for 24 strings, so the circles never overlap.
  // Names: 14 up to 22 strings, smaller above, so that neighbour names stay apart.
  const fs = Math.min(14, Math.round(300 / strings.length));
  const labels = []; // labels[i]: the note name of string i inside the ring, which pulses when the string sounds.
  const strEls = strings.map((s) => {
    const g = el(svg, 'g', {
      class: 'str', 'data-i': s.index, role: 'button',
      'aria-label': `Corde ${s.index + 1}, ${s.name} ${s.octave}, ${HAND[s.hand].toLowerCase()}`,
    });
    const col = handColor(s.hand);
    const [bx, by] = pt(205, s.angle), [x, y] = pt(216, s.angle), [lx, ly] = pt(156, s.angle);
    el(g, 'rect', { x: bx - 5, y: by - 3, width: 10, height: 6, rx: 1.5, fill: 'var(--tube-deep)', transform: `rotate(${s.angle} ${bx} ${by})` });
    el(g, 'circle', { class: 'glow', cx: x, cy: y, r: 8, fill: col });
    el(g, 'circle', { class: 'ring', cx: x, cy: y, r: 9 });
    el(g, 'circle', { class: 'dot', cx: x, cy: y, r: 8, fill: col, stroke: 'var(--surface)', 'stroke-width': 2 });
    const t = el(g, 'text', { x: lx, y: ly + 5, 'text-anchor': 'middle', 'font-size': fs, fill: col, 'font-family': 'var(--font-text)', 'font-weight': 600 });
    t.textContent = s.name;
    t.style.transformBox = 'fill-box';
    t.style.transformOrigin = 'center';
    labels[s.index] = t;
    el(t, 'tspan', { 'font-size': Math.round(fs * 0.65), dy: 3, fill: 'var(--muted)' }).textContent = s.octave;
    el(g, 'circle', { cx: x, cy: y, r: 24, fill: 'transparent' });
    return g;
  });
  const pics = drawHands(svg);

  // fingers: string index -> finger of the current guide. method: the last fingering method of the guide.
  let fingers = new Map(), method = 'courante';
  // The finger of string i flashes on its hand picture, in the colour of the note.
  const finger = (i) => pics.play(strings[i].hand, playedFinger(i, fingers, tuning, method), noteColor(strings[i].name));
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
  function guide(group, targets, strum = false, m = method) {
    const key = `${group}|${targets.left}|${targets.right}|${strum}|${m}`;
    if (key === lastKey) return;
    lastKey = key;
    method = m;
    const play = guideFingers(targets, tuning, method);
    fingers = play.map;

    for (const i of next) strEls[i].classList.remove('next');
    next = group;
    for (const i of next) strEls[i].classList.add('next');

    const gs = group.map((i) => strings[i]);
    const sameHand = gs.length > 0 && gs.every((s) => s.hand === gs[0].hand);
    nextName.replaceChildren();
    // A strum shows its first and last strings with an arrow, so that a long strum fits in the centre.
    const shown = strum ? [gs[0], gs.at(-1)] : gs;
    nextName.setAttribute('font-size', [52, 52, 40, 30, 24][Math.min(4, shown.length)]);
    nextName.setAttribute('fill', sameHand ? handColor(gs[0].hand) : 'var(--fg)');
    shown.forEach((s, k) => {
      el(nextName, 'tspan', { dx: k ? 12 : 0 }).textContent = `${strum && k ? '→ ' : ''}${s.name}`;
      el(nextName, 'tspan', { 'font-size': 18, fill: 'var(--muted)' }).textContent = s.octave;
    });
    nextLabel.textContent = gs.length ? 'CORDE SUIVANTE' : '';
    const hands = sameHand ? HAND[gs[0].hand] : 'Deux mains';
    nextHand.textContent = !gs.length ? '' : gs.length > 1 ? `${strum ? 'Grattez' : 'Ensemble'} · ${hands}`
      : `${hands} · ${FINGER_NAMES[fingers.get(group[0]) - 1]}`;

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
      const letter = FINGER_LETTERS[list[k][1] - 1], size = letter.length > 1 ? 10 : 12, first = k === 0;
      m.c.setAttribute('r', first ? 13 : 11);
      m.c.setAttribute('fill', first ? col : 'var(--surface)');
      m.label.setAttribute('font-size', size);
      m.label.setAttribute('y', CY - 250 + size * 0.375); // Centres the letter on the marker.
      m.label.setAttribute('fill', first ? 'var(--on-accent)' : col);
      m.label.textContent = letter;
      rot(m, angles[k]);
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
    const colour = getComputedStyle(svg).getPropertyValue(noteColor(s.name).slice(4, -1)).trim(), base = getComputedStyle(t).fill;
    t.animate([
      { transform: 'none', fill: base },
      { transform: `translate(${dx}px, ${dy}px) scale(${k})`, fill: colour, offset: 0.2 },
      { transform: `scale(${1 - 0.08 * h})`, offset: 0.55 },
      { transform: 'none', fill: base },
    ], { duration: 500, easing: 'ease-out' });
  }
  // finger(i): only the finger flash, for a string that sounds but does not count (a weak string on the microphone).
  return { guide, light: (i, grade) => flash(i, 'lit', grade === 'perfect'), wrong: (i) => flash(i, 'bad'), finger, pulse, mark };
}
