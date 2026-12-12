// Learner settings: defaults, load and save on the device, apply to the page, and the settings dialog.
import { startTour } from './tour.js';
import { runCalibration } from './calibrate.js';
import { createAudio, SOUNDS } from './audio.js';
import { changedStrings } from './tuning.js';
import { FINGERINGS } from './fingers.js';
import { TOLERANCES } from './score.js';
import { t, tn } from './i18n.js';

export const SETTINGS_KEY = 'valiha.settings.v1';
export const DEFAULTS = {
  theme: 'system', labels: 'solfege', hands: 'default', volume: 0.8,
  metronomeVolume: 0.6, metronome: false, countIn: 1, effects: true, handGuide: true, handPictures: true, lyrics: true,
  latencyMs: 0, midiOctave: 0, trainer: false, micGain: 1, micLatencyMs: 0, fingering: 'courante', keyboard: 'valiha',
  membraneGain: 1, arrival: 'in', focus: false, sound: 'standard', chordTolerance: 'mid', lang: 'auto', chromatic: false,
  recCount: false, video: {},
};

// One rule per key: returns the valid value, or undefined for a bad value.
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const num = (lo, hi, whole = false) => (v) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, whole ? Math.round(v) : v)) : undefined);
// The choices of the learner for the video of a take (tabs "Contenu" and "Textes", recvideo.js videoOptions): only
// the keys that the learner set, each one valid. An option with no choice follows the screen.
const VIDEO = {
  names: bool, centre: bool, membrane: bool, lights: bool, guide: bool, pics: bool, arrival: oneOf('out', 'in', 'none'),
  theme: oneOf('light', 'dark'), format: oneOf('square', 'vertical'), place: oneOf('under', 'top', 'bottom'), lang: oneOf('fr', 'en'),
  by: (v) => (typeof v === 'string' ? v.slice(0, 60) : undefined), duration: bool, lyrics: bool,
};
const video = (v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(VIDEO).map((k) => [k, VIDEO[k](v[k])]).filter(([, x]) => x !== undefined)) : undefined);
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
  handPictures: bool,
  lyrics: bool, // The band of the lyrics over the ring.
  latencyMs: num(-200, 200, true),
  midiOctave: num(-2, 2, true),
  trainer: bool,
  micGain: num(0.5, 4),
  micLatencyMs: num(-200, 300, true),
  fingering: oneOf(...FINGERINGS),
  keyboard: oneOf('valiha', 'strings'), // The computer keys: one per finger (input.js FINGER_KEYS), or one per string.
  membraneGain: num(0.5, 4),
  arrival: oneOf('fall', 'out', 'in'),
  focus: oneOf(false, true, 'full'), // true: the valiha alone; 'full': the valiha and the play controls only.
  sound: oneOf(...SOUNDS.map((x) => x.id)),
  chordTolerance: oneOf(...TOLERANCES),
  lang: oneOf('auto', 'fr', 'en'), // 'auto': the browser language (i18n.js).
  chromatic: bool, // Between two neighbour strings: the note that the valiha has not, not the two strings.
  recCount: bool, // "Enregistrer": 3, 2, 1 before the take starts.
  video,
};
const PERCENT = ['volume', 'metronomeVolume', 'micGain', 'membraneGain']; // Shown in % in the dialog.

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
  if (s.arrival === 'fall') root.removeAttribute('data-arrival');
  else root.dataset.arrival = s.arrival;
  if (s.focus) root.dataset.focus = s.focus === 'full' ? 'full' : '';
  else root.removeAttribute('data-focus');
  if (s.chromatic) root.dataset.chromatic = '';
  else root.removeAttribute('data-chromatic');
}

/* ---------- Dialog ---------- */
const CLOSE_ICON = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const radios = (name, list) => list.map(([value, text, extra = '']) =>
  `<label><input type="radio" name="${name}" value="${value}">${extra}${text}</label>`).join('');
const dots = (pal) => `<span class="set-dots" data-pal="${pal}" aria-hidden="true"><i></i><i></i></span>`;

// Tabs of the dialog: [id, label]. Each tab fits the dialog with no scroll, also on a phone of 360 x 740.
const TABS = [['display', t('Affichage')], ['valiha', t('Valiha')], ['sound', t('Son et jeu')], ['input', t('Micro et MIDI')]];
const TAB_KEY = 'valiha.settings.tab.v1'; // The last tab, on the device.
const PHRASE = [60, 64, 67, 72]; // "Écouter": do 4, mi 4, sol 4, do 5.
const PHRASE_STEP = 0.28; // s between two notes of the phrase.
const panel = (id, html) => `<div class="set-panel" role="tabpanel" id="set-panel-${id}" aria-labelledby="set-tab-${id}" hidden>${html}</div>`;

const HTML = `<header><h2 id="set-title">${t('Réglages')}</h2>
  <button type="button" class="ibtn" data-act="close" aria-label="${t('Fermer')}" title="${t('Fermer')}">${CLOSE_ICON}</button>
  <div class="set-tabs" role="tablist" aria-labelledby="set-title">${TABS.map(([id, text]) =>
    `<button type="button" role="tab" id="set-tab-${id}" aria-controls="set-panel-${id}" aria-selected="false" tabindex="-1" data-tab="${id}">${text}</button>`).join('')}</div></header>
<form class="set-body">
  ${panel('display', `<section class="set-group">
    <div class="set-head"><span id="set-lang-label">${t('Langue')}</span>
      <select id="set-lang" name="lang" aria-labelledby="set-lang-label"><option value="auto">${t('Langue du navigateur')}</option>
      <option value="fr" lang="fr">${t('Français')}</option><option value="en" lang="en">${t('English')}</option></select></div>
    <fieldset><legend>${t('Thème')}</legend><div class="set-choices">${radios('theme', [['system', t('Système')], ['light', t('Clair')], ['dark', t('Sombre')]])}</div></fieldset>
    <fieldset><legend>${t('Texte sur les notes')}</legend><div class="set-choices">${radios('labels', [['solfege', t('Nom de la note')], ['keys', t('Touche du clavier')], ['hand', t('Main (G ou D)')], ['none', t('Aucun')]])}</div></fieldset>
    <div class="set-pair set-checks"><div class="set-field"><label class="set-check"><input type="checkbox" name="handGuide">${t('Position des mains sur le cercle')}</label></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="lyrics">${t("Paroles au-dessus de l'anneau")}</label></div></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="handPictures">${t('Illustration des mains')}</label></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="effects">${t("Effets à l'impact")}</label>
      <p class="set-help" data-motion hidden>${t('Inactifs si votre système réduit les animations.')}</p></div>
    <div class="set-field"><label for="set-membrane">${t('Sensibilité de la membrane')}</label>
      <div class="set-row"><input id="set-membrane" type="range" name="membraneGain" min="50" max="400" step="10" aria-describedby="set-membrane-help"><output for="set-membrane"></output></div>
      <p class="set-help" id="set-membrane-help">${t('Plus haut : la membrane monte pour des cordes plus douces.')}</p></div>
  </section>`)}
  ${panel('valiha', `<section class="set-group"><h3 class="label">${t('Mains')}</h3>
    <fieldset><legend>${t('Couleurs des mains')}</legend><div class="set-choices">${radios('hands', [['default', t('Vert et rouge'), dots('default')], ['bleu-orange', t('Bleu et orange'), dots('bleu-orange')]])}</div></fieldset>
    <fieldset aria-describedby="set-fingering-help"><legend>${t('Doigté')}</legend><div class="set-choices">${radios('fingering', [['courante', t('Méthode courante')], ['trois', t('Trois doigts')]])}</div>
      <p class="set-help" id="set-fingering-help">${t('Courante : pouces en haut, un doigt par corde en bas. Trois doigts : pouce, index, majeur.')}</p></fieldset>
    <fieldset title="${t('Doigté valiha : une touche par doigt, comme sur le vrai valiha. Toutes les cordes : une touche par corde.')}"><legend>${t('Clavier')}</legend><div class="set-choices">${radios('keyboard', [['valiha', t('Doigté valiha')], ['strings', t('Toutes les cordes')]])}</div></fieldset>
    <div class="set-field"><label class="set-check" title="${t('Entre deux cordes voisines : la note qui manque, au lieu des deux cordes.')}"><input type="checkbox" name="chromatic">${t('Valiha chromatique')}</label></div>
  </section>
  <section class="set-group" data-tune hidden><h3 class="label">${t('Accordage')}</h3>
    <div class="set-field"><p class="set-state"></p>
      <button type="button" class="btn" data-act="tune">${t('Accorder')}</button></div>
  </section>`)}
  ${panel('sound', `<section class="set-group"><h3 class="label">${t('Son')}</h3>
    <div class="set-field"><div class="set-head"><span id="set-sound-label">${t('Son du valiha')}</span>
      <button type="button" class="btn" data-act="listen">${t('Écouter')}</button></div>
      <div class="set-choices" role="radiogroup" aria-labelledby="set-sound-label">${radios('sound', SOUNDS.map((x) => [x.id, x.name]))}</div></div>
    <div class="set-field"><label for="set-volume">${t('Volume de la valiha')}</label>
      <div class="set-row"><input id="set-volume" type="range" name="volume" min="0" max="100" step="5"><output for="set-volume"></output></div></div>
    <div class="set-field"><label for="set-metro">${t('Volume du métronome')}</label>
      <div class="set-row"><input id="set-metro" type="range" name="metronomeVolume" min="0" max="100" step="5"><output for="set-metro"></output></div></div>
  </section>
  <section class="set-group"><h3 class="label">${t('Jeu')}</h3>
    <div class="set-pair"><div class="set-field"><label for="set-countin">${t('Décompte avant de jouer')}</label>
      <select id="set-countin" name="countIn"><option value="0">${t('Aucun')}</option><option value="1">${tn(1, '{n} mesure', '{n} mesures')}</option><option value="2">${tn(2, '{n} mesure', '{n} mesures')}</option></select></div>
    <div class="set-field"><label for="set-tolerance">${t('Accords en mode attente')}</label>
      <select id="set-tolerance" name="chordTolerance"><option value="none">${t('Toutes les notes')}</option><option value="mid">${t('2 notes sur 3')}</option><option value="high">${t('Une note suffit')}</option></select></div></div>
    <div class="set-pair set-checks"><div class="set-field"><label class="set-check"><input type="checkbox" name="trainer">${t('Accélérer à chaque boucle réussie')}</label></div>
    <div class="set-field"><label class="set-check"><input type="checkbox" name="recCount">${t("Décompte avant l'enregistrement")}</label></div></div>
  </section>`)}
  ${panel('input', `<section class="set-group"><h3 class="label">${t('Toucher et clavier')}</h3>
    <div class="set-field"><label for="set-latency">${t('Décalage de latence')}</label>
      <div class="set-row"><input id="set-latency" type="number" name="latencyMs" min="-200" max="200" step="10"><span class="set-unit">ms</span>
      <button type="button" class="btn" data-act="calibrate">${t('Calibrer')}</button></div></div>
  </section>
  <section class="set-group"><h3 class="label">${t('Micro')}</h3>
    <div class="set-field"><label for="set-micgain">${t('Sensibilité')}</label>
      <div class="set-row"><input id="set-micgain" type="range" name="micGain" min="50" max="400" step="10"><output for="set-micgain"></output></div></div>
    <div class="set-field"><label for="set-miclatency">${t('Décalage du micro')}</label>
      <div class="set-row"><input id="set-miclatency" type="number" name="micLatencyMs" min="-200" max="300" step="10" aria-describedby="set-miclatency-help"><span class="set-unit">ms</span>
      <button type="button" class="btn" data-act="calibrate-mic">${t('Calibrer')}</button></div>
      <p class="set-help" id="set-miclatency-help">${t('Calibrez ou avancez si vos notes au micro sont notées en retard.')}</p></div>
  </section>
  <section class="set-group"><h3 class="label">${t('Clavier MIDI')}</h3>
    <div class="set-field"><label for="set-octave">${t('Décaler les notes du clavier')}</label>
      <select id="set-octave" name="midiOctave"><option value="-2">${t('-2 octaves')}</option><option value="-1">${t('-1 octave')}</option><option value="0">0</option><option value="1">${t('+1 octave')}</option><option value="2">${t('+2 octaves')}</option></select></div>
  </section>`)}
</form>
<footer>
  <button type="button" class="btn" data-act="tour" title="${t('Revoir la visite guidée')}">${t('Visite guidée')}</button>
  <button type="button" class="btn" data-act="keys" title="${t('Raccourcis clavier')}">${t('Raccourcis')}</button>
  <button type="button" class="btn" data-act="reset">${t('Rétablir les réglages par défaut')}</button>
  <div class="set-undo" role="status"><span hidden>${t('Réglages par défaut rétablis.')}</span><button type="button" class="btn" data-act="undo" hidden>${t('Annuler|défaire')}</button></div>
</footer>`;

let dialog = null, current = { ...DEFAULTS }, onChangeFn = () => {}, audio = null, undoTimer = 0, beforeReset = null, tune = null, listen = null;

function commit(next, keys) {
  current = next;
  saveSettings(current);
  applySettings(current);
  for (const k of keys) onChangeFn(current, k);
}

// Shows the tab id (the first tab for an unknown id) and saves it on the device. Roving tabindex.
function showTab(id) {
  if (!TABS.some(([t]) => t === id)) id = TABS[0][0];
  for (const tab of dialog.querySelectorAll('[role="tab"]')) {
    const on = tab.dataset.tab === id;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
  }
  try {
    localStorage.setItem(TAB_KEY, id);
  } catch {
    // No storage: the dialog opens on the first tab.
  }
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
  if (v === undefined || v === current[k]) return;
  commit({ ...current, [k]: v }, [k]);
  if (k === 'lang') location.reload(); // The text of the whole page is read at load.
}

// The undo bar lies over the buttons of the footer for 6 s: the footer keeps its size. The focus goes to "Annuler",
// then back to the reset button.
function setUndo(on) {
  clearTimeout(undoTimer);
  const bar = dialog.querySelector('.set-undo'), undo = bar.querySelector('button'), back = undo === document.activeElement;
  for (const el of bar.children) el.hidden = !on;
  bar.toggleAttribute('data-on', on);
  if (on) { undo.focus(); undoTimer = setTimeout(() => setUndo(false), 6000); }
  else if (back) dialog.querySelector('[data-act="reset"]').focus();
}

// "Écouter": a short phrase with the chosen sound, also when the valiha sound is off (the learner asked for it).
function playPhrase() {
  audio ??= createAudio();
  audio.unlock();
  audio.sound = current.sound;
  const on = audio.on, at = audio.now + 0.05;
  audio.on = true;
  PHRASE.forEach((p, i) => audio.pluck(p, 100, at + i * PHRASE_STEP));
  audio.on = on;
}

function changedKeys(a, b) {
  return Object.keys(DEFAULTS).filter((k) => a[k] !== b[k]);
}

async function act(name) {
  if (name === 'close') dialog.close();
  if (name === 'listen') playPhrase();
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
  // The reset and its undo keep the language: a new language reloads the page.
  if (name === 'reset' && confirm(t('Rétablir tous les réglages par défaut ?'))) {
    beforeReset = current;
    const next = { ...DEFAULTS, lang: current.lang };
    commit(next, changedKeys(beforeReset, next));
    fill();
    setUndo(true);
  }
  if (name === 'undo' && beforeReset) {
    const back = { ...beforeReset, lang: current.lang };
    commit(back, changedKeys(back, current));
    fill();
    setUndo(false);
  }
  if (name === 'calibrate' || (name === 'calibrate-mic' && listen)) {
    const k = name === 'calibrate' ? 'latencyMs' : 'micLatencyMs';
    audio ??= createAudio(); // Own sound when the app gives none.
    const ms = await runCalibration(audio, k === 'micLatencyMs' ? listen : null);
    if (ms !== null && RULES[k](ms) !== current[k]) commit({ ...current, [k]: RULES[k](ms) }, [k]);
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
    const tab = e.target.closest('[data-tab]')?.dataset.tab;
    if (tab) showTab(tab);
  });
  // Left and Right go to the previous and next tab (in a loop), Home and End to the first and last tab.
  const tablist = dialog.querySelector('[role="tablist"]');
  tablist.addEventListener('keydown', (e) => {
    const tabs = [...tablist.children], i = tabs.indexOf(document.activeElement);
    const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    const tab = tabs[(j + tabs.length) % tabs.length];
    showTab(tab.dataset.tab);
    tab.focus();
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
// listenMic: the listen function of runCalibration (calibrate.js), for the microphone calibration. It runs in the click,
// so that the microphone starts in the user gesture. Optional: with no value, its "Calibrer" button is hidden.
export function openSettings(s, onChange = () => {}, sound = null, tuneWith = null, listenMic = null) {
  if (!dialog) build();
  if (dialog.open) return;
  current = { ...s };
  onChangeFn = onChange;
  audio = sound ?? audio;
  tune = tuneWith;
  listen = listenMic;
  dialog.querySelector('[data-act="calibrate-mic"]').hidden = !listen;
  dialog.querySelector('[data-tune]').hidden = !tune;
  if (tune) {
    const tu = tune.tuning, n = changedStrings(tu);
    const state = dialog.querySelector('.set-state');
    state.textContent = tn(tu.strings.length, '{name}, {n} corde : {state}', '{name}, {n} cordes : {state}', {
      name: t(tu.name), state: n ? tn(n, '{n} corde changée', '{n} cordes changées') : t('accordage standard'),
    });
    state.title = state.textContent; // One line: a long name is cut.
  }
  let tab = null;
  try {
    tab = localStorage.getItem(TAB_KEY);
  } catch {
    // No storage: the first tab.
  }
  showTab(tab);
  fill();
  setUndo(false);
  dialog.querySelector('[data-motion]').hidden = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  dialog.showModal();
}
