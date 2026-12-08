// Tuning of the learner: the pitches saved on the device, and the tuner screen "Accorder" (microphone or by hand).
// A lesson is a list of strings, not of pitches: a new pitch changes only the sound and the name of a string.
import { noteName, retune, changedStrings } from './tuning.js';
import { detectPitch, freqToPitch, nearestOctave, createStable } from './pitch.js';
import { openMic } from './mic.js';

export const TUNING_KEY = 'valiha.tuning.v1';

// The saved object, or {} for no value, bad JSON or no storage. Never throws.
function readSaved(storage) {
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(TUNING_KEY));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// Merges patch into the saved object, so that the pitches and the way keep each other. Never throws.
function writeSaved(patch, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(TUNING_KEY, JSON.stringify({ ...readSaved(storage), ...patch }));
  } catch {
    // No storage: the value lasts for this page only.
  }
}

// Returns the saved pitches of the tuning base (for example 'valiha-16'), or null. Never throws.
export function loadPitches(base, storage) {
  const v = readSaved(storage);
  return v.base === base && Array.isArray(v.pitches) ? v.pitches : null;
}
export const savePitches = (base, pitches, storage) => writeSaved({ base, pitches }, storage);

// The way of the tuner: 'follow' (the app takes the pitch of the valiha) or 'tune' (the learner tunes the valiha
// to the app). A missing or bad value gives 'follow'.
export const loadWay = (storage) => (readSaved(storage).way === 'tune' ? 'tune' : 'follow');
export const saveWay = (way, storage) => writeSaved({ way }, storage);

/* ---------- Tuner screen ---------- */
const LIMIT = "Limite atteinte : une octave d'écart avec la corde de référence";
const QUIET = 1200; // ms: after each sound of the app, the microphone is ignored, so that it does not hear the app.
const NEXT = 700; // ms: "follow" way, time to read the result before the next string.
const HOLD = 1000; // ms: "tune" way, time in tune before the next string.
const IN_TUNE = 5; // cents.
const FAR = 6; // semitones: a note further from the string is an other string.
const MIN_GAP = 0.5; // semitones: a note this near the string just recorded is that string, still ringing.

const note = (m) => { const { name, octave } = noteName(m); return `${name} ${octave}`; };
const signed = (c) => (c > 0 ? `+${c}` : c < 0 ? `−${-c}` : '0');
const cents = (c) => `${signed(c)} ${Math.abs(c) > 1 ? 'cents' : 'cent'}`;
const round2 = (p) => Math.round(p * 100) / 100; // Whole cents.
const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; }; // The same text is not read again.

let base = null, pitches = [], audio = null, ui = null, order = [], bound = false;
let cur = 0, way = 'follow', done = new Set();
let mic = null, micRun = 0, buf = null, raf = 0;
const stable = createStable();
let quietUntil = 0, inTuneSince = null, last = null, hold = false, holdTimer = 0, undoTimer = 0, beforeReset = null;

function setDisabled(btn, off, why, label) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  btn.title = off ? why : label;
}

const status = (text) => setText($('tun-status'), text);

// Writes the tuning and the current string into the panel. keepRange: the fine slider is in a drag.
function paint(keepRange = false) {
  const tuned = retune(base, pitches), s = tuned.strings[cur], n = cur + 1;
  setText($('tun-ask'), `Pincez la corde ${n} de votre valiha`);
  $('tun-dot').className = `tun-dot ${s.hand === 'left' ? 'lh' : 'rh'}`;
  setText($('tun-name'), `${s.name} ${s.octave}${s.cents ? ` ${cents(s.cents)}` : ''}${s.pitch !== s.midi ? ` (réf. ${note(s.midi)})` : ''}`);
  for (const b of $('tun-strings').children) {
    const i = Number(b.dataset.i), t = tuned.strings[i];
    const state = i === cur ? 'courante' : done.has(i) ? 'réglée' : 'à faire';
    b.dataset.state = i === cur ? 'cur' : done.has(i) ? 'done' : '';
    b.toggleAttribute('aria-current', i === cur);
    const label = `Corde ${i + 1}, ${t.name} ${t.octave}, ${state}`;
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  const range = $('tun-fine');
  if (!keepRange) { range.value = s.cents; range.dataset.m = Math.round(s.pitch); }
  setText($('tun-fineout'), cents(Number(range.value)));
  const [down, up] = document.querySelectorAll('#tuner [data-act="step"]');
  setDisabled(down, s.pitch - 1 < s.midi - 12, LIMIT, `Baisser la corde ${n} d'un demi-ton`);
  setDisabled(up, s.pitch + 1 > s.midi + 12, LIMIT, `Monter la corde ${n} d'un demi-ton`);
  const [allDown, allUp] = document.querySelectorAll('#tuner [data-act="all"]');
  setDisabled(allDown, tuned.strings.some((x) => x.pitch - 1 < x.midi - 12), LIMIT, "Baisser toutes les cordes d'un demi-ton");
  setDisabled(allUp, tuned.strings.some((x) => x.pitch + 1 > x.midi + 12), LIMIT, "Monter toutes les cordes d'un demi-ton");
  setDisabled(document.querySelector('#tuner [data-act="reset"]'), !changedStrings(tuned), "L'accordage est déjà standard", '');
  return tuned;
}

// The microphone ignores the next QUIET ms and the detection starts again.
function restart(ms = 0) {
  quietUntil = Math.max(quietUntil, performance.now() + ms);
  stable.push(null);
  inTuneSince = null;
}

// Plays string i with the app sound, also when the learner turned the valiha sound off: they asked for this note.
function sound(i) {
  const on = audio.on;
  audio.on = true;
  audio.pluck(pitches[i]);
  audio.on = on;
  ui.light(i);
  restart(QUIET);
}

// Saves the new pitches, tells the app, then paints. play: string index to pluck, or -1.
function commit(next, play = -1, keepRange = false) {
  pitches = next.map(round2);
  savePitches(base.id, pitches);
  ui.change(paint(keepRange));
  ui.mark(cur);
  if (play >= 0) sound(play);
}

function setPitch(i, p, play = true, keepRange = false) {
  if (Math.abs(p - base.strings[i].midi) > 12) return;
  commit(pitches.map((q, k) => (k === i ? p : q)), play ? i : -1, keepRange);
}

// Makes string i the current string. byUser: a choice of the learner, so the last result is old.
function select(i, byUser) {
  cur = i;
  clearTimeout(holdTimer);
  hold = false;
  restart();
  if (byUser) { last = null; status(''); }
  paint();
  ui.mark(i);
}

// The next string not yet set, after the current one in pitch order. When all are set, the detection stops.
function advance() {
  const k = order.indexOf(cur), next = [...order.slice(k + 1), ...order.slice(0, k)].find((i) => !done.has(i));
  if (next !== undefined) { select(next, false); return; }
  hold = true;
  paint();
  status(`Accordage terminé : ${done.size} ${done.size > 1 ? 'cordes réglées' : 'corde réglée'}`);
}

// Shows the heard pitch p (or null with a text), the needle at dev cents, green when ok.
function show(p, text = 'Aucune note', dev = 0, ok = false) {
  const m = $('tun-meter'), r = p === null ? 0 : Math.round(p);
  m.toggleAttribute('data-on', p !== null);
  m.toggleAttribute('data-ok', ok);
  setText($('tun-note'), p === null ? text : note(r));
  setText($('tun-cents'), p === null ? '' : cents(Math.round((p - r) * 100) || 0));
  $('tun-needle').style.left = `${50 + Math.max(-50, Math.min(50, dev))}%`;
}

function listen() {
  raf = requestAnimationFrame(listen);
  const now = performance.now();
  if (now < quietUntil) return;
  mic.read(buf);
  const r = detectPitch(buf, mic.sampleRate), ref = way === 'tune' ? pitches[cur] : base.strings[cur].midi;
  if (!r) { show(null); restart(); return; }
  const p = nearestOctave(freqToPitch(r.freq), ref);
  if (Math.abs(p - ref) > FAR) { show(null, `Trop loin de ${note(Math.round(ref))} : vérifiez la corde`); restart(); return; }
  const dev = Math.round(100 * (way === 'tune' ? p - ref : p - Math.round(p)));
  show(p, '', dev, way === 'tune' && Math.abs(dev) <= IN_TUNE);
  if (hold) return;
  if (way === 'tune') {
    // Classic tuner: nothing is saved. In tune for HOLD ms: the next string.
    if (Math.abs(dev) > IN_TUNE) { inTuneSince = null; return; }
    inTuneSince ??= now;
    if (now - inTuneSince < HOLD) return;
    done.add(cur);
    status(`Corde ${cur + 1} juste`);
    advance();
    return;
  }
  // ponytail: two strings tuned less than a half tone apart cannot be set with the microphone; set them by hand.
  if (last !== null && Math.abs(p - last) < MIN_GAP) { stable.push(null); return; }
  const got = stable.push(p, now);
  if (got === null) return;
  last = got;
  done.add(cur);
  setPitch(cur, got, false);
  const s = retune(base, pitches).strings[cur];
  status(`Corde ${cur + 1} réglée : ${s.name} ${s.octave} ${cents(s.cents)}`);
  hold = true;
  holdTimer = setTimeout(advance, NEXT);
}

async function startMic() {
  const run = ++micRun, meter = $('tun-meter');
  meter.dataset.mic = 'wait';
  setText($('tun-micmsg'), 'Autorisez le micro dans le navigateur.');
  try {
    const m = await openMic();
    if (run !== micRun) { m.close(); return; } // The screen closed during the request.
    mic = m;
    buf = new Float32Array(m.analyser.fftSize);
    delete meter.dataset.mic;
    show(null);
    restart();
    listen();
  } catch (e) {
    if (run !== micRun) return;
    meter.dataset.mic = 'error';
    setText($('tun-micmsg'), `${e.message} Le réglage à la main reste possible.`);
    $('tun-retry').hidden = !navigator.mediaDevices?.getUserMedia; // No retry on a page that is not secure.
  }
}

function setUndo(on) {
  clearTimeout(undoTimer);
  document.querySelector('#tuner [data-act="reset"]').hidden = on;
  document.querySelector('#tuner [data-act="undo"]').hidden = !on;
  if (on) undoTimer = setTimeout(() => setUndo(false), 6000);
}

function act(name, el) {
  if (el.getAttribute('aria-disabled') === 'true') return;
  const d = Number(el.dataset.d);
  if (name === 'pick') select(Number(el.dataset.i), true);
  if (name === 'play') sound(cur);
  if (name === 'step') setPitch(cur, pitches[cur] + d);
  if (name === 'all') commit(pitches.map((p) => p + d), cur);
  if (name === 'reset' && confirm("Rétablir l'accordage standard ? Chaque corde reprend sa note de référence.")) {
    beforeReset = pitches;
    commit(base.strings.map((s) => s.midi));
    setUndo(true);
    status('Accordage standard rétabli.');
  }
  if (name === 'undo' && beforeReset) { commit(beforeReset); setUndo(false); status(''); }
  if (name === 'mic') startMic();
  if (name === 'done') closeTuner();
}

function bind() {
  bound = true;
  const panel = $('tuner');
  panel.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && base) act(el.dataset.act, el);
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'tun-fine') setPitch(cur, Number(e.target.dataset.m) + Number(e.target.value) / 100, false, true);
  });
  panel.addEventListener('change', (e) => {
    if (e.target.id === 'tun-fine') { paint(); sound(cur); }
    if (e.target.name === 'way') {
      way = e.target.value;
      saveWay(way);
      panel.dataset.way = way;
      select(cur, true);
    }
  });
  // Space on a button of the panel clicks it: it must not reach the play shortcut of the lesson.
  for (const type of ['keydown', 'keyup']) panel.addEventListener(type, (e) => { if (e.code === 'Space') e.stopPropagation(); });
}

// Opens the tuner panel and starts the microphone. Call it in a user gesture.
// tuning: the tuning of the app (from retune). sound: the app audio object.
// hooks: { change(next) new tuning, mark(i) current string on the ring (-1: none), light(i) string i plays, close() }.
export function openTuner(tuning, sound, hooks) {
  if (base) return;
  if (!bound) bind();
  base = tuning;
  audio = sound;
  ui = hooks;
  pitches = tuning.strings.map((s) => s.pitch ?? s.midi);
  order = [...tuning.strings].sort((a, b) => a.midi - b.midi).map((s) => s.index);
  done = new Set();
  way = loadWay();
  $('tuner').dataset.way = way;
  for (const r of document.querySelectorAll('#tuner input[name="way"]')) r.checked = r.value === way;
  $('tun-strings').innerHTML = order.map((i) => `<button type="button" class="tun-pill" data-act="pick" data-i="${i}"><span>${i + 1}</span></button>`).join('');
  setUndo(false);
  show(null);
  select(order[0], true);
  startMic();
}

// A string played on the ring, the computer keys or MIDI while the tuner is open: it becomes current and plays.
export function pickString(i) {
  if (!base) return;
  select(i, true);
  sound(i);
}

// Stops the microphone and leaves the tuner screen.
export function closeTuner() {
  if (!base) return;
  micRun++;
  cancelAnimationFrame(raf);
  clearTimeout(holdTimer);
  mic?.close();
  mic = null;
  setUndo(false);
  base = null;
  ui.mark(-1);
  ui.close();
}
