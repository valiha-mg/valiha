// Hand pictures in the bottom corners of the ring: the left hand on the left, the right hand on the right.
// The fingers to play take the hand colour. The finger that plays flashes in the colour of its note.
import { fingersFor } from './fingers.js';
import { CHORD } from './score.js';
import { t, lang } from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';

// Pure. The fingers of a guide. targets: { left: [i], right: [i] }, the next strings of each hand (ring.guide).
// Returns { map, left, right }: map is string index -> finger (fingersFor of all targets), left and right are
// the fingers to play of each hand, in the order of the targets.
export function guideFingers(targets, tuning, method = 'courante') {
  const map = fingersFor([...targets.left, ...targets.right], tuning, method);
  return { map, left: targets.left.map((i) => map.get(i)), right: targets.right.map((i) => map.get(i)) };
}

// Pure. Strings struck together. groups: { left, right }, the last group { t, list } of each hand (t: the time of its
// first string, in seconds). String i of hand h struck at time t joins the group of its hand when t is at most CHORD
// after its first string, else it starts a new group. Returns the new groups.
export function strike(groups, i, h, t) {
  const g = groups[h], join = g && t - g.t <= CHORD;
  return { ...groups, [h]: join ? { t: g.t, list: g.list.includes(i) ? g.list : [...g.list, i] } : { t, list: [i] } };
}

// Pure. The fingers that play the strings of one group (strike): a next string keeps its finger in the guide map,
// the other strings get their fingers in the group (fingersFor). Returns a Map string index -> finger.
export function playedFingers(group, map, tuning, method = 'courante') {
  const own = fingersFor(group, tuning, method);
  return new Map(group.map((i) => [i, map.get(i) ?? own.get(i)]));
}

// Left hand seen from the back, fingers up, thumb on the right. Local units: 100 wide, 130 high, wrist at y 130.
// [finger, base x, base y, angle from vertical (degrees, + to the right), length, width at the base].
// Proportions of a real hand: middle finger 0.6 of the palm, little finger 0.7 of the middle finger.
// The thumb grows out of the side of the palm, under the index, at about 50 degrees: its base starts 2 units
// inside the palm, so that the line where the palm meets it stays under its fill.
const FINGERS = [
  [5, 24.5, 66, -14, 32, 10],
  [4, 35.5, 58.5, -5, 42, 11.5],
  [3, 47.5, 56, 1, 46, 12],
  [2, 59.5, 58.5, 7, 40, 11.5],
  [1, 70.6, 84.2, 50, 34, 17],
];
const f2 = (n) => +n.toFixed(2);

// Point at distance d along the finger from its base centre, and s to the right of its axis.
function at([, bx, by, a], d, s) {
  const r = (a * Math.PI) / 180, ux = Math.sin(r), uy = -Math.cos(r);
  return `${f2(bx + ux * d - uy * s)},${f2(by + uy * d + ux * s)}`;
}

// Outline of a finger, open at the base (the palm is under it), a little narrower at the tip.
// Then its joints (2 for the thumb, 3 segments for the others) and its nail, as thin lines.
function fingerPaths(f) {
  // The thumb starts in the palm and narrows more to its tip.
  const [n, , , , L, w] = f, h = w / 2, t = w * (n === 1 ? 0.37 : 0.44), e = L - t, b = n === 1 ? -2 : 0;
  const skin = `M${at(f, b, -h)}L${at(f, e, -t)}A${f2(t)},${f2(t)} 0 0 1 ${at(f, e, t)}L${at(f, b, h)}`;
  const joint = (d, k) => `M${at(f, d, -k)}Q${at(f, d + 1.5, 0)} ${at(f, d, k)}`;
  const joints = (n === 1 ? [0.66] : [0.45, 0.72]).map((p) => joint(L * p, w * 0.26)).join('');
  const nw = t * 0.62, top = L - 1.6, bot = L - 0.24 * L;
  const nail = `M${at(f, bot, -nw)}L${at(f, top - nw, -nw)}A${f2(nw)},${f2(nw)} 0 0 1 ${at(f, top - nw, nw)}L${at(f, bot, nw)}Q${at(f, bot - 2, 0)} ${at(f, bot, -nw)}`;
  return { skin, lines: joints + nail };
}

// Outline of the palm: the little finger side, the finger bases, the web down to the thumb, across the base of
// the thumb (under its fill), the round base of the thumb (thenar), the wrist. Open at the wrist.
function palmPath() {
  const base = (f, s, d = 0) => at(f, d, (s * f[5]) / 2);
  const [little, ring, middle, index, thumb] = FINGERS;
  return `M28,130C25,112 16,88 ${base(little, -1)}`
    + [little, ring, middle, index].map((f) => `L${base(f, -1)}L${base(f, 1)}`).join('')
    + `C66.5,66 66,73 ${base(thumb, -1, 2)}L${base(thumb, 1, 2)}C77,106 68,121 62,130`;
}

function el(parent, tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
}

// Place of the left hand in the ring (viewBox 600 x 600): the bottom left corner, out of the radius of the
// finger markers and of the palm arcs (271): its nearest point is 285 from the centre. The right hand is its mirror.
const PLACE = 'translate(-6,440) scale(1.05)';

// The point a little past the tip of finger f, in ring units: out of the mirrored group, so that a text on it reads.
function pastTip(f, h) {
  const [x, y] = at(f, f[4] + 6, 0).split(',').map(Number), px = -6 + 1.05 * x;
  return [f2(h === 'left' ? px : 600 - px), f2(440 + 1.05 * y)];
}

// Draws both hands at the end of svg (on top of the ring). l: the language of the captions (the video of a take can
// have its own). Returns { show(hand, fingers), play(hand, finger, colour), keys(map) }.
export function drawHands(svg, l = lang) {
  const fingers = { left: new Map(), right: new Map() };
  const letters = { left: new Map(), right: new Map() };
  const timers = new Map();
  for (const h of ['left', 'right']) {
    const g = el(svg, 'g', { class: `handpic ${h}` });
    const pic = el(g, 'g', { 'aria-hidden': 'true', transform: h === 'left' ? PLACE : `translate(600,0) scale(-1,1) ${PLACE}` });
    el(pic, 'path', { class: 'skin', d: palmPath() });
    for (const f of FINGERS) {
      const fg = el(pic, 'g', { class: 'finger', 'data-finger': f[0] });
      const { skin, lines } = fingerPaths(f);
      el(fg, 'path', { class: 'skin', d: skin });
      el(fg, 'path', { class: 'lines', d: lines });
      fingers[h].set(f[0], fg);
    }
    // The computer key of each finger (setting keyboard 'valiha'), past its tip. The help lists the keys for a
    // screen reader.
    const keys = el(g, 'g', { class: 'handkey', 'aria-hidden': 'true' });
    for (const f of FINGERS) {
      const [x, y] = pastTip(f, h);
      letters[h].set(f[0], el(keys, 'text', { x, y: y + 4, 'text-anchor': 'middle' }));
    }
    // Caption: a typed paper label (style.css, .handcap).
    const x = h === 'left' ? 48 : 552, cap = el(g, 'g', { class: 'handcap' });
    el(cap, 'rect', { x: x - 50, y: 579, width: 100, height: 20, rx: 1.5 });
    el(cap, 'text', { x, y: 593.8, 'text-anchor': 'middle' }).textContent = t(h === 'left' ? 'Main gauche' : 'Main droite', null, l);
  }
  return {
    // The fingers to play of hand h: list of fingers 1 to 5.
    show(h, list) {
      for (const [n, fg] of fingers[h]) fg.classList.toggle('on', list.includes(n));
    },
    // Finger n of hand h plays: the note colour for 0.2 s, then a CSS fade (style.css, .handpic .finger).
    play(h, n, colour) {
      const fg = fingers[h].get(n);
      if (!fg) return;
      fg.style.setProperty('--note', colour);
      fg.classList.add('hit');
      clearTimeout(timers.get(fg));
      timers.set(fg, setTimeout(() => fg.classList.remove('hit'), 200));
    },
    // The key letters: map is { left: Map(finger -> letter), right: ... }. A finger with no letter shows none.
    keys(map) {
      for (const h of ['left', 'right']) for (const [n, text] of letters[h]) text.textContent = map[h].get(n) ?? '';
    },
  };
}
