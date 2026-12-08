// Tuning of the learner: the pitches saved on the device, and the "Accordage" dialog (by hand or with the microphone).
// A lesson is a list of strings, not of pitches: a new pitch changes only the sound and the name of a string.
import { noteName, retune, changedStrings } from './tuning.js';
import { detectPitch, freqToPitch, nearestOctave, createStable } from './pitch.js';

export const TUNING_KEY = 'valiha.tuning.v1';

// Returns the saved pitches of the tuning base (for example 'valiha-16'), or null. Never throws.
export function loadPitches(base, storage) {
  try {
    const v = JSON.parse((storage ?? globalThis.localStorage).getItem(TUNING_KEY));
    return v?.base === base && Array.isArray(v.pitches) ? v.pitches : null;
  } catch {
    return null; // Bad JSON or no storage: the reference tuning.
  }
}

export function savePitches(base, pitches, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(TUNING_KEY, JSON.stringify({ base, pitches }));
  } catch {
    // No storage: the tuning lasts for this page only.
  }
}

/* ---------- Dialog ---------- */
const CLOSE_ICON = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const NO_MIC = 'Le micro demande une page sécurisée (adresse en https).';
const MIC_ERRORS = {
  NotAllowedError: "Accès au micro refusé. Autorisez-le dans les réglages du site, puis réessayez. Le réglage à la main reste possible.",
  NotFoundError: 'Aucun micro détecté. Branchez un micro, puis réessayez. Le réglage à la main reste possible.',
  other: "Le micro n'a pas pu démarrer. Réessayez. Le réglage à la main reste possible.",
};
const LIMIT = "Limite atteinte : une octave d'écart avec la corde de référence";
const MIN_GAP = 0.5; // Semitones. A detection this near the string just recorded is that string, still ringing.

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const note = (m) => { const { name, octave } = noteName(m); return `${name} ${octave}`; };
const signed = (c) => (c > 0 ? `+${c}` : `${c}`);
const round2 = (p) => Math.round(p * 100) / 100; // Whole cents.

const HTML = `<header><h2 id="tun-title">Accordage</h2>
  <button type="button" class="ibtn" data-act="close" aria-label="Fermer" title="Fermer">${CLOSE_ICON}</button></header>
<div class="tun-top">
  <p class="set-help">Les leçons gardent les mêmes cordes. Seul le son change.</p>
  <div class="tun-tools">
    <span class="tun-label">Tout décaler</span>
    <button type="button" class="btn" data-act="all" data-d="-1" aria-label="Tout décaler de −1/2 ton" title="Baisser toutes les cordes d'un demi-ton">−1/2 ton</button>
    <button type="button" class="btn" data-act="all" data-d="1" aria-label="Tout décaler de +1/2 ton" title="Monter toutes les cordes d'un demi-ton">+1/2 ton</button>
    <button type="button" class="btn" data-act="mic">Écouter mon valiha au micro</button>
  </div>
  <div class="tun-mic" hidden>
    <div class="tun-meter"><span class="tun-heard"></span><div class="tun-gauge" aria-hidden="true"><i></i></div></div>
    <div class="tun-micbtns">
      <button type="button" class="btn" data-act="skip">Passer cette corde</button>
      <button type="button" class="btn" data-act="back">Reprendre la corde précédente</button>
      <button type="button" class="btn" data-act="stop">Arrêter</button>
    </div>
  </div>
  <p class="tun-status" role="status" hidden></p>
</div>
<ol class="tun-list" aria-label="Cordes"></ol>
<footer>
  <button type="button" class="btn" data-act="reset">Rétablir l'accordage standard</button>
  <div class="set-undo" role="status"><span hidden>Accordage standard rétabli.</span><button type="button" class="btn" data-act="undo" hidden>Annuler</button></div>
</footer>`;

function rowHtml(s) {
  const n = s.index + 1;
  return `<li class="tun-row" data-i="${s.index}">
  <span class="tun-num">${n}</span><i class="tun-dot ${s.hand === 'left' ? 'lh' : 'rh'}" aria-hidden="true"></i>
  <span class="tun-name"><b></b><small></small></span>
  <button type="button" class="ibtn" data-act="play" aria-label="Écouter la corde ${n}" title="Écouter la corde ${n}"><svg class="i"><use href="#i-vol"/></svg></button>
  <button type="button" class="btn" data-act="step" data-d="-1" aria-label="−1/2 ton, corde ${n}" title="Baisser la corde ${n} d'un demi-ton">−1/2 ton</button>
  <button type="button" class="btn" data-act="step" data-d="1" aria-label="+1/2 ton, corde ${n}" title="Monter la corde ${n} d'un demi-ton">+1/2 ton</button>
  <input type="range" min="-50" max="50" step="1" aria-label="Réglage fin de la corde ${n}, en cents" title="Réglage fin, en cents">
  <output></output>
</li>`;
}

let dialog = null, base = null, pitches = [], audio = null, onChangeFn = () => {};
let order = []; // String indices from low to high reference pitch.
let undoTimer = 0, beforeReset = null, mic = null;
const $ = (s) => dialog.querySelector(s);
const rowOf = (i) => dialog.querySelector(`.tun-row[data-i="${i}"]`);

function setDisabled(btn, off, why, label) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  btn.title = off ? why : label;
}

function status(text) {
  const p = $('.tun-status');
  if (p.textContent !== text) p.textContent = text; // The same text again is not read again.
  p.hidden = !text;
}

// Writes the tuning into the rows. keepRange: string index whose slider is in a drag.
function paint(keepRange = -1) {
  const tuned = retune(base, pitches);
  for (const s of tuned.strings) {
    const row = rowOf(s.index), changed = s.pitch !== s.midi;
    row.querySelector('b').textContent = `${s.name} ${s.octave}${s.cents ? ` ${signed(s.cents)}` : ''}`;
    row.querySelector('small').textContent = changed ? `réf. ${note(s.midi)}` : '';
    const range = row.querySelector('input');
    if (s.index !== keepRange) { range.value = s.cents; range.dataset.m = Math.round(s.pitch); }
    row.querySelector('output').textContent = `${signed(Number(range.value))} cents`;
    const [down, up] = row.querySelectorAll('[data-act="step"]');
    setDisabled(down, s.pitch - 1 < s.midi - 12, LIMIT, `Baisser la corde ${s.index + 1} d'un demi-ton`);
    setDisabled(up, s.pitch + 1 > s.midi + 12, LIMIT, `Monter la corde ${s.index + 1} d'un demi-ton`);
  }
  const [down, up] = dialog.querySelectorAll('[data-act="all"]');
  setDisabled(down, tuned.strings.some((s) => s.pitch - 1 < s.midi - 12), LIMIT, "Baisser toutes les cordes d'un demi-ton");
  setDisabled(up, tuned.strings.some((s) => s.pitch + 1 > s.midi + 12), LIMIT, "Monter toutes les cordes d'un demi-ton");
  setDisabled($('[data-act="reset"]'), !changedStrings(tuned), "L'accordage est déjà standard", '');
  return tuned;
}

// Saves the new pitches, tells the app, then paints. play: string index to pluck, or -1.
function commit(next, play = -1, keepRange = -1) {
  pitches = next.map(round2);
  savePitches(base.id, pitches);
  const tuned = paint(keepRange);
  onChangeFn(tuned);
  if (play >= 0) audio?.pluck(pitches[play]);
}

const inRange = (p, i) => Math.abs(p - base.strings[i].midi) <= 12;
function setPitch(i, p, play = true, keepRange = -1) {
  if (!inRange(p, i)) return;
  commit(pitches.map((q, k) => (k === i ? p : q)), play ? i : -1, keepRange);
}

function setUndo(on) {
  clearTimeout(undoTimer);
  for (const el of $('.set-undo').children) el.hidden = !on;
  if (on) undoTimer = setTimeout(() => setUndo(false), 6000);
}

/* ---------- Microphone: guided tuning, one string after the other, from low to high ---------- */
function target() {
  for (const r of dialog.querySelectorAll('.tun-row[aria-current]')) r.removeAttribute('aria-current');
  const s = base.strings[order[mic.k]], row = rowOf(s.index);
  row.setAttribute('aria-current', 'true');
  row.scrollIntoView({ block: 'nearest' });
  mic.ask = `Pincez la corde ${s.index + 1} (réf. ${note(s.midi)})`;
  status(mic.ask);
  setDisabled($('[data-act="back"]'), mic.k === 0, 'Aucune corde avant celle-ci', '');
}

function move(d) {
  mic.k = Math.max(0, mic.k + d);
  mic.stable.push(null);
  if (mic.k < order.length) { target(); return; }
  const n = mic.count;
  stopMic();
  status(`Accordage terminé : ${plural(n, 'corde')} ${n > 1 ? 'réglées' : 'réglée'}`);
}

function heard(p) {
  const meter = $('.tun-meter');
  if (p === null) { meter.removeAttribute('data-on'); $('.tun-heard').textContent = 'Aucune note'; return; }
  const m = Math.round(p), c = Math.round((p - m) * 100) || 0;
  meter.dataset.on = '';
  $('.tun-heard').textContent = `${note(m)} ${signed(c)}`;
  $('.tun-gauge i').style.left = `${50 + c}%`;
}

function listen() {
  mic.raf = requestAnimationFrame(listen);
  mic.an.getFloatTimeDomainData(mic.buf);
  const r = detectPitch(mic.buf, mic.ctx.sampleRate), s = base.strings[order[mic.k]];
  if (!r) { heard(null); mic.stable.push(null); return; }
  const p = nearestOctave(freqToPitch(r.freq), s.midi);
  heard(p);
  if (Math.abs(p - s.midi) > 6) { status(`Note trop loin de ${note(s.midi)} : vérifiez la corde`); mic.stable.push(null); return; }
  status(mic.ask);
  // ponytail: two strings tuned less than a half tone apart cannot be set with the microphone; set them by hand.
  if (mic.last !== null && Math.abs(p - mic.last) < MIN_GAP) { mic.stable.push(null); return; }
  const got = mic.stable.push(p, performance.now());
  if (got === null) return;
  mic.count++;
  mic.last = got;
  setPitch(s.index, got, false);
  move(1);
}

async function startMic() {
  // The audio context starts here, in the click: some browsers start it only on a user gesture.
  let ctx, stream;
  try { ctx = new AudioContext(); } catch { status(MIC_ERRORS.other); return; }
  status('Autorisez le micro dans le navigateur.');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (!dialog.open || mic) throw new Error('closed'); // Closed or started again during the request.
    const an = new AnalyserNode(ctx, { fftSize: 2048 });
    ctx.createMediaStreamSource(stream).connect(an);
    ctx.resume();
    mic = { stream, ctx, an, buf: new Float32Array(2048), k: 0, count: 0, last: null, stable: createStable(), ask: '', soundOn: audio?.on };
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    ctx.close();
    if (e.message !== 'closed') status(MIC_ERRORS[e.name] ?? MIC_ERRORS.other);
    return;
  }
  if (audio) audio.on = false; // The app is silent while the microphone listens.
  $('.tun-mic').hidden = false;
  $('[data-act="mic"]').hidden = true;
  heard(null);
  target();
  listen();
}

function stopMic() {
  if (!mic) return;
  cancelAnimationFrame(mic.raf);
  mic.stream.getTracks().forEach((t) => t.stop());
  mic.ctx.close();
  if (audio) audio.on = mic.soundOn;
  mic = null;
  for (const r of dialog.querySelectorAll('.tun-row[aria-current]')) r.removeAttribute('aria-current');
  $('.tun-mic').hidden = true;
  $('[data-act="mic"]').hidden = false;
  status('');
}

/* ---------- Actions ---------- */
function act(name, el) {
  if (el.getAttribute('aria-disabled') === 'true') return;
  const i = Number(el.closest('.tun-row')?.dataset.i), d = Number(el.dataset.d);
  if (name === 'close') dialog.close();
  if (name === 'play') audio?.pluck(pitches[i]);
  if (name === 'step') setPitch(i, pitches[i] + d);
  if (name === 'all') commit(pitches.map((p) => p + d), order[0]);
  if (name === 'reset' && confirm("Rétablir l'accordage standard ? Chaque corde reprend sa note de référence.")) {
    beforeReset = pitches;
    commit(base.strings.map((s) => s.midi));
    setUndo(true);
  }
  if (name === 'undo' && beforeReset) { commit(beforeReset); setUndo(false); }
  if (name === 'mic') startMic();
  if (name === 'skip') { mic.last = null; move(1); }
  if (name === 'back') { mic.last = null; move(-1); }
  if (name === 'stop') stopMic();
}

function build() {
  dialog = document.createElement('dialog');
  dialog.className = 'settings tun';
  dialog.setAttribute('aria-labelledby', 'tun-title');
  dialog.innerHTML = HTML;
  dialog.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el) act(el.dataset.act, el);
  });
  // Fine tuning: the sound follows the slider at once, the string plays when the slider stops.
  dialog.addEventListener('input', (e) => {
    const i = Number(e.target.closest('.tun-row').dataset.i);
    setPitch(i, Number(e.target.dataset.m) + Number(e.target.value) / 100, false, i);
  });
  dialog.addEventListener('change', (e) => {
    paint();
    audio?.pluck(pitches[Number(e.target.closest('.tun-row').dataset.i)]);
  });
  dialog.addEventListener('close', stopMic);
  // Keys stay in the dialog: Space on a button must not start the lesson behind it.
  for (const type of ['keydown', 'keyup']) dialog.addEventListener(type, (e) => e.stopPropagation());
  document.body.append(dialog);
}

// Opens the "Accordage" dialog. tuning: the tuning of the app (from retune). sound: the app audio object.
// Each change applies at once and is saved; then onChange(next) runs with the new tuning.
export function openRetune(tuning, sound, onChange = () => {}) {
  if (!dialog) build();
  if (dialog.open) return;
  base = tuning;
  audio = sound;
  onChangeFn = onChange;
  pitches = tuning.strings.map((s) => s.pitch ?? s.midi);
  order = [...tuning.strings].sort((a, b) => a.midi - b.midi).map((s) => s.index);
  $('.tun-list').innerHTML = order.map((i) => rowHtml(tuning.strings[i])).join('');
  paint();
  setUndo(false);
  status('');
  setDisabled($('[data-act="mic"]'), !navigator.mediaDevices?.getUserMedia, NO_MIC, '');
  dialog.showModal();
}
