// Input: touch or mouse on the ring, computer keyboard (by event.code, any layout), Web MIDI.
import { stringForMidi } from './tuning.js';
import { ownFingers } from './fingers.js';

// Strings of each hand in pitch order, low to high.
const KEYS = {
  left: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyQ', 'KeyW', 'KeyE', 'KeyR'],
  right: ['KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
};

// Setting keyboard 'valiha': one key per finger, fingers 1 (pouce) to 5 (auriculaire). The keys follow a curve, as
// the lengths of the fingers. AZERTY: left Q Z E F C, right , J I O M.
export const FINGER_KEYS = {
  left: ['KeyC', 'KeyF', 'KeyE', 'KeyW', 'KeyA'],
  right: ['KeyM', 'KeyJ', 'KeyI', 'KeyO', 'Semicolon'],
};

// Pure. Map(code -> { hand, finger }) of the finger keys.
export const fingerKeys = () => new Map(['left', 'right'].flatMap((hand) => FINGER_KEYS[hand].map((code, k) => [code, { hand, finger: k + 1 }])));

// Pure. The strings that the key of finger f of hand h plays. targets: { left: [i], right: [i] }, the next strings of
// each hand (ring.guide); map: their fingers (guideFingers). First the targets of hand h whose finger is f (a thumb
// sweep gives two strings). Else one string of this finger (ownFingers): the nearest one to last (the last string of
// this key, when it is still a string of hand h), else the top one. Returns [] when the finger has no string.
export function stringsForFinger(h, f, targets, map, tuning, method, last) {
  const next = targets[h].filter((i) => map.get(i) === f);
  if (next.length) return next;
  const own = ownFingers(tuning, method), top = (i) => Math.abs(tuning.strings[i].angle);
  const mine = tuning.strings.filter((s) => s.hand === h && own.get(s.index) === f).map((s) => s.index).sort((a, b) => top(a) - top(b));
  if (!mine.length) return [];
  if (tuning.strings[last]?.hand !== h) return [mine[0]]; // No last string, or one of another valiha.
  return [mine.reduce((a, b) => (Math.abs(top(b) - top(last)) < Math.abs(top(a) - top(last)) ? b : a))];
}

// Returns { codes: Map(code -> string index), left: [{ code, string }], right: [...] }.
export function keyMap(tuning) {
  const codes = new Map(), out = { codes };
  for (const hand of ['left', 'right']) {
    const list = tuning.strings.filter((s) => s.hand === hand).sort((a, b) => a.midi - b.midi);
    out[hand] = list.slice(0, KEYS[hand].length).map((s, k) => ({ code: KEYS[hand][k], string: s.index }));
    for (const e of out[hand]) codes.set(e.code, e.string);
  }
  return out;
}

// Printed key for each code: from the keyboard layout when the browser gives it, else from the code.
export async function printedKeys(codes) {
  const fallback = (c) => (c === 'Semicolon' ? ';' : c.replace(/^Key/, ''));
  let layout = null;
  try { layout = await navigator.keyboard?.getLayoutMap(); } catch { /* Not allowed here: use the fallback. */ }
  return new Map(codes.map((c) => [c, (layout?.get(c) || fallback(c)).toUpperCase()]));
}

export const isTextField = (el) => el?.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

// Zones of the ring (viewBox 600, centre 300,300, angle 0 at the top, clockwise), from the hollow edge (178) to the
// edge of the view (300). A string zone is the part of the gap near a string (STRING_PART of the gap on each side).
// A pair zone is the rest of the gap, outside the wall (from PAIR_IN): it plays the two neighbour strings.
const STRING_PART = 0.3, PAIR_IN = 228;

// Returns the string indices of the zone at x, y: [i], [i, j] in ascending order (only when pairs is true), or [].
export function zoneAt(tuning, x, y, pairs) {
  const r = Math.hypot(x - 300, y - 300), list = tuning.strings;
  if (r < 178 || r > 300 || !list.length) return [];
  const th = (Math.atan2(x - 300, 300 - y) * 180) / Math.PI;
  const d = list.map((s) => (((th - s.angle) % 360) + 540) % 360 - 180);
  // i: the nearest string. j: the nearest string on the other side of the point.
  let i = 0, j = -1;
  d.forEach((v, k) => { if (Math.abs(v) < Math.abs(d[i])) i = k; });
  d.forEach((v, k) => { if ((d[i] >= 0 ? v < 0 : v > 0) && (j < 0 || Math.abs(v) < Math.abs(d[j]))) j = k; });
  if (j < 0 || Math.abs(d[i]) / (Math.abs(d[i]) + Math.abs(d[j])) <= STRING_PART) return [list[i].index];
  return pairs && r >= PAIR_IN ? [list[i].index, list[j].index].sort((a, b) => a - b) : [];
}

// The strings to play when a pressed pointer moves from the zone prev to the zone zone. A pair sounds only when the
// pointer comes from no zone (from the hollow or the wall): a strum along the outside crosses the pairs silently.
export function entered(prev, zone) {
  if (zone.length === prev.length && zone.every((i, k) => i === prev[k])) return [];
  return zone.length === 1 || (zone.length === 2 && !prev.length) ? zone : [];
}

// pointerdown plays at once: no click delay on touch screens. A pressed pointer that slides plays the strings of each
// zone it enters (entered). Each pointer has its own state, so several fingers play together.
// tuning(): the current tuning. pairs(): true when the pair zones play (touch screen or setting "Valiha chromatique",
// not on the tuner screen). onPair(i, j): a press right in a pair zone; with no onPair, its two strings play. A slide
// that enters a pair zone always plays its two strings (a strum from the inside outwards).
export function bindPointer(svg, tuning, onString, { pairs = () => false, onPair = null } = {}) {
  const zones = new Map(); // pointerId -> the zone under the pointer (zoneAt)
  // The capture keeps the event target, so the zone comes from the position in the viewBox.
  const zoneOf = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return zoneAt(tuning(), p.x, p.y, pairs());
  };
  // A pair: two strings in the same tick, as a chord. press: the pointer goes down there (onPair), not a slide.
  const play = (list, press = false) => { if (press && list.length === 2 && onPair) onPair(...list); else for (const i of list) onString(i); };
  svg.addEventListener('pointerdown', (e) => {
    const zone = zoneOf(e);
    zones.set(e.pointerId, zone);
    svg.setPointerCapture(e.pointerId); // pointerup comes back here, also outside the ring.
    if (!zone.length) return;
    e.preventDefault();
    play(zone, true);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!zones.has(e.pointerId)) return;
    const zone = zoneOf(e);
    play(entered(zones.get(e.pointerId), zone));
    zones.set(e.pointerId, zone);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(type, (e) => zones.delete(e.pointerId));
  svg.addEventListener('contextmenu', (e) => e.preventDefault()); // A long press holds a string, no menu.
}

// An open modal dialog owns the keys: no string, no play toggle under it.
const modalOpen = () => document.querySelector('dialog[open]:modal') !== null;

export function bindKeys(codes, onString, onSpace) {
  addEventListener('keydown', (e) => {
    if (isTextField(e.target) || e.ctrlKey || e.metaKey || e.altKey || modalOpen()) return;
    if (e.code === 'Space') {
      e.preventDefault(); // Space toggles play, also when a button has the focus.
      if (!e.repeat) onSpace();
      return;
    }
    const i = e.shiftKey ? undefined : codes.get(e.code); // Shift and a key: a command of the app (Maj+R), no string.
    if (i === undefined || e.repeat) return;
    e.preventDefault();
    onString(i);
  });
  // Stop the focused button from a click on Space key up.
  addEventListener('keyup', (e) => { if (e.code === 'Space' && !isTextField(e.target) && !modalOpen()) e.preventDefault(); });
}

// Web MIDI. Access is asked only on connect() (Chrome shows a permission prompt).
// onString(i, velocity). onState(state, names): 'unsupported' | 'idle' | 'denied' | 'none' | 'connected',
// or 'outside' when 5 notes in a row match no string (an event: the device stays connected).
// octave(): shift of the keyboard in octaves, read at each note, so that a settings change applies at once.
// onOff(i): a key of string i goes up (note-off, or note-on with velocity 0). The studio uses it for the note length.
const OUTSIDE = 5;
export function createMidi(tuning, onString, onState, { octave = () => 0, onOff = () => {} } = {}) {
  if (!navigator.requestMIDIAccess) {
    onState('unsupported');
    return { connect() {} };
  }
  onState('idle');
  let access = null, misses = 0;
  const onMessage = (e) => {
    const [status, note, velocity] = e.data, type = status & 0xf0;
    if (type !== 0x80 && type !== 0x90) return;
    const i = stringForMidi(tuning, note + 12 * octave());
    if (type === 0x80 || !(velocity > 0)) {
      if (i >= 0) onOff(i);
      return;
    }
    if (i >= 0) {
      misses = 0;
      onString(i, velocity);
    } else if (++misses === OUTSIDE) {
      misses = 0;
      onState('outside');
    }
  };
  const update = () => {
    const inputs = [...access.inputs.values()];
    for (const input of inputs) input.onmidimessage = onMessage;
    onState(inputs.length ? 'connected' : 'none', inputs.map((input) => input.name).join(', '));
  };
  return {
    async connect() {
      if (access) return update();
      try {
        access = await navigator.requestMIDIAccess();
      } catch {
        return onState('denied');
      }
      access.onstatechange = update;
      update();
    },
  };
}
