// Learner settings: defaults, load and save on the device, apply to the page, and the settings dialog.
import { startTour } from './tour.js';
import { runCalibration } from './calibrate.js';
import { createAudio } from './audio.js';
import { changedStrings } from './tuning.js';
import { FINGERINGS } from './fingers.js';

export const SETTINGS_KEY = 'valiha.settings.v1';
export const DEFAULTS = {
  theme: 'system', labels: 'solfege', hands: 'default', volume: 0.8,
  metronomeVolume: 0.6, metronome: false, countIn: 1, effects: true, handGuide: true,
  latencyMs: 0, midiOctave: 0, trainer: false, micGain: 1, micLatencyMs: 0, fingering: 'courante',
};

// One rule per key: returns the valid value, or undefined for a bad value.
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const num = (lo, hi, whole = false) => (v) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, whole ? Math.round(v) : v)) : undefined);
const RULES = {
  theme: oneOf('system', 'light', 'dark'),
  labels: oneOf('solfege', 'keys', 'hand', 'none'),
  hands: oneOf('default', 'bleu-orange'),
  volume: num(0, 1),
  metronomeVolume: num(0, 1),
  metronome: bool,
  countIn: num(0, 2, true),
  effects: bool,
  handGuide: bool,
  latencyMs: num(-200, 200, true),
  midiOctave: num(-2, 2, true),
  trainer: bool,
  micGain: num(0.5, 4),
  micLatencyMs: num(-200, 300, true),
  fingering: oneOf(...FINGERINGS),
};
const PERCENT = ['volume', 'metronomeVolume', 'micGain']; // Shown in % in the dialog.

// The localStorage getter throws when storage is blocked, so read it inside try.
export function loadSettings(storage) {
  const s = { ...DEFAULTS };
  try {
    const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(SETTINGS_KEY));
    if (!saved || typeof saved !== 'object') return s;
    for (const k in DEFAULTS) {
      const v = RULES[k](saved[k]);
      if (v !== undefined) s[k] = v;
    }
  } catch {
    // Bad JSON or no storage: defaults.
  }
  return s;
}

export function saveSettings(s, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // No storage: the settings last for this page only.
  }
}

export function applySettings(s, root = document.documentElement) {
  if (s.theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = s.theme;
  if (s.hands === 'default') root.removeAttribute('data-hands');
  else root.dataset.hands = s.hands;
}

/* ---------- Dialog ---------- */
const CLOSE_ICON = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const radios = (name, list) => list.map(([value, text, extra = '']) =>
  `<label><input type="radio" name="${name}" value="${value}">${extra}${text}</label>`).join('');
const dots = (pal) => `<span class="set-dots" data-pal="${pal}" aria-hidden="true"><i></i><i></i></span>`;

const HTML = `<header><h2 id="set-title">Réglages</h2>
  <button type="button" class="ibtn" data-act="close" aria-label="Fermer" title="Fermer">${CLOSE_ICON}</button></header>
<form class="set-body">
  <section class="set-group"><h3 class="label">Affichage</h3>
    <fieldset><legend>Thème</legend><div class="set-choices">${radios('theme', [['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']])}</div></fieldset>
    <fieldset><legend>Texte sur les notes</legend><div class="set-choices">${radios('labels', [['solfege', 'Nom de la note'], ['keys', 'Touche du clavier'], ['hand', 'Main (G ou D)'], ['none', 'Aucun']])}</div></fieldset>
    <fieldset><legend>Couleurs des mains</legend><div class="set-choices">${radios('hands', [['default', 'Vert et rouge', dots('default')], ['bleu-orange', 'Bleu et orange', dots('bleu-orange')]])}</div></fieldset>
    <fieldset aria-describedby="set-fingering-help"><legend>Doigté</legend><div class="set-choices">${radios('fingering', [['courante', 'Méthode courante'], ['trois', 'Trois doigts']])}</div>
      <p class="set-help" id="set-fingering-help">Courante : pouces en haut, un doigt par corde en bas. Trois doigts : pouce, index, majeur.</p></fieldset>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="handGuide">Position des mains sur le cercle</label></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="effects">Effets à l'impact</label>
      <p class="set-help" data-motion hidden>Inactifs si votre système réduit les animations.</p></div>
  </section>
  <section class="set-group"><h3 class="label">Son</h3>
    <div class="set-field"><label for="set-volume">Volume de la valiha</label>
      <div class="set-row"><input id="set-volume" type="range" name="volume" min="0" max="100" step="5"><output for="set-volume"></output></div></div>
    <div class="set-field"><label for="set-metro">Volume du métronome</label>
      <div class="set-row"><input id="set-metro" type="range" name="metronomeVolume" min="0" max="100" step="5"><output for="set-metro"></output></div></div>
  </section>
  <section class="set-group"><h3 class="label">Jeu</h3>
    <div class="set-field"><label for="set-countin">Décompte avant de jouer</label>
      <select id="set-countin" name="countIn"><option value="0">Aucun</option><option value="1">1 mesure</option><option value="2">2 mesures</option></select></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="trainer">Accélérer à chaque boucle réussie</label></div>
    <div class="set-field"><label for="set-latency">Décalage de latence</label>
      <div class="set-row"><input id="set-latency" type="number" name="latencyMs" min="-200" max="200" step="10"><span class="set-unit">ms</span>
      <button type="button" class="btn" data-act="calibrate">Calibrer</button></div></div>
  </section>
  <section class="set-group"><h3 class="label">Micro</h3>
    <div class="set-field"><label for="set-micgain">Sensibilité</label>
      <div class="set-row"><input id="set-micgain" type="range" name="micGain" min="50" max="400" step="10"><output for="set-micgain"></output></div></div>
    <div class="set-field"><label for="set-miclatency">Décalage du micro</label>
      <div class="set-row"><input id="set-miclatency" type="number" name="micLatencyMs" min="-200" max="300" step="10" aria-describedby="set-miclatency-help"><span class="set-unit">ms</span></div>
      <p class="set-help" id="set-miclatency-help">Avancez si vos notes au micro sont notées en retard.</p></div>
  </section>
  <section class="set-group"><h3 class="label">Clavier MIDI</h3>
    <div class="set-field"><label for="set-octave">Décaler les notes du clavier</label>
      <select id="set-octave" name="midiOctave"><option value="-2">-2 octaves</option><option value="-1">-1 octave</option><option value="0">0</option><option value="1">+1 octave</option><option value="2">+2 octaves</option></select></div>
  </section>
  <section class="set-group" data-tune hidden><h3 class="label">Accordage</h3>
    <div class="set-field"><p class="set-state"></p>
      <button type="button" class="btn" data-act="tune">Accorder</button></div>
  </section>
</form>
<footer>
  <button type="button" class="btn" data-act="tour">Revoir la visite guidée</button>
  <button type="button" class="btn" data-act="keys">Raccourcis clavier</button>
  <button type="button" class="btn" data-act="reset">Rétablir les réglages par défaut</button>
  <div class="set-undo" role="status"><span hidden>Réglages par défaut rétablis.</span><button type="button" class="btn" data-act="undo" hidden>Annuler</button></div>
</footer>`;

let dialog = null, current = { ...DEFAULTS }, onChangeFn = () => {}, audio = null, undoTimer = 0, beforeReset = null, tune = null;

function commit(next, keys) {
  current = next;
  saveSettings(current);
  applySettings(current);
  for (const k of keys) onChangeFn(current, k);
}

// Writes the settings into the controls.
function fill() {
  const f = dialog.querySelector('form').elements;
  for (const k in DEFAULTS) {
    const el = f[k];
    if (!el) continue; // metronome is a transport button, not a field here.
    if (typeof DEFAULTS[k] === 'boolean') el.checked = current[k];
    else el.value = PERCENT.includes(k) ? Math.round(current[k] * 100) : current[k];
  }
  for (const out of dialog.querySelectorAll('output')) out.textContent = `${out.previousElementSibling.value} %`;
}

// Reads one control and saves the value when it is valid and new.
function read(k) {
  const el = dialog.querySelector('form').elements[k];
  if (!el || !(k in DEFAULTS)) return;
  let v = el.value;
  if (typeof DEFAULTS[k] === 'boolean') v = el.checked;
  else if (typeof DEFAULTS[k] === 'number') v = v === '' ? NaN : Number(v) / (PERCENT.includes(k) ? 100 : 1);
  v = RULES[k](v);
  if (v !== undefined && v !== current[k]) commit({ ...current, [k]: v }, [k]);
}

function setUndo(on) {
  clearTimeout(undoTimer);
  for (const el of dialog.querySelector('.set-undo').children) el.hidden = !on;
  if (on) undoTimer = setTimeout(() => setUndo(false), 6000);
}

function changedKeys(a, b) {
  return Object.keys(DEFAULTS).filter((k) => a[k] !== b[k]);
}

async function act(name) {
  if (name === 'close') dialog.close();
  if (name === 'tour') {
    dialog.close();
    startTour({ phone: matchMedia('(max-width: 960px)').matches });
  }
  if (name === 'tune') {
    dialog.close();
    tune.open();
  }
  if (name === 'keys') {
    dialog.close();
    document.getElementById('keyhelp')?.showPopover();
  }
  if (name === 'reset' && confirm('Rétablir tous les réglages par défaut ?')) {
    beforeReset = current;
    commit({ ...DEFAULTS }, changedKeys(beforeReset, DEFAULTS));
    fill();
    setUndo(true);
  }
  if (name === 'undo' && beforeReset) {
    commit(beforeReset, changedKeys(beforeReset, current));
    fill();
    setUndo(false);
  }
  if (name === 'calibrate') {
    audio ??= createAudio(); // Own sound when the app gives none.
    const ms = await runCalibration(audio);
    if (ms !== null && RULES.latencyMs(ms) !== current.latencyMs) commit({ ...current, latencyMs: RULES.latencyMs(ms) }, ['latencyMs']);
    fill();
  }
}

function build() {
  dialog = document.createElement('dialog');
  dialog.id = 'settings';
  dialog.className = 'settings';
  dialog.setAttribute('aria-labelledby', 'set-title');
  dialog.innerHTML = HTML;
  const form = dialog.querySelector('form');
  form.addEventListener('input', (e) => {
    read(e.target.name);
    if (e.target.type === 'range') e.target.nextElementSibling.textContent = `${e.target.value} %`;
  });
  form.addEventListener('change', fill); // Shows the clamped value, for example 200 after 350 ms.
  form.addEventListener('submit', (e) => e.preventDefault());
  dialog.addEventListener('click', (e) => {
    const name = e.target.closest('[data-act]')?.dataset.act;
    if (name) act(name);
  });
  // Keys stay in the dialog: Space on a radio button must not start the lesson behind it.
  for (const type of ['keydown', 'keyup']) dialog.addEventListener(type, (e) => e.stopPropagation());
  document.body.append(dialog);
}

// Opens the settings dialog. Each change applies at once and is saved; then onChange(next, key) runs.
// sound: the app audio object (createAudio), for the latency calibration. Optional.
// tuneWith: { tuning, open() }, the valiha of the learner (buildInstrument) and the function that opens the tuner screen "Accorder".
// open() runs in the click, so that the microphone starts in the user gesture.
// Optional: with no value, the "Accordage" group is hidden. The valihas are not settings: the reset keeps them.
export function openSettings(s, onChange = () => {}, sound = null, tuneWith = null) {
  if (!dialog) build();
  if (dialog.open) return;
  current = { ...s };
  onChangeFn = onChange;
  audio = sound ?? audio;
  tune = tuneWith;
  dialog.querySelector('[data-tune]').hidden = !tune;
  if (tune) {
    const t = tune.tuning, n = changedStrings(t);
    dialog.querySelector('.set-state').textContent = `${t.name}, ${t.strings.length} cordes : ${n ? `${n} ${n > 1 ? 'cordes changées' : 'corde changée'}` : 'accordage standard'}`;
  }
  fill();
  setUndo(false);
  dialog.querySelector('[data-motion]').hidden = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  dialog.showModal();
}
