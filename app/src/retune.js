// The tuner screen "Accorder" of the valiha of the learner (microphone or by hand). The app owns and saves the valihas.
// A lesson is a list of strings, not of pitches: a new pitch changes only the sound and the name of a string.
import { noteLabel, buildInstrument, changedStrings, defaultStrings, keyOf, transposeOf, MIN_PITCH, MAX_PITCH } from './tuning.js';
import { detectPitch, freqToPitch, nearestOctave, createStable } from './pitch.js';
import { openMic, encodeWav } from './mic.js';
import { t, tn } from './i18n.js';

/* ---------- Tuner screen ---------- */
const LIMIT = t("Limite atteinte : une octave d'écart avec la corde de référence");
const QUIET = 1200; // ms: after each sound of the app, the microphone is ignored, so that it does not hear the app.
const NEXT = 700; // ms: "follow" way, time to read the result before the next string.
const HOLD = 1000; // ms: "tune" way, time in tune before the next string.
const IN_TUNE = 5; // cents.
const FAR = 6; // semitones: a note further from the string is an other string.
const CLOSE = 0.8; // semitones: "follow" way, after the first string set, the tolerance around the expected pitch.
const RECORD = 20; // s: length of the debug recording (?debug).
const MIN_GAP = 0.5; // semitones: a note this near the string just recorded is that string, still ringing.

const signed = (c) => (c > 0 ? `+${c}` : c < 0 ? `−${-c}` : '0');
const cents = (c) => tn(Math.abs(c), '{c} cent', '{c} cents', { c: signed(c) });
const round2 = (p) => Math.round(p * 100) / 100; // Whole cents.
const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; }; // The same text is not read again.
// One line of fixed height: a long text is cut, its title gives it in full.
const setLine = (el, text) => { setText(el, text); el.title = text; };

let inst = null, ref = [], audio = null, ui = null, order = [], bound = false;
let cur = 0, way = 'follow', done = new Set(), heard = new Map(); // heard: string -> pitch set with the microphone.
let rec = null, debug = false; // rec: the debug recording in progress, { blocks, left }.
let mic = null, micRun = 0, buf = null, raf = 0;
const stable = createStable();
let complete = false; // All strings are set: the screen shows the heard note only, with no target.
let quietUntil = 0, inTuneSince = null, last = null, hold = false, holdTimer = 0, undoTimer = 0, beforeReset = null;

function setDisabled(btn, off, why, label) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  btn.title = off ? why : label;
}

const status = (text) => setLine($('tun-status'), text);
const pitchOf = (i) => inst.strings[i].pitch;
// Why string i cannot take pitch p, or '' when it can. ref[i] is the standard pitch of string i in the key of the valiha.
const limit = (r, p) => (p > MAX_PITCH ? t('Limite atteinte : {note} est la note la plus aiguë', { note: noteLabel(MAX_PITCH) })
  : p < MIN_PITCH ? t('Limite atteinte : {note} est la note la plus grave', { note: noteLabel(MIN_PITCH) })
    : Math.abs(p - r) > 12 ? LIMIT : '');
// One string stays within an octave of its standard pitch plus the transposition of the valiha.
const limitOf = (i, p) => limit(ref[i] + transposeOf(inst), p);
// Why all the strings of the valiha `instrument` cannot move by d semitones, or '' when they can ("Tout décaler",
// "Transposer" and "Octave" of the menu of the valihas). The strings move together: only MIN_PITCH and MAX_PITCH limit.
export const shiftWhy = (instrument, d) => instrument.strings.map((s) => limit(s.pitch + d, s.pitch + d)).find(Boolean) ?? '';
const firstLimit = (d) => shiftWhy(inst, d);

// "follow" way: the pitch that the microphone should hear for string i, and the tolerance in semitones.
// ref: the reference pitch of each string. heard: Map(string -> pitch) of the strings set with the microphone in
// this tuning session. The valiha is off the reference by about the same amount on all strings: the median of
// these offsets (string i out). With no other string set: the reference, with a tolerance of FAR.
// Thus a neighbour string plucked by mistake is not taken for string i.
export function expectedPitch(i, ref, heard) {
  const d = [...heard].filter(([k]) => k !== i).map(([k, p]) => p - ref[k]).sort((a, b) => a - b), n = d.length;
  if (!n) return { pitch: ref[i], tol: FAR };
  return { pitch: ref[i] + (n % 2 ? d[(n - 1) / 2] : (d[n / 2 - 1] + d[n / 2]) / 2), tol: CLOSE };
}

// Writes the tuning and the current string into the panel. keepRange: the fine slider is in a drag.
function paint(keepRange = false) {
  const tuned = buildInstrument(inst), s = tuned.strings[cur], n = cur + 1;
  setText($('tun-ask'), complete ? t('Accordage terminé') : t('Pincez la corde {n} de votre valiha', { n }));
  $('tun-dot').className = `tun-dot ${s.hand === 'left' ? 'lh' : 'rh'}`;
  setLine($('tun-name'), `${noteLabel(s.midi)}${s.cents ? ` ${cents(s.cents)}` : ''}${s.pitch !== ref[cur] ? ` ${t('(réf. {note})', { note: noteLabel(ref[cur]) })}` : ''}`);
  for (const r of document.querySelectorAll('#tuner input[name="hand"]')) r.checked = r.value === s.hand;
  for (const b of $('tun-strings').children) {
    const i = Number(b.dataset.i), str = tuned.strings[i];
    const state = i === cur ? t('courante') : done.has(i) ? t('réglée') : t('à faire');
    b.dataset.state = i === cur ? 'cur' : done.has(i) ? 'done' : '';
    b.toggleAttribute('aria-current', i === cur);
    const label = t('Corde {n}, {note}, {state}', { n: i + 1, note: noteLabel(str.midi), state });
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  const range = $('tun-fine');
  if (!keepRange) { range.value = s.cents; range.dataset.m = Math.round(s.pitch); }
  setText($('tun-fineout'), cents(Number(range.value)));
  const [down, up] = document.querySelectorAll('#tuner [data-act="step"]');
  setDisabled(down, Boolean(limitOf(cur, s.pitch - 1)), limitOf(cur, s.pitch - 1), t("Baisser la corde {n} d'un demi-ton", { n }));
  setDisabled(up, Boolean(limitOf(cur, s.pitch + 1)), limitOf(cur, s.pitch + 1), t("Monter la corde {n} d'un demi-ton", { n }));
  const [allDown, allUp] = document.querySelectorAll('#tuner [data-act="all"]');
  setDisabled(allDown, Boolean(firstLimit(-1)), firstLimit(-1), t("Baisser toutes les cordes d'un demi-ton"));
  setDisabled(allUp, Boolean(firstLimit(1)), firstLimit(1), t("Monter toutes les cordes d'un demi-ton"));
  setDisabled(document.querySelector('#tuner [data-act="reset"]'), !changedStrings(tuned), t("L'accordage est déjà standard"), '');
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
  audio.pluck(pitchOf(i));
  audio.on = on;
  ui.light(i);
  restart(QUIET);
}

// Saves the new strings ({ pitch, hand }), tells the app, then paints. play: string index to pluck, or -1.
function commit(strings, play = -1, keepRange = false) {
  inst = { ...inst, strings: strings.map((s) => ({ pitch: round2(s.pitch), hand: s.hand })) };
  ui.change(inst);
  paint(keepRange);
  ui.mark(cur);
  if (play >= 0) sound(play);
}

function setPitch(i, p, play = true, keepRange = false) {
  if (limitOf(i, p)) return;
  commit(inst.strings.map((s, k) => (k === i ? { ...s, pitch: p } : s)), play ? i : -1, keepRange);
}

// Makes string i the current string. byUser: a choice of the learner, so the last result is old.
function select(i, byUser) {
  cur = i;
  complete = false;
  clearTimeout(holdTimer);
  hold = false;
  $('tun-try').hidden = true;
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
  complete = true;
  paint();
  $('tun-try').hidden = false;
  status(tn(done.size, 'Accordage terminé : {n} corde réglée', 'Accordage terminé : {n} cordes réglées'));
}

// Shows the heard pitch p (or null with a text), the needle at dev cents, green when ok.
function show(p, text = t('Aucune note'), dev = 0, ok = false) {
  const m = $('tun-meter'), r = p === null ? 0 : Math.round(p);
  m.toggleAttribute('data-on', p !== null);
  m.toggleAttribute('data-ok', ok);
  setLine($('tun-note'), p === null ? text : noteLabel(r));
  setText($('tun-cents'), p === null ? '' : cents(Math.round((p - r) * 100) || 0));
  $('tun-needle').style.left = `${50 + Math.max(-50, Math.min(50, dev))}%`;
}

function listen() {
  raf = requestAnimationFrame(listen);
  const now = performance.now();
  if (now < quietUntil) return;
  mic.read(buf);
  const r = detectPitch(buf, mic.sampleRate);
  const { pitch: target, tol } = way === 'tune' ? { pitch: pitchOf(cur), tol: FAR } : expectedPitch(cur, ref, heard);
  if (!r) { show(null); restart(); return; }
  if (complete) { const q = freqToPitch(r.freq); show(q, '', Math.round(100 * (q - Math.round(q)))); return; }
  const p = nearestOctave(freqToPitch(r.freq), target);
  if (Math.abs(p - target) > tol) {
    show(null, way === 'tune' ? t('Trop loin de {note} : vérifiez la corde', { note: noteLabel(Math.round(target)) })
      : t('Est-ce bien la corde {n} ? On attend environ {note}', { n: cur + 1, note: noteLabel(Math.round(target)) }));
    restart();
    return;
  }
  const dev = Math.round(100 * (way === 'tune' ? p - target : p - Math.round(p)));
  show(p, '', dev, way === 'tune' && Math.abs(dev) <= IN_TUNE);
  if (hold) return;
  if (way === 'tune') {
    // Classic tuner: nothing is saved. In tune for HOLD ms: the next string.
    if (Math.abs(dev) > IN_TUNE) { inTuneSince = null; return; }
    inTuneSince ??= now;
    if (now - inTuneSince < HOLD) return;
    done.add(cur);
    status(t('Corde {n} juste', { n: cur + 1 }));
    advance();
    return;
  }
  // ponytail: two strings tuned less than a half tone apart cannot be set with the microphone; set them by hand.
  if (last !== null && Math.abs(p - last) < MIN_GAP) { stable.push(null); return; }
  const got = stable.push(p, now);
  if (got === null) return;
  last = got;
  done.add(cur);
  heard.set(cur, got);
  setPitch(cur, got, false);
  const s = buildInstrument(inst).strings[cur];
  status(t('Corde {n} réglée : {note} {cents}', { n: cur + 1, note: noteLabel(s.midi), cents: cents(s.cents) }));
  hold = true;
  holdTimer = setTimeout(advance, NEXT);
}

async function startMic() {
  const run = ++micRun, meter = $('tun-meter');
  meter.dataset.mic = 'wait';
  setLine($('tun-micmsg'), t('Autorisez le micro dans le navigateur.'));
  try {
    const m = await openMic(debug ? { onSamples: record } : {});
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
    setLine($('tun-micmsg'), t('{error} Le réglage à la main reste possible.', { error: e.message }));
    $('tun-retry').hidden = !navigator.mediaDevices?.getUserMedia; // No retry on a page that is not secure.
  }
}

// Debug (?debug): the raw samples of the microphone, RECORD seconds, then a WAV download.
function setRecording(on) {
  const b = $('tun-rec');
  b.textContent = on ? t('Enregistrement en cours') : t('Enregistrer {s} s (WAV)', { s: RECORD });
  if (on) b.setAttribute('aria-disabled', 'true');
  else b.removeAttribute('aria-disabled');
}
function record(block) {
  if (!rec || !mic) return;
  rec.blocks.push(block.subarray(0, rec.left));
  rec.left -= block.length;
  if (rec.left > 0) return;
  const all = new Float32Array(rec.blocks.reduce((n, b) => n + b.length, 0));
  rec.blocks.reduce((at, b) => { all.set(b, at); return at + b.length; }, 0);
  rec = null;
  setRecording(false);
  const url = URL.createObjectURL(new Blob([encodeWav(all, mic.sampleRate)], { type: 'audio/wav' }));
  Object.assign(document.createElement('a'), { href: url, download: 'valiha-micro.wav' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// "Annuler" takes the place of the reset button for 6 s (same cell, index.html .tun-swap). The focus follows.
function setUndo(on) {
  clearTimeout(undoTimer);
  const reset = document.querySelector('#tuner [data-act="reset"]'), undo = document.querySelector('#tuner [data-act="undo"]');
  const focus = document.activeElement === (on ? reset : undo);
  reset.hidden = on;
  undo.hidden = !on;
  if (focus) (on ? undo : reset).focus();
  if (on) undoTimer = setTimeout(() => setUndo(false), 6000);
}

function act(name, el) {
  if (el.getAttribute('aria-disabled') === 'true') return;
  const d = Number(el.dataset.d);
  if (name === 'pick') select(Number(el.dataset.i), true);
  if (name === 'play') sound(cur);
  if (name === 'step') setPitch(cur, pitchOf(cur) + d);
  if (name === 'all') commit(inst.strings.map((s) => ({ ...s, pitch: s.pitch + d })), cur);
  if (name === 'reset' && confirm(t("Rétablir l'accordage standard ? Chaque corde reprend sa note et sa main standard."))) {
    beforeReset = inst.strings;
    commit(defaultStrings(inst.strings.length, keyOf(inst)));
    setUndo(true);
    status(t('Accordage standard rétabli.'));
  }
  if (name === 'undo' && beforeReset) { commit(beforeReset); setUndo(false); status(''); }
  if (name === 'mic') startMic();
  if (name === 'done') closeTuner();
  if (name === 'try') { closeTuner(); ui.micPlay(); }
  if (name === 'record' && mic && !rec) { rec = { blocks: [], left: RECORD * mic.sampleRate }; setRecording(true); }
}

function bind() {
  bound = true;
  debug = new URLSearchParams(location.search).has('debug');
  $('tun-rec').hidden = !debug;
  const panel = $('tuner');
  panel.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && inst) act(el.dataset.act, el);
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'tun-fine') setPitch(cur, Number(e.target.dataset.m) + Number(e.target.value) / 100, false, true);
  });
  panel.addEventListener('change', (e) => {
    if (!inst) return;
    if (e.target.id === 'tun-fine') { paint(); sound(cur); }
    if (e.target.name === 'hand') commit(inst.strings.map((s, k) => (k === cur ? { ...s, hand: e.target.value } : s)));
    if (e.target.name === 'way') {
      way = e.target.value;
      ui.way(way);
      panel.dataset.way = way;
      select(cur, true);
    }
  });
  // Space on a button of the panel clicks it: it must not reach the play shortcut of the lesson.
  for (const type of ['keydown', 'keyup']) panel.addEventListener(type, (e) => { if (e.code === 'Space') e.stopPropagation(); });
}

// Shows the valiha `next` in the open tuner: its strings, the first one in pitch order current, none set.
export function setTunerInstrument(next) {
  if (!inst) return;
  inst = next;
  const n = next.strings.length, tuned = buildInstrument(next);
  ref = defaultStrings(n, keyOf(next)).map((s) => s.pitch);
  order = [...tuned.strings].sort((a, b) => a.pitch - b.pitch).map((s) => s.index);
  done = new Set();
  complete = false;
  heard = new Map();
  beforeReset = null;
  const pills = $('tun-strings');
  pills.style.setProperty('--cols', n <= 12 ? n : Math.ceil(n / 2)); // Two rows at most.
  pills.innerHTML = order.map((i) => `<button type="button" class="tun-pill" data-act="pick" data-i="${i}"><span>${i + 1}</span></button>`).join('');
  setUndo(false);
  show(null);
  select(order[0], true);
}

// Opens the tuner panel on the valiha `instrument` and starts the microphone. Call it in a user gesture.
// startWay: 'follow' or 'tune'. sound: the app audio object.
// hooks: { change(instrument) new strings, way(w) new way, mark(i) current string on the ring (-1: none),
// light(i) string i plays, close(), micPlay() start "Jouer au micro" (in the click of "Essayer au micro") }.
export function openTuner(instrument, startWay, sound, hooks) {
  if (inst) return;
  if (!bound) bind();
  inst = instrument;
  audio = sound;
  ui = hooks;
  way = startWay === 'tune' ? 'tune' : 'follow';
  $('tuner').dataset.way = way;
  for (const r of document.querySelectorAll('#tuner input[name="way"]')) r.checked = r.value === way;
  setTunerInstrument(instrument);
  startMic();
}

// A string played on the ring, the computer keys or MIDI while the tuner is open: it becomes current and plays.
export function pickString(i) {
  if (!inst) return;
  select(i, true);
  sound(i);
}

// Stops the microphone and leaves the tuner screen.
export function closeTuner() {
  if (!inst) return;
  micRun++;
  cancelAnimationFrame(raf);
  clearTimeout(holdTimer);
  mic?.close();
  mic = null;
  rec = null;
  if (debug) setRecording(false);
  setUndo(false);
  inst = null;
  ui.mark(-1);
  ui.close();
}
