// Input: touch or mouse on the ring, computer keyboard (by event.code, any layout), Web MIDI.
import { stringForMidi } from './tuning.js';

// Strings of each hand in pitch order, low to high.
const KEYS = {
  left: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyQ', 'KeyW', 'KeyE', 'KeyR'],
  right: ['KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
};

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

// pointerdown plays at once: no click delay on touch screens. A pressed pointer that slides plays each
// new string it enters (a strum). Each pointer has its own state, so several fingers play together.
export function bindPointer(svg, onString) {
  const under = new Map(); // pointerId -> string index under the pointer, -1 between strings
  const stringAt = (target) => {
    const g = target?.closest?.('[data-i]');
    return g && svg.contains(g) ? Number(g.dataset.i) : -1;
  };
  svg.addEventListener('pointerdown', (e) => {
    const i = stringAt(e.target);
    under.set(e.pointerId, i);
    svg.setPointerCapture(e.pointerId); // pointerup comes back here, also outside the ring.
    if (i < 0) return;
    e.preventDefault();
    onString(i);
  });
  // The capture keeps the event target, so the string under the pointer comes from its position.
  svg.addEventListener('pointermove', (e) => {
    if (!under.has(e.pointerId)) return;
    const i = stringAt(document.elementFromPoint(e.clientX, e.clientY));
    if (i === under.get(e.pointerId)) return;
    under.set(e.pointerId, i);
    if (i >= 0) onString(i);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(type, (e) => under.delete(e.pointerId));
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
    const i = codes.get(e.code);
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
