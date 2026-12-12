// Learner app: state, clock, wait mode, loop, listen mode, metronome, count-in, tempo, scoring, header, session of
// today, repertoire, "Mes disques", sheet, summary, progress, settings, shortcuts, the microphone play and the studio
// preview.
import {
  parseLesson, fitNotes, loadPath, loadTuning, loadLesson, roman, commentAt, loadComments, saveComments, COMMENT_MAX,
  layersOf, versionNames, splitVersion, loadVersions, saveVersions, versionFor, leadIn as leadOf,
} from './lesson.js';
import { createScorer, firstGroup, WINDOWS, CHORD, STRUM_GAP, timing, threadX } from './score.js';
import {
  loadProgress, saveProgress, recordRun, recordOf, versionBest, practiceDay, addPracticeTime, storageOK, streak, week, firstToPlay,
  toReplay,
} from './progress.js';
import {
  DISKS_KEY, TUNINGS, BAD_LINK, BAD_FILE, decodeDisk, encodeDisk, shareUrl, diskId, metaProblem, readZip, loadDisks, saveDisks, fromBase64,
} from './disks.js';
import { STORE_KEY, loadStore, saveStore, draftToLesson } from './studio-model.js';
import { draftToMidi, lessonMeta, toBase64 } from './studio-midi.js';
import { loadSettings, saveSettings, applySettings, openSettings } from './settings.js';
import { tourSeen, startTour, setTourDemo } from './tour.js';
import { norm, matches, session, keyName, daysSince } from './repertoire.js';
import { createRing } from './ring.js';
import { createMembrane, lift, noteColor, noteToken } from './membrane.js';
import { createLanes, createOverview, FALL } from './lanes.js';
import { createRadial, zapAt, sparks, rgb, ZAP, isMilestone } from './radial.js';
import { createAudio } from './audio.js';
import { buildInstrument, KEYS, keyOf as tuningKey, transposeOf, semitoneBetween } from './tuning.js';
import { openTuner, closeTuner, pickString, setTunerInstrument, shiftWhy } from './retune.js';
import { loadInstruments, saveInstruments, makeInstrument, copyName, isPreset } from './instruments.js';
import { keyMap, printedKeys, bindPointer, bindKeys, createMidi, isTextField, FINGER_KEYS, fingerKeys, stringsForFinger } from './input.js';
import { ownFingers, FINGER_NAMES } from './fingers.js';
import { guideFingers } from './hands.js';
import { openMic, micProblem, micPerf, attackSongTime, encodeWav } from './mic.js';
import { createHearing, WEAK } from './hear.js';
import { tapBpm, createTapDetector } from './tap.js';
import { createKeep, keepNotes, freeDraft, refString, keepTitle, RATE, MIN_NOTES } from './keep.js';
import { MAX_S, clockText, takeTitle, fileName, trimBounds, takeNotes, cleanSound } from './record.js';
import { videoFormat, videoOptions, videoWords, sliceJournal, drawPoster, makePoster, makeVideo } from './recvideo.js';
import { getTake, putTake } from './takes.js';
import { t, tn, lang, translatePage } from './i18n.js';
import { lyricAt, syllableNotes, syllableGrade } from './lyrics.js';
import { fingersFor, FINGER_LETTERS } from './fingers.js';
import { mountFeedback } from './feedback.js';

// The static text of the page in the interface language, before any code reads it.
translatePage();

const BASE = '.';
const TUNING = 'valiha-16'; // The reference tuning of a lesson with an unknown tuning.
const PREVIEW_KEY = 'valiha.preview.v1'; // Written by the studio: { meta, midi: base64 of song.mid }.
const NO_LESSON = t('Choisissez une leçon dans le répertoire.');
const TUNING_ON = t("Inactif pendant l'accordage");
const WAIT_LABEL = t('Mode attente : le morceau attend la bonne corde');
const TRANSPORT = ['restart', 'play', 'loop', 'wait', 'listen', 'metro', 'slower', 'faster', 'bpm', 'tap'];
const APP_SOUND = 500; // ms. The microphone ignores a string that starts this long after the start of an app sound.
const EXPECT_AHEAD = 0.4; // s. Without wait mode, the microphone waits for the strings of the open notes this far ahead.
const HEAR_DELAY = 0.25; // s. A string heard on the microphone comes about this late (hear.js, blocks): misses wait for it.
const CLICK_HZ = [1000, 1400]; // Frequencies of the metronome clicks (audio.js).
const $ = (id) => document.getElementById(id);
const app = document.querySelector('.app');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 960px)');
const coarse = matchMedia('(pointer: coarse)'); // A touch screen: the pair zones of the ring play (zoneAt in input.js).
const fine = matchMedia('(pointer: fine)'); // A mouse or a touchpad: the hand pictures show the finger keys.
const preview = new URLSearchParams(location.search).has('preview');
// The localStorage getter throws when the browser blocks storage. Lot B functions get null then.
const store = (() => { try { return localStorage; } catch { return null; } })();
const pct = (x) => t('{n} %', { n: Math.round(100 * x) });
const mins = (s = 0) => (s > 0 && s < 60 ? t("moins d'1 min") : t('{n} min', { n: Math.round(s / 60) }));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const today = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const dayLabel = (date) => {
  const s = new Date(`${date}T12:00:00`).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'short' });
  return s[0].toUpperCase() + s.slice(1);
};

/* ---------- State ---------- */
// refs: the reference tunings of the lessons (TUNINGS of disks.js), tuning id -> tuning. A lesson is read with the
// tuning of its field `tuning`. tuning: the valiha of the learner (buildInstrument), one object for the whole page,
// so that the MIDI input keeps it. codes: computer key -> string index, filled by setKeys.
const refs = new Map();
const refOf = (id) => refs.get(id) ?? refs.get(TUNING);
// The reference tuning in the key of the valiha of the learner: the strings of free play ("Garder ce que je viens de
// jouer") go on it.
const keyRef = () => KEYS.find((k) => k.id === tuningKey(tuning)).tuning;
let tuning = null, ring, lanes, radial, overview, keys;
// membrane: the layer around the ring that a sounding string pushes out (membrane.js). None with reduced motion.
// bump: string i sounds, strength 0 to 1, follow for a string heard on the microphone. Nothing with effects off.
// The setting membraneGain multiplies the strength. The note name inside the ring pulses with the same height.
// A take journals each bump, also with effects off or reduced motion: the video can show the membrane.
let membrane = null;
const bump = (i, strength, follow = false) => {
  const s = Math.min(1, strength * settings.membraneGain);
  recView('bump', [i, s, follow]);
  if (!settings.effects) return;
  membrane?.pluck(i, s, follow);
  if (!reduce) ring.pulse(i, lift(s));
};
const TAP = 100 / 127; // Strength of an app note with the default velocity (listen mode, step).
const codes = new Map(), keyLabel = new Map(); // keyLabel: string index -> printed computer key
let instruments = loadInstruments(store); // { current, list, way }: the valihas of the learner.
// raw: the lesson read with the reference tuning. lesson: the same lesson with its notes on the valiha of the learner.
// meta: lesson id -> its lesson.json object (title, instruction, source, tuning, bpm, group), for the cabinet and the
// repertoire.
let path = [], meta = {}, raw = null, lesson = null, progress = loadProgress();
let range = { start: 0, end: 0 }, sel = -1; // sel: -1 for the whole lesson, a section index, or 'custom'.
let shown = []; // Notes of the range that the learner plays (the version).
// Versions (lesson.js): count, the number of layers of the lesson; version, the version of the range (1 to count);
// versions, the versions of the learner (valiha.versions.v1). ghosts: the other notes of the range, as copies with
// ghost: true. drawn: shown and ghosts, sorted by time. map: the lesson for the overview, with the ghosts of the range.
let count = 1, version = 1, versions = loadVersions(store), ghosts = [], drawn = [], map = null;
let ghostNext = 0; // Next ghost note to pluck.
let loopWins = 0; // Good loops in a row that can go to the next version.
const offered = new Set(); // Range and version keys that already got the loop offer, for the life of the page.
let scorer = createScorer([]), runFrom = 0, runClosed = true;
let songAt = 0, playing = false, wait = true, loop = false, listen = false, bpm = 60;
let listenNext = 0, listenLit = 0; // Listen mode: next note to pluck, next note to light.
const heardIds = new Set(); // Listen mode: the notes that the app played, shown as hit on time (an example).
let lastBeat = -1, leadBeat = null, practiced = 0, drag = null, midiPrev = 'idle', outsideShown = false;
const audio = createAudio();
let settings = loadSettings(store);

/* ---------- Theme, settings and canvas colours ---------- */
// The lanes and the overview are on paper: their colours are the tokens of the sheet (style.css, .sheet), the same in
// both themes. The lamp button names the theme that it gives.
const C = {};
const TOKENS = ['surface', 'surface-2', 'line', 'fg', 'muted', 'bamboo', 'left', 'right', 'tube', 'glow', 'blade',
  ...['do', 'sol', 're', 'la', 'mi', 'si', 'fa'].map((n) => `note-${n}`)];
// The radial lanes are on the ring: their colours are the tokens of the room, light or dark.
const R = {};
const RING_TOKENS = ['lane', 'fg', 'glow', 'muted', ...TOKENS.filter((k) => k.startsWith('note-'))];
const dark = matchMedia('(prefers-color-scheme: dark)');
function readTokens() {
  const cs = getComputedStyle(document.querySelector('.sheet')), rs = getComputedStyle(document.querySelector('.tube'));
  for (const k of TOKENS) C[k] = cs.getPropertyValue('--' + k).trim();
  for (const k of RING_TOKENS) R[k] = rs.getPropertyValue('--' + k).trim();
  const d = document.documentElement.dataset.theme, label = (d ? d === 'dark' : dark.matches)
    ? t('Éteindre la lampe (mode clair)') : t('Allumer la lampe (mode sombre)');
  $('theme').setAttribute('aria-label', label);
  $('theme').title = label;
}
dark.addEventListener('change', readTokens);

function useSettings() {
  applySettings(settings);
  readTokens();
  audio.volume = settings.volume;
  audio.metronomeVolume = settings.metronomeVolume;
  audio.sound = settings.sound;
  $('metro').setAttribute('aria-pressed', settings.metronome);
  app.classList.toggle('no-fx', !settings.effects);
  app.classList.toggle('no-hands', !settings.handGuide);
  app.classList.toggle('no-handpics', !settings.handPictures);
  $('lyrbandon').checked = settings.lyrics;
  showBand();
  // The lanes box holds the columns only in the mode "Tombent"; else only the judgement and the toast.
  document.querySelector('.lanes').setAttribute('aria-label', settings.arrival === 'fall'
    ? t('Cordes déroulées, les notes tombent vers les chevalets') : t('Jugement de la dernière note'));
  // The label is the action of the next click.
  setIcon($('focus'), 'focus', settings.focus === 'full' ? t('Quitter le mode focus')
    : settings.focus ? t('Focus total : le valiha et les commandes seuls') : t('Mode focus : le valiha seul'));
  $('focus').setAttribute('aria-pressed', settings.focus !== false);
  placeLamp(); // Focus mode hides the cabinet with the lamp.
}
function setSetting(key, value) {
  settings = { ...settings, [key]: value };
  saveSettings(settings, store);
  useSettings();
}
useSettings();
// At night the light of the room centres on the flame of the lamp, while the cabinet is in the room (not in the
// phone drawer). style.css reads --lx and --ly.
function placeLamp() {
  const r = document.querySelector('.flame').getBoundingClientRect(), root = document.documentElement.style;
  if (r.width && !phone.matches) {
    root.setProperty('--lx', `${(((r.left + r.width / 2) / innerWidth) * 100).toFixed(1)}%`);
    root.setProperty('--ly', `${(((r.top + r.height * 0.6) / innerHeight) * 100).toFixed(1)}%`);
  } else {
    root.removeProperty('--lx');
    root.removeProperty('--ly');
  }
}
new ResizeObserver(placeLamp).observe(document.documentElement);
// Focus mode (style.css, root data-focus): the valiha alone, with no cabinet. A second click: "focus total", only the
// valiha and the play controls. A third click: off. false -> true -> 'full' -> false.
$('focus').onclick = () => setSetting('focus', settings.focus === true ? 'full' : !settings.focus);
$('theme').onclick = () => {
  const d = document.documentElement.dataset.theme;
  setSetting('theme', (d ? d === 'dark' : dark.matches) ? 'light' : 'dark');
};
// The settings module saves each change itself. Third argument: the audio object, for runCalibration(audio).
// Fourth: the tuning of the learner, for the "Accordage" group: its button opens the tuner screen.
// Fifth: listenMic, for the microphone calibration.
$('settingsbtn').onclick = () => openSettings(settings, (next, k) => {
  settings = next;
  useSettings();
  if (tuning && (k === 'keyboard' || k === 'fingering')) setKeys(); // The finger keys and the help follow the fingering.
}, audio,
  tuning && { tuning, open: openTuning }, listenMic);

/* ---------- The valihas of the learner and the tuner screen ---------- */
// The tuner screen replaces the lanes. The lesson pauses and its play controls are inactive.
// The click that opens it is the user gesture that starts the microphone.
const tuneOn = () => app.dataset.mode === 'tune';
const currentInst = () => instruments.list.find((i) => i.id === instruments.current);
function saveState(patch) {
  instruments = { ...instruments, ...patch };
  saveInstruments(instruments, store);
}
function openTuning() {
  if (!tuning || tuneOn()) return;
  stopRec();
  endTap(true);
  setPlaying(false);
  setDrawer(false);
  micResume = micState !== 'off'; // The tuner opens its own microphone. Play on the microphone comes back after it.
  stopMicPlay();
  app.dataset.mode = 'tune';
  $('tunebtn').setAttribute('aria-pressed', 'true');
  document.querySelector('.track').inert = true;
  setReady(ready);
  ring.guide([], { left: [], right: [] });
  openTuner(currentInst(), instruments.way, audio, {
    change: tunerChange, way: (way) => saveState({ way }), mark: (i) => ring.mark(i), light: (i) => ring.light(i), close: endTuning,
    micPlay: startMicPlay,
  });
}
function endTuning() {
  const focus = $('tuner').contains(document.activeElement); // The panel hides: its focus goes to the header button.
  delete app.dataset.mode;
  $('tunebtn').setAttribute('aria-pressed', 'false');
  document.querySelector('.track').inert = false;
  setReady(ready);
  if (focus) $('tunebtn').focus();
  if (laterToast) { toast(laterToast, 5000); laterToast = ''; }
  if (micResume) startMicPlay(); // Escape, "Terminer" and the header button are user gestures.
  micResume = false;
}
$('tunebtn').onclick = () => (tuneOn() ? closeTuner() : openTuning());

// Builds the tuning of the current valiha, then the ring, the lanes, the overview, the keys, the names of the
// valiha, and places the notes of the lesson again. announce: tell the notes that move or go.
function applyInstrument(announce) {
  tuning = Object.assign(tuning ?? {}, buildInstrument(currentInst()));
  hearing = null; // The microphone hears the new strings from the next block.
  ring = journaled(createRing($('ring'), tuning, { name: [$('nextname'), $('hudname')], hand: [$('nexthand'), $('hudhand')] }));
  membrane = reduce ? null : createMembrane($('ring'), tuning);
  lanes = createLanes($('lanes'), tuning, C, reduce);
  radial = createRadial($('radial'), $('ring'), tuning, R, reduce);
  overview = createOverview($('map'), tuning, C);
  setKeys();
  showInstrument();
  if (!raw) return;
  fitLesson(announce);
  if (ready) selectRange(sel, sel === 'custom' ? range : null, songAt);
}
function showInstrument() {
  const b = $('instbtn'), n = tuning.strings.length;
  // A predefined valiha has a French name ('Valiha en Do'): t() gives it in the interface language.
  const d = transposeOf(currentInst());
  $('instname').textContent = t(tuning.name);
  $('insttr').hidden = !d;
  $('insttr').textContent = shortTransposition(d);
  b.setAttribute('aria-label', [tn(n, 'Valiha : {name}, {n} corde. Changer de valiha ou accorder',
    'Valiha : {name}, {n} cordes. Changer de valiha ou accorder', { name: t(tuning.name) }), d && transposed(d)].filter(Boolean).join('. '));
  $('tun-inst').replaceChildren(...instruments.list.map((i) => new Option(t(i.name), i.id, false, i.id === instruments.current)));
}
// New strings from the tuner. A change of cents keeps the string objects (lanes, overview and input keep them).
// A new note or hand builds all again.
const shape = (strings) => strings.map((s) => `${s.midi}${s.hand}`).join();
function tunerChange(next) {
  saveState({ list: instruments.list.map((i) => (i.id === next.id ? { ...i, strings: next.strings } : i)) }); // The name can be new.
  const built = buildInstrument(currentInst());
  if (shape(built.strings) !== shape(tuning.strings)) { applyInstrument(false); return; }
  built.strings.forEach((s, i) => Object.assign(tuning.strings[i], s));
  hearing = null;
}
// Transposition: all the strings of the current valiha move by d semitones, as "Tout décaler" of the tuner. The lessons
// keep their strings: only the sound and the names of the notes change.
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0');
// A transposition in octaves and semitones: +14 is +1 octave and +2 semitones. octaveOf: the octave part that the
// learner chose last for each valiha, so that +2 semitones then −1 octave shows −1 octave and +2, not −10. Else (or
// when the semitones would pass 11) the parts have the same sign.
// ponytail: octaveOf is not saved; after a reload, −1 octave and +2 shows as −10. Save it with the valiha if it matters.
const octaveOf = new Map();
function parts(d) {
  const h = octaveOf.get(instruments.current);
  const o = h !== undefined && Math.abs(d - 12 * h) <= 11 ? h : Math.trunc(d / 12);
  return [o, d - 12 * o];
}
const octaves = (o) => tn(Math.abs(o), '{d} octave', '{d} octaves', { d: signed(o) });
const semitones = (s) => tn(Math.abs(s), '{d} demi-ton', '{d} demi-tons', { d: signed(s) });
function transposed(d) {
  const [o, s] = parts(d);
  return o && s ? t('Transposé de {o} et {s}', { o: octaves(o), s: semitones(s) }) : t('Transposé de {o}', { o: o ? octaves(o) : semitones(s) });
}
// The header: "+2", "+1 oct", "+1 oct +2".
const shortTransposition = (d) => { const [o, s] = parts(d); return [o && t('{d} oct', { d: signed(o) }), s && signed(s)].filter(Boolean).join(' '); };
function transpose(d) {
  const inst = currentInst();
  if (!d || shiftWhy(inst, d)) return;
  setPlaying(false);
  tunerChange({ ...inst, strings: inst.strings.map((s) => ({ ...s, pitch: s.pitch + d })) });
  setTunerInstrument(currentInst());
}
// The rows "Transposer" (semitones) and "Octave" of the menu of the valihas: −, the value, +. A click on the value sets
// it back to 0. The menu stays open for the next steps.
function transposeRows() {
  const rows = [
    { label: t('Transposer'), step: 1, part: 1, down: t("Baisser toutes les cordes d'un demi-ton"), up: t("Monter toutes les cordes d'un demi-ton"),
      zero: t('Hauteur standard'), back: t('Revenir à la hauteur standard') },
    { label: t('Octave'), step: 12, part: 0, down: t("Baisser toutes les cordes d'une octave"), up: t("Monter toutes les cordes d'une octave"),
      zero: t('Octave standard'), back: t("Revenir à l'octave standard") },
  ].map((r) => {
    const row = document.createElement('div');
    row.className = 'menurow';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', r.label);
    row.innerHTML = `<span></span><button type="button" role="menuitem" data-d="${-r.step}">${icon('minus')}</button>`
      + '<button type="button" role="menuitem" class="trval"></button>'
      + `<button type="button" role="menuitem" data-d="${r.step}">${icon('plus')}</button>`;
    row.querySelector('span').textContent = r.label;
    return { ...r, row, buttons: row.querySelectorAll('button') };
  });
  const paint = () => {
    const inst = currentInst(), d = transposeOf(inst);
    for (const r of rows) {
      const [down, value, up] = r.buttons, v = parts(d)[r.part];
      for (const [b, step, label] of [[down, -r.step, r.down], [up, r.step, r.up]]) {
        setDisabled(b, Boolean(shiftWhy(inst, step)), shiftWhy(inst, step), label);
        b.setAttribute('aria-label', b.title);
      }
      value.textContent = signed(v);
      value.dataset.d = -v * r.step;
      setDisabled(value, !v, r.zero, `${transposed(d)}. ${r.back}`);
      value.setAttribute('aria-label', value.title);
    }
  };
  for (const r of rows) {
    r.row.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || disabled(b)) return;
      const d = Number(b.dataset.d), o = parts(transposeOf(currentInst()))[0];
      transpose(d);
      octaveOf.set(instruments.current, r.step === 1 ? o : b.classList.contains('trval') ? 0 : o + Math.sign(d));
      paint();
      showInstrument();
    };
  }
  paint();
  return rows.map((r) => r.row);
}
// Makes the valiha `id` current: the lesson pauses and its notes go on the new strings.
function useInstrument(id) {
  setPlaying(false);
  saveState({ current: id });
  applyInstrument(true);
  setTunerInstrument(currentInst());
}
// A new valiha becomes current, and the tuner screen opens on it to tune it at once.
function addInstrument(inst) {
  saveState({ list: [...instruments.list, inst] });
  useInstrument(inst.id);
  openTuning();
}

// The notes of the lesson on the strings of the valiha. The learner hears once per load which notes move or go.
let laterToast = ''; // A toast for the end of the tuner screen, where the toast does not show.
function fitLesson(announce) {
  const { notes, moved, removed } = fitNotes(raw.notes, tuning), n = tuning.strings.length;
  lesson = { ...raw, notes };
  count = layersOf(notes).length;
  showKeyHint();
  if (!announce || !(moved || removed)) return;
  const text = [
    moved && tn(moved, "{n} note changée d'octave pour votre valiha de {strings} cordes",
      "{n} notes changées d'octave pour votre valiha de {strings} cordes", { strings: n }),
    removed && tn(removed, "{n} note retirée : votre valiha n'a pas cette corde", "{n} notes retirées : votre valiha n'a pas ces cordes"),
  ].filter(Boolean).join('. ');
  if (tuneOn()) laterToast = text;
  else toast(text, 5000);
}

/* ---------- Menus of the valihas and the dialog "Nouveau valiha" ---------- */
// A menu is a popover opened by its button (popovertarget). It is filled before it opens and placed next to its button,
// above it when the button is in the lower half of the window.
function menuItem(menu, label, fn, { why = '', checked = null, note = '' } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', checked === null ? 'menuitem' : 'menuitemradio');
  if (checked !== null) b.setAttribute('aria-checked', checked);
  b.innerHTML = `${checked === null ? '' : icon('check', checked ? '' : 'off')}<span></span>${note ? '<small></small>' : ''}`;
  b.querySelector('span').textContent = label;
  if (note) b.querySelector('small').textContent = note;
  if (why) { b.setAttribute('aria-disabled', 'true'); b.title = why; }
  b.onclick = () => { if (why) return; menu.hidePopover(); fn(); };
  return b;
}
// The menu stays invisible (no data-placed) until it has its place, so that it does not show at a wrong place first.
// button: the button, or a function that gives the button that shows (the version: two buttons, one for the computer
// and one for the phone).
function bindMenu(menu, button, fill) {
  const btn = typeof button === 'function' ? { get el() { return button(); } } : { el: button };
  menu.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    delete menu.dataset.placed;
    fill();
  });
  menu.addEventListener('toggle', (e) => {
    btn.el?.setAttribute('aria-expanded', e.newState === 'open');
    if (e.newState !== 'open' || !btn.el) return;
    place(menu, btn.el);
    (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector('button:not([aria-disabled="true"])'))?.focus();
  });
  // The keys stay in the menu: arrows move the focus, and no key reaches the shortcuts of the lesson or the tuner.
  for (const type of ['keydown', 'keyup']) {
    menu.addEventListener(type, (e) => {
      e.stopPropagation();
      if (type === 'keyup' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    });
  }
}
// Places an open popover next to `el`: above it when `el` is in the lower half of the window, inside the window.
function place(menu, el) {
  const r = el.getBoundingClientRect(), m = menu.getBoundingClientRect();
  const top = r.top > innerHeight / 2 ? r.top - m.height - 4 : r.bottom + 4;
  menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(top, innerHeight - m.height - 8))}px`;
  menu.dataset.placed = '';
}
// The key of the open lesson (its reference tuning) is not the key of the valiha of the learner: one sentence and a
// button to the predefined valiha in the key of the lesson. It stays until the lesson or the valiha changes. The notes
// still go on the strings of the valiha (fitNotes).
function showKeyHint() {
  const k = raw && KEYS.find((x) => x.tuning === raw.tuning), off = !k || k.id === tuningKey(tuning);
  $('keyhint').hidden = off;
  if (off) return;
  const text = k.id === 'sol' ? t("Leçon en Sol : montez les cordes fa d'un demi-ton.") : t("Leçon en Do : baissez les cordes fa♯ d'un demi-ton.");
  $('keyhinttxt').textContent = text;
  $('keyhintbtn').textContent = t('Passer au valiha en {key}', { key: t(k.name) });
  $('keyhintbtn').onclick = () => useInstrument(k.tuning);
}

const separator = () => document.createElement('hr');
const PRESET = t('Valiha prédéfini : impossible de le supprimer. Dupliquez-le pour en faire un autre.');
// Header: the valihas, "Transposer" and "Octave", then "Accorder…", "Nouveau valiha…" and "Supprimer…" (the current valiha).
bindMenu($('instmenu'), $('instbtn'), () => {
  const m = $('instmenu');
  m.replaceChildren(
    ...instruments.list.map((i) => menuItem(m, t(i.name), () => { if (i.id !== instruments.current) useInstrument(i.id); },
      { checked: i.id === instruments.current, note: tn(i.strings.length, '{n} corde', '{n} cordes') })),
    separator(),
    ...transposeRows(),
    separator(),
    menuItem(m, t('Accorder…'), openTuning, { why: tuneOn() ? t("L'écran Accorder est déjà ouvert") : '' }),
    menuItem(m, t('Nouveau valiha…'), () => openInstDialog(false)),
    menuItem(m, t('Supprimer « {name} »…', { name: t(currentInst().name) }), () => deleteInstrument(currentInst()),
      { why: isPreset(instruments.current) ? PRESET : '' }),
  );
});
// Tuner screen: "Gérer" acts on the current valiha.
bindMenu($('managemenu'), $('tun-manage'), () => {
  const m = $('managemenu'), inst = currentInst();
  m.replaceChildren(
    menuItem(m, t('Nouveau valiha…'), () => openInstDialog(false)),
    menuItem(m, t('Renommer…'), () => openInstDialog(true)),
    menuItem(m, t('Dupliquer'), () => addInstrument(makeInstrument(copyName(t(inst.name)), inst.strings.length, inst))),
    menuItem(m, t('Supprimer…'), () => deleteInstrument(inst), { why: isPreset(inst.id) ? PRESET : '' }),
  );
});
$('tun-inst').onchange = (e) => useInstrument(e.target.value);

// "Supprimer…" (header menu and "Gérer" of the tuner): the dialog of the app asks to confirm.
async function deleteInstrument(inst) {
  if (!(await ask({ title: t('Supprimer le valiha « {name} » ?', { name: t(inst.name) }),
    text: t('Son accordage est perdu. Les leçons et la progression restent.'), ok: t('Supprimer') }))) return;
  const list = instruments.list.filter((i) => i.id !== inst.id);
  saveState({ list });
  useInstrument(list[0].id);
}

// Dialog "Nouveau valiha" (name, number of strings, start) or "Renommer le valiha" (name only).
let renaming = false;
function openInstDialog(rename) {
  const d = $('instdlg'), f = $('instform').elements;
  renaming = rename;
  $('instdlgtitle').textContent = rename ? t('Renommer le valiha') : t('Nouveau valiha');
  $('instok').textContent = rename ? t('Renommer') : t('Créer');
  for (const el of d.querySelectorAll('[data-new]')) { el.hidden = rename; el.disabled = rename; }
  f.name.value = rename ? t(currentInst().name) : '';
  f.name.setCustomValidity('');
  f.count.value = 16;
  f.from.value = 'standard';
  d.showModal();
  f.name.focus();
}
$('instcancel').onclick = () => $('instdlg').close();
$('instform').elements.name.addEventListener('input', (e) => e.target.setCustomValidity(e.target.value.trim() ? '' : t('Saisissez un nom.')));
// The submit runs in the click, so that the tuner screen can start the microphone.
$('instform').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.elements, name = f.name.value.trim();
  $('instdlg').close();
  if (renaming) {
    saveState({ list: instruments.list.map((i) => (i.id === instruments.current ? { ...i, name } : i)) });
    tuning.name = name;
    showInstrument();
    return;
  }
  addInstrument(makeInstrument(name, Number(f.count.value), f.from.value === 'copy' ? currentInst() : null));
});

/* ---------- Small view helpers ---------- */
const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#i-${id}"/></svg>`;
function setIcon(btn, id, label) {
  btn.querySelector('use').setAttribute('href', `#i-${id}`);
  if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
}
function setDisabled(btn, off, why, label) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  const text = off ? why : label;
  btn.title = text;
  if (btn.classList.contains('ibtn')) btn.setAttribute('aria-label', text);
}
const disabled = (btn) => btn.getAttribute('aria-disabled') === 'true';
const on = (id, fn) => $(id).addEventListener('click', (e) => { if (!disabled(e.currentTarget)) fn(e); });
function restartAnim(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
const modalOpen = () => document.querySelector('dialog[open]') !== null;
const helpOpen = () => { try { return $('keyhelp').matches(':popover-open'); } catch { return false; } };
// Tabs of the help popover, the repertoire and the sheet (as in the settings dialog): a click, or Left, Right, Home and
// End on a tab (a hidden tab is skipped). select(tab) shows the tab; the roving tabindex is set here.
function bindTabs(list, select) {
  const pick = (tab) => {
    for (const x of list.children) { x.setAttribute('aria-selected', x === tab); x.tabIndex = x === tab ? 0 : -1; }
    select(tab);
  };
  list.addEventListener('click', (e) => { const x = e.target.closest('[role="tab"]'); if (x) pick(x); });
  list.addEventListener('keydown', (e) => {
    const tabs = [...list.children].filter((x) => !x.hidden), i = tabs.indexOf(document.activeElement);
    const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    e.stopPropagation(); // The arrows must not move the lesson behind.
    const tab = tabs[(j + tabs.length) % tabs.length];
    pick(tab);
    tab.focus();
  });
  return pick;
}
bindTabs($('keyhelp').querySelector('[role="tablist"]'), (tab) => {
  for (const x of tab.parentElement.children) $(x.getAttribute('aria-controls')).hidden = x !== tab;
});
mountFeedback($('help-panel-report'), 'app', () => lesson?.id ?? null); // Tab "Signaler": the current lesson or disc.

// One toast at a time. Problems stay 5 s. action: the function of the button, or null. label: the text of the button.
// The toast goes into the open modal dialog, else it stays under its backdrop (the top layer); it comes back to its
// place on the sheet after. In the dialog, .toast is at the top right of the dialog.
const toastHome = $('toast').parentElement;
function toast(text, ms = 2800, action = null, label = t('Annuler|défaire')) {
  const T = $('toast'), host = document.querySelector('dialog:modal') ?? toastHome;
  if (T.parentElement !== host) host.append(T);
  $('toasttxt').textContent = text;
  $('toastbtn').textContent = label;
  $('toastbtn').hidden = !action;
  $('toastbtn').onclick = () => { T.hidden = true; action(); };
  T.hidden = true; void T.offsetWidth; T.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { T.hidden = true; }, ms);
}

// Transport buttons are inactive with no lesson and on the tuner screen (their tooltip says why).
for (const id of TRANSPORT) $(id).dataset.label = $(id).getAttribute('aria-label') ?? '';
const refreshWait = () => setDisabled($('wait'), listen, t("Mode attente : inactif pendant l'écoute"), WAIT_LABEL);
let ready = false; // A lesson is loaded.
function setReady(value) {
  ready = value;
  if (!value) showRemark(null);
  showVersion();
  renderCommentBtn();
  for (const id of TRANSPORT) setDisabled($(id), !ready || tuneOn(), ready ? TUNING_ON : NO_LESSON, $(id).dataset.label);
  if (ready && !tuneOn()) { setBpm(bpm); refreshWait(); }
  showRec();
}

/* ---------- States on the sheet: loading, errors ---------- */
const STATES = {
  load: { text: t('Chargement de la leçon') },
  lesson: { title: t('Leçon indisponible'), text: t("La leçon n'a pas pu être chargée. Vérifiez la connexion, puis réessayez.") },
  start: { title: t("Valiha n'a pas pu démarrer"), text: t("Les fichiers de l'application n'ont pas pu être chargés. Vérifiez la connexion, puis réessayez.") },
  preview: { text: t("Aucun aperçu à afficher. Ouvrez l'aperçu depuis le studio.") },
};
function showState(kind, retry = null) {
  const s = STATES[kind];
  $('statetitle').textContent = s.title ?? '';
  $('statetext').textContent = s.text;
  $('retry').hidden = !retry;
  $('retry').onclick = retry;
  $('statelink').hidden = kind !== 'preview';
  $('state').hidden = false;
  if (kind !== 'load') showHead('', s.title ?? t('Aperçu indisponible'), '');
}
const hideState = () => { $('state').hidden = true; };
// The loading text shows only when the load is slow, so that a fast load does not flash.
const slowLoad = () => setTimeout(() => showState('load'), 200);

/* ---------- Versions and ghost notes ---------- */
const rangeNotes = () => lesson.notes.filter((n) => n.time >= range.start && n.time < range.end);
const versionKey = () => (typeof sel === 'number' && sel >= 0 ? String(sel) : 'all');
const plural = (n) => tn(n, '{n} note', '{n} notes');
const GHOST_VELOCITY = 70; // A ghost note sounds softer than a note of the learner (100).
// The version buttons: one in the bottom bar (computer), one next to "Tout" (phone). With one layer, or no lesson, they
// keep their place but do not show. The version names of lesson.js are French keys: vname gives them in the interface
// language.
const vname = (k) => t(versionNames(count)[k] ?? '');
function showVersion() {
  const name = vname(version - 1), off = !ready || count < 2, label = t('Version : {name}', { name });
  for (const b of document.querySelectorAll('.verbtn')) {
    b.toggleAttribute('data-off', off);
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  $('vername').textContent = name;
}
// The learner chooses version v for the range: saved (not in the preview), then the run starts again at the playhead.
function setVersion(v) {
  if (!lesson || v === version || v < 1 || v > count) return;
  const was = shown.length, up = v > version;
  versions = { ...versions, [lesson.id]: { ...versions[lesson.id], [versionKey()]: v } };
  if (!preview) saveVersions(versions, store);
  selectRange(sel, range, songAt);
  const d = Math.abs(shown.length - was), name = vname(version - 1);
  if (!d) toast(t('Version {name} : le même nombre de notes.', { name }));
  else if (up) toast(tn(d, 'Version {name} : {n} note de plus.', 'Version {name} : {n} notes de plus.', { name }));
  else toast(tn(d, 'Version {name} : {n} note de moins.', 'Version {name} : {n} notes de moins.', { name }));
}
const rangeKey = () => `${lesson.id}|${sel === 'custom' ? `${range.start}-${range.end}` : sel}|${version}`;
const mastered = () => (sel === -1 ? t('Leçon maîtrisée') : sel === 'custom' ? t('Sélection maîtrisée') : t('Passage maîtrisé'));
// A run that can lead to the next version: base tempo first, then the notes.
const canRise = (s) => version < count && bpm >= Math.round(lesson.bpm) && s.judged > 0 && s.accuracy >= 0.9;
// Loop: after 2 good loops in a row, one offer of the next version per range and version.
function offerRise(s) {
  loopWins = canRise(s) ? loopWins + 1 : 0;
  const key = rangeKey();
  if (loopWins < 2 || offered.has(key)) return;
  offered.add(key);
  const next = version + 1; // The button acts only while the range and the version stay the same.
  toast(t('{what} : 2 boucles réussies.', { what: mastered() }), 6000, () => { if (rangeKey() === key) setVersion(next); },
    t('Version {name}', { name: vname(next - 1) }));
}
bindMenu($('vermenu'), () => [...document.querySelectorAll('.verbtn')].find((b) => b.offsetWidth), () => {
  const m = $('vermenu'), notes = lesson ? rangeNotes() : [];
  m.replaceChildren(...versionNames(count).map((name, k) => menuItem(m, t(name), () => setVersion(k + 1),
    { checked: k + 1 === version, note: plural(splitVersion(notes, k + 1).played.length) })));
});

/* ---------- Runs and scoring ---------- */
const lessonIndex = () => path.indexOf(lesson.id);
const fullRun = () => sel === -1 && runFrom <= (lesson.notes[0]?.time ?? 0);
const firstAt = (time) => { const k = lesson.notes.findIndex((n) => n.time >= time); return k < 0 ? lesson.notes.length : k; };

// A run is the part of the range from `from` to the range end. Each run has its own scorer.
function newRun(from) {
  scorer = createScorer(shown.filter((n) => n.time >= from));
  runFrom = from;
  runClosed = false;
}

// The series: the notes hit one after the other in the current run. A miss sets it to 0, a wrong string does not.
// Each seek starts a new run at 0. No points, no multiplier. The centre of the ring shows it from 3, with a pulse
// every 10.
let series = 0;
function showSeries(pulse = false) {
  const S = $('hudseries');
  S.textContent = series >= 3 ? t("{n} d'affilée", { n: series }) : '';
  if (pulse) restartAnim(S, 'beat');
}

// Practice time goes to the progress in whole seconds. The preview saves nothing.
function flushTime() {
  const s = Math.floor(practiced);
  if (preview || s < 1) return;
  practiced -= s;
  progress = addPracticeTime(progress, today(), s);
  saveProgress(progress);
  renderStreak();
}

// Ends the run. A complete run of the whole lesson goes to the record of the lesson.
function closeRun(complete) {
  if (runClosed) return null;
  runClosed = true;
  flushTime();
  const s = scorer.stats();
  if (s.judged && !preview && complete && fullRun()) {
    progress = recordRun(progress, lesson.id, s, today(), version, count);
    saveProgress(progress);
    renderPath();
  }
  renderHud();
  return s;
}

function seek(time) {
  closeRun(false);
  songAt = time;
  listenNext = listenLit = firstAt(songAt);
  ghostNext = ghosts.findIndex((n) => n.time >= songAt);
  if (ghostNext < 0) ghostNext = ghosts.length;
  heardIds.clear();
  lastBeat = Math.ceil(songAt / lesson.beat - 1e-9) - 1; // A beat exactly at songAt clicks when play starts.
  leadBeat = null;
  if (!listen) newRun(songAt);
  series = 0;
  showSeries();
  $('summary').hidden = true;
  renderHud();
}

// k: -1 for the whole lesson, a section index, or 'custom' with its range r. at: the new playhead.
function selectRange(k, r = null, at = null) {
  sel = k;
  range = r ?? (k === -1 ? { start: 0, end: lesson.duration } : lesson.sections[k]);
  version = Math.min(count, versionFor(versions, lesson.id, sel));
  const split = splitVersion(rangeNotes(), version);
  shown = split.played;
  ghosts = split.ghosts.map((n) => ({ ...n, ghost: true }));
  drawn = ghosts.length ? [...shown, ...ghosts].sort((a, b) => a.time - b.time || a.string - b.string) : shown;
  const ghostOf = new Map(ghosts.map((n) => [n.id, n]));
  map = ghosts.length ? { ...lesson, notes: lesson.notes.map((n) => ghostOf.get(n.id) ?? n) } : lesson;
  loopWins = 0;
  showVersion();
  for (const b of document.querySelectorAll('.track [data-k]')) b.setAttribute('aria-pressed', b.dataset.k === String(sel));
  $('custom').hidden = sel !== 'custom';
  renderCommentBtn();
  if (at === null) rewind(); else seek(at);
}

// The judgement of a note, on the sheet and at the centre of the ring. offset: the press time minus the note time
// (negative: early), for "Bien".
const JUDGES = [$('judge'), $('hudjudge')];
// count: the notes of this judgement (a chord of wait mode counts all its notes in the series).
function judge(grade, offset = null, count = 1) {
  const word = { perfect: t('Parfait'), good: t('Bien'), miss: t('Raté') }[grade];
  $('judge').textContent = word;
  const side = document.createElement('small');
  side.textContent = grade === 'good' && offset !== null ? (offset < 0 ? t('en avance') : t('en retard')) : '';
  $('hudjudge').replaceChildren(word, side);
  for (const J of JUDGES) {
    J.classList.remove('perfect', 'good', 'miss');
    J.classList.add(grade);
    restartAnim(J, 'show');
  }
  clearTimeout(judge.timer);
  judge.timer = setTimeout(() => JUDGES.forEach((J) => J.classList.remove('show')), 700);
  const was = series;
  series = grade === 'miss' ? 0 : series + count;
  showSeries(series > 0 && Math.floor(series / 10) > Math.floor(was / 10));
  const m = isMilestone(was, series); // 10, 25, 50, 100, then each 100: a storm on the ring (radial lanes).
  if (m && settings.arrival !== 'fall') radial.milestone(m, performance.now() / 1000);
}

function onHit({ grade, offset, chord }) {
  if (!preview && !progress.days.includes(today())) {
    progress = practiceDay(progress, today());
    saveProgress(progress);
    renderStreak();
  }
  judge(grade, offset, chord.length);
  if (offset !== null) addTick(offset, grade);
  if (settings.arrival === 'fall') for (const n of chord) lanes.spark(n.string, grade, n.id);
  renderHud();
}

// A string is played: by touch, by the computer keyboard, by MIDI, or heard on the microphone.
// at: the song time of a string heard on the microphone, else null. The real valiha sounds already, so no app
// sound, and at has its own latency (micLatencyMs) out already. real: the performance.now() time of the press (ms),
// for the chords of wait mode.
function press(i, velocity = 100, at = null, real = performance.now()) {
  if (tuneOn()) { pickString(i); return; } // The tuner: the string becomes current and plays, no scoring.
  if (rec?.state === 'on') recNote(i, velocity, real);
  if (at === null) { audio.pluck(tuning.strings[i].pitch, velocity); bump(i, velocity / 127); }
  const scoring = lesson && playing && !listen && !runClosed;
  // Latency offset in song seconds. Wait mode holds the clock on the note, so no offset there.
  const lag = scoring && !wait && at === null ? ((settings.latencyMs / 1000) * bpm) / lesson.bpm : 0;
  const r = scoring ? scorer.hit(i, (at ?? songAt) - lag, heldGroup(), settings.chordTolerance, real / 1000) : null;
  if (scoring && !r) {
    scorer.wrong(songAt);
    ring.wrong(i);
    lanes.light(i, true);
    renderHud();
    return;
  }
  ring.light(i, r?.grade);
  lanes.light(i);
  if (r?.grade) onHit(r); // grade null: a note of a chord that waits for its other notes.
}

// A pair zone of the ring: its two strings. With "Valiha chromatique": the note between them that the valiha has not
// (semitoneBetween), or nothing. That note is no string: it sounds, with no light and no score.
function pressPair(i, j) {
  if (!settings.chromatic) { press(i); press(j); return; }
  const p = semitoneBetween(tuning, tuning.strings[i], tuning.strings[j]);
  if (p !== null && !tuneOn()) audio.pluck(p);
}

// Setting keyboard 'valiha': the key of a finger plays the next strings of this finger in the guide, else one string of
// this finger (stringsForFinger). Each string goes through press: a wrong finger plays a wrong string.
// guideTargets: the last targets of updateGuide. lastOfKey: hand and finger -> the last string of this key.
let guideTargets = { left: [], right: [] };
const lastOfKey = new Map();
function pressFinger({ hand, finger }) {
  const targets = lesson && !tuneOn() ? guideTargets : { left: [], right: [] };
  const key = hand + finger, method = settings.fingering;
  const list = stringsForFinger(hand, finger, targets, guideFingers(targets, tuning, method).map, tuning, method, lastOfKey.get(key));
  if (list.length) lastOfKey.set(key, list.at(-1));
  for (const i of list) press(i);
}

/* ---------- Transport ---------- */
function setPlaying(value) {
  if (!value) { flushTime(); showCount(0); leadBeat = null; }
  playing = value;
  setIcon($('play'), value ? 'pause' : 'play', value ? t('Pause') : t('Jouer'));
  spin();
}
// The platter of the record player turns while the lesson plays, listens or counts in (style.css, .spinning).
function spin() { app.classList.toggle('spinning', playing); }
// Start from pause. At the start of the range (or in its lead-in), the play starts again at the start of the lead-in.
function play() {
  if (songAt <= range.start + 1e-6) rewind();
  setPlaying(true);
}
// Back to the start of the lead-in of the range: the first notes wait up in the lanes, never on their strings.
function rewind() {
  seek(range.start - leadIn());
}
function togglePlay() {
  if (!lesson || modalOpen() || tuneOn()) return;
  if (playing) { setPlaying(false); return; }
  if (!$('summary').hidden || songAt >= range.end) rewind();
  play();
}
function setLoop(value) {
  loop = value;
  $('loop').setAttribute('aria-pressed', loop);
}

/* ---------- Lead-in and count-in ---------- */
// The lead-in: the song clock starts whole bars before the range, so that the notes come from the far end of the
// lanes or of the ring and never start on their strings. The count-in (setting countIn, not while listening) gives
// it at least countIn bars, a click on each beat (accent on 1) and the beat numbers over the lanes, or at the centre
// of the ring for the radial lanes (style.css shows one).
const counts = document.querySelectorAll('.countin');
const countOn = () => settings.countIn > 0 && !listen;
// Song seconds of the lead-in of the range (lesson.js).
const leadIn = () => leadOf(lesson, range.start, drawn.find((n) => n.time >= range.start - 1e-9)?.time ?? null, FALL, countOn() ? settings.countIn : 0);
// n: the beat number in the bar, 0 for none.
function showCount(n) {
  for (const el of counts) {
    if (el.textContent === String(n || '')) continue;
    el.textContent = n || '';
    el.classList.toggle('one', n === 1);
    if (n) restartAnim(el, 'tick');
  }
}
// Each frame of play: the beats of the lead-in, numbered from the start of the lead-in (1 on its bar lines).
function tickLead() {
  if (songAt >= range.start - 1e-9) { if (leadBeat !== null) { leadBeat = null; showCount(0); } return; }
  const k = Math.floor((songAt - range.start) / lesson.beat + 1e-9); // Negative: beats before the range.
  if (k === leadBeat) return;
  leadBeat = k;
  const n = (((k % lesson.beatsPerBar) + lesson.beatsPerBar) % lesson.beatsPerBar) + 1;
  // ponytail: clicks follow the frame clock (up to 16 ms jitter), like the metronome.
  if (countOn() || settings.metronome) audio.click(n === 1);
  showCount(countOn() ? n : 0);
}

/* ---------- End of a run and summary ---------- */
function endRange() {
  if (listen) {
    if (!loop) setPlaying(false);
    rewind();
    return;
  }
  const full = fullRun(), before = versionBest(progress.lessons[lesson.id], version, count);
  const s = closeRun(true) ?? scorer.stats();
  if (loop) {
    // Tempo trainer: a good loop below the base tempo speeds up by 4 bpm.
    if (settings.trainer && s.judged && s.accuracy >= 0.9 && bpm < lesson.bpm) {
      setBpm(Math.min(lesson.bpm, bpm + 4));
      toast(t('Tempo : {bpm} bpm', { bpm }));
    }
    offerRise(s);
    rewind();
    return;
  }
  setPlaying(false);
  songAt = range.end;
  showSummary(s, full, before);
}

// One advice line: the first rule that applies. Returns [text, button label, action] or null.
function advice(s) {
  if (sel === -1) {
    const weak = lesson.sections.map((sec, k) => ({ k, acc: scorer.accuracyIn(sec.start, sec.end) }))
      .filter((x) => x.acc !== null && x.acc < 0.85).sort((a, b) => a.acc - b.acc)[0];
    if (weak) {
      return [t('À revoir : {name}', { name: lesson.sections[weak.k].name }), t('Travailler ce passage'), () => {
        selectRange(weak.k);
        setLoop(true);
        setBpm(bpm - 8);
        play();
      }];
    }
  }
  const off = s.meanOffset == null ? 0 : (s.meanOffset * lesson.bpm) / bpm; // Real seconds.
  if (!wait && Math.abs(off) > 0.04) {
    const ms = Math.round(Math.abs(off) * 100) * 10;
    return [off < 0 ? t('Vous jouez en avance de {ms} ms en moyenne.', { ms }) : t('Vous jouez en retard de {ms} ms en moyenne.', { ms })];
  }
  if (canRise(s)) {
    const name = vname(version);
    return [t('{what}. Ajoutez les notes de la version {name}.', { what: mastered(), name }), t('Version {name}', { name }), () => {
      setVersion(version + 1);
      rewind();
      play();
    }];
  }
  if (sel === -1 && s.accuracy >= 0.95 && bpm < lesson.bpm) {
    return [t('Essayez au tempo de base ({bpm} bpm).', { bpm: Math.round(lesson.bpm) }), t('Tempo de base'), () => {
      setBpm(lesson.bpm);
      rewind();
      play();
    }];
  }
  return null;
}

function showSummary(s, full, before) {
  const whole = sel === -1;
  $('sumtitle').textContent = whole ? t('Leçon terminée') : sel === 'custom' ? t('Sélection terminée')
    : t('Passage terminé : {name}', { name: lesson.sections[sel].name });
  const record = !preview && full && before != null && s.accuracy > before;
  $('sumrecord').hidden = !record;
  const figs = [[t('Précision'), pct(s.accuracy)], [t('Parfait'), s.perfect], [t('Bien'), s.good], [t('Raté'), s.miss]];
  if (s.wrong > 0) figs.push([t('Fausses notes'), s.wrong]);
  if (s.passed > 0) figs.push([t('Notes tolérées'), s.passed]);
  $('sumfigs').replaceChildren(...figs.map(([dt, dd]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: dt }), Object.assign(document.createElement('dd'), { textContent: dd }));
    return d;
  }));
  $('sumbest').hidden = preview || !whole || before == null;
  const v = { acc: pct(before ?? 0), version: vname(version - 1) }, versioned = count >= 2;
  $('sumbest').textContent = record
    ? (versioned ? t('Ancien record ({version}) : {acc}', v) : t('Ancien record : {acc}', v))
    : (versioned ? t('Record ({version}) : {acc}', v) : t('Record : {acc}', v));
  const a = advice(s);
  $('advice').hidden = !a;
  if (a) {
    $('advicetxt').textContent = a[0];
    $('advicebtn').hidden = !a[1];
    $('advicebtn').textContent = a[1] ?? '';
    $('advicebtn').onclick = a[2] ?? null;
  }
  const nextId = preview || mineOf(lesson.id) ? null : path[lessonIndex() + 1]; // Mes disques: no next lesson.
  $('next').hidden = !nextId;
  $('summary').hidden = false;
  $(nextId ? 'next' : 'again').focus();
}

/* ---------- Tempo ---------- */
function setBpm(v) {
  const lo = Math.round(lesson.bpm * 0.5), hi = Math.round(lesson.bpm * 1.5), was = bpm;
  bpm = Math.min(hi, Math.max(lo, Math.round(v)));
  if (bpm !== was) loopWins = 0;
  $('bpmn').textContent = bpm;
  if (!disabled($('bpm'))) $('bpm').title = t('{bpm} bpm, {p} % du tempo de base. Cliquez pour saisir.', { bpm, p: Math.round((100 * bpm) / lesson.bpm) });
  setDisabled($('slower'), bpm <= lo, t('Tempo minimum atteint (moitié du tempo de base)'), t('Ralentir'));
  setDisabled($('faster'), bpm >= hi, t('Tempo maximum atteint (une fois et demie le tempo de base)'), t('Accélérer'));
}

// Hold minus or plus: one step at once, then one step every 120 ms after 400 ms.
function holdStep(id, d) {
  const b = $(id);
  let timer = 0;
  const stop = () => { clearTimeout(timer); clearInterval(timer); };
  b.addEventListener('pointerdown', (e) => {
    if (!lesson || disabled(b) || e.button !== 0) return;
    setBpm(bpm + d);
    timer = setTimeout(() => {
      timer = setInterval(() => { if (disabled(b)) stop(); else setBpm(bpm + d); }, 120);
    }, 400);
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(type, stop);
  b.addEventListener('contextmenu', (e) => e.preventDefault()); // Long press on a touch screen.
  // Keyboard activation (Enter or Space on the focused button) has no pointer event.
  b.addEventListener('click', (e) => { if (e.detail === 0 && lesson && !disabled(b)) setBpm(bpm + d); });
}

// A click on the tempo turns it into a number field. Enter sets, Escape or blur cancels.
on('bpm', () => {
  const b = $('bpm'), input = document.createElement('input');
  Object.assign(input, {
    type: 'number', className: 'bpmin', min: Math.round(lesson.bpm * 0.5), max: Math.round(lesson.bpm * 1.5), step: 1, value: bpm,
  });
  input.setAttribute('aria-label', t('Tempo en bpm'));
  input.style.width = `${Math.max(64, b.offsetWidth)}px`;
  let done = false;
  const close = (set) => {
    if (done) return;
    done = true;
    if (set && input.value !== '') setBpm(Number(input.value));
    input.remove();
    b.hidden = false;
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') { close(true); b.focus(); } else if (e.key === 'Escape') { close(false); b.focus(); }
  };
  input.onblur = () => close(false);
  b.hidden = true;
  b.after(input);
  input.focus();
  input.select();
});

/* ---------- Taper le tempo ---------- */
// The learner taps or claps the beat: key T, Space, the button #tap, or any short sound on the microphone (tap.js).
// The first tap starts the session. It ends 2 s after the last tap, 16 s after the start, or on Escape (cancel).
// With 4 taps or more, the tempo becomes the measure.
let tapping = null; // The session: { times (performance.now(), ms), detector, mic (a microphone of the session), idle, limit }.
function tap() {
  if (tapping) { addTap(performance.now()); return; }
  if (!lesson || tuneOn()) return;
  setPlaying(false);
  if (listen) setListen(false);
  const s = tapping = { times: [], detector: null, mic: null, idle: 0, limit: setTimeout(() => endTap(), 16000) };
  $('tap').setAttribute('aria-pressed', 'true');
  addTap(performance.now());
  // Play on the microphone gives its samples (onSamples). Else a microphone for the session, opened in this gesture.
  if (micState === 'off') openTapMic(s);
}
async function openTapMic(s) {
  try {
    const m = await openMic({ onSamples: (block, first) => {
      if (tapping !== s || !s.mic) return;
      // ponytail: the clock comes from this block alone, so the delay of the message moves a tap by a few ms. The
      // median of the intervals hides it. Use the clock of onSamples (minimum over the blocks) if it shows.
      const sr = s.mic.sampleRate;
      tapSamples(block, first, sr, { audio: 0, perf: performance.now() - ((first + block.length) / sr) * 1000 });
    } });
    if (tapping === s) s.mic = m; else m.close();
  } catch {
    if (tapping === s && !openTapMic.told) toast(t('Micro indisponible : tapez T, espace ou le bouton.'));
    openTapMic.told = true; // Once per page: a computer with no microphone would show it at each session.
  }
}
// The attacks heard in one microphone block become taps. clk: see micPerf. The input latency of the microphone is out.
function tapSamples(block, first, sr, clk) {
  tapping.detector ??= createTapDetector({ sampleRate: sr });
  for (const i of tapping.detector.push(block, first)) addTap(micPerf(i, sr, clk) - settings.micLatencyMs);
}
function addTap(at) {
  const s = tapping;
  // The key or the click and its sound on the microphone are one tap.
  if (s.times.some((x) => Math.abs(x - at) < 250)) return;
  s.times = [...s.times, at].sort((a, b) => a - b);
  clearTimeout(s.idle);
  s.idle = setTimeout(() => endTap(), 2000);
  const v = tapBpm(s.times);
  $('bpmn').textContent = v ? Math.round(v) : t('Tapez');
  $('bpm').querySelector('.unit').hidden = !v;
}
// cancel: Escape, the lesson or the tuner screen opens. The tempo stays.
function endTap(cancel = false) {
  const s = tapping;
  if (!s) return;
  tapping = null;
  clearTimeout(s.idle);
  clearTimeout(s.limit);
  s.mic?.close();
  $('tap').setAttribute('aria-pressed', 'false');
  $('bpm').querySelector('.unit').hidden = false;
  const v = tapBpm(s.times);
  if (!cancel && s.times.length >= 4 && v) {
    setBpm(v);
    if (bpm !== Math.round(v)) toast(t('Tempo tapé : {tapped} bpm. Limité à {bpm} bpm (50 à 150 % du tempo de base).', { tapped: Math.round(v), bpm }), 5000);
    return;
  }
  setBpm(bpm); // The tempo of before, in place of "Tapez" or the measure.
  if (!cancel) toast(t('Tempo inchangé : tapez au moins 4 temps.'));
}
on('tap', tap);

function setListen(value) {
  if (value) closeRun(false);
  listen = value;
  $('listen').setAttribute('aria-pressed', value);
  refreshWait();
  seek(songAt >= range.end ? range.start : songAt);
}

/* ---------- Clock ---------- */
function advance(dt) {
  const notes = lesson.notes;
  let nt = songAt + (dt * bpm) / lesson.bpm;
  if (listen) {
    for (; listenNext < notes.length && notes[listenNext].time <= nt; listenNext++) {
      const n = notes[listenNext];
      if (n.time < range.start || n.time >= range.end) continue;
      audio.pluck(tuning.strings[n.string].pitch);
      // In a take the note sounds now (sound of the app), or when the speakers give it (microphone).
      if (rec?.state === 'on') recNote(n.string, 100, performance.now() + audio.latency * 1000, 'app');
    }
  } else if (wait && !runClosed) {
    // Wait mode: the song stops at the next group until all its notes are hit.
    const g = scorer.nextGroup(songAt);
    if (g.length && nt >= g[0].time) nt = Math.max(songAt, g[0].time);
  }
  songAt = nt;
  // Ghost notes: the app plays them when the time passes them, softer, and lights their string. Not in listen mode
  // (it plays all the notes), and not with the microphone on (it would hear them as wrong strings).
  for (; ghostNext < ghosts.length && ghosts[ghostNext].time < songAt; ghostNext++) {
    const n = ghosts[ghostNext];
    if (listen || mic) continue;
    audio.pluck(tuning.strings[n.string].pitch, GHOST_VELOCITY);
    ring.light(n.string);
    bump(n.string, TAP / 2);
  }
  if (listen) {
    // The light follows the sound: it waits for the output latency of the audio device. Each note shows as a perfect
    // hit played by touch (light, finger, membrane, the effect of the lanes), with no judgement and no score.
    const seen = songAt - (audio.latency * bpm) / lesson.bpm;
    for (; listenLit < notes.length && notes[listenLit].time <= seen; listenLit++) {
      const n = notes[listenLit];
      heardIds.add(n.id);
      if (n.time < range.start || n.time >= range.end) continue;
      ring.light(n.string, 'perfect');
      lanes.light(n.string);
      if (settings.arrival === 'fall') lanes.spark(n.string, 'perfect', n.id);
      bump(n.string, TAP);
    }
  }
  // Metronome on each beat, accent on the first beat of the bar.
  // ponytail: clicks follow the frame clock (up to 16 ms jitter); schedule on the audio clock ahead if a player hears it.
  tickLead();
  const beat = Math.floor(songAt / lesson.beat + 1e-9);
  if (beat > lastBeat && settings.metronome && songAt >= range.start - 1e-9) audio.click(beat % lesson.beatsPerBar === 0);
  lastBeat = Math.max(lastBeat, beat);
  if (!listen && !wait && !runClosed) {
    // With the microphone on, a note is a miss later: the microphone hears a string late.
    const late = mic ? ((HEAR_DELAY + Math.max(0, settings.micLatencyMs) / 1000) * bpm) / lesson.bpm : 0;
    const missed = scorer.expire(songAt - late);
    if (missed.length) { judge('miss'); renderHud(); }
  }
  if (songAt >= range.end) endRange();
}

// The guide: next group of notes, and the next strings of each hand.
function updateGuide(at) {
  const pending = shown.filter((n) => (listen || runClosed
    ? n.time >= at
    : n.time >= at - WINDOWS.good && scorer.isOpen(n.id)));
  const group = firstGroup(pending);
  showComing(pending.slice(group.length, group.length + 3));
  showThread(pending);
  // The next strings of each hand: its strings in the group, or else its next note and the notes of its chord.
  const targets = {};
  for (const h of ['left', 'right']) {
    const own = group.filter((n) => n.hand === h), mine = pending.filter((n) => n.hand === h);
    targets[h] = (own.length ? own : mine.slice(0, 3).filter((n) => n.time - mine[0].time <= CHORD)).map((n) => n.string);
  }
  ring.guide(group.map((n) => n.string), targets, group.length > 1 && group.at(-1).time - group[0].time > CHORD, settings.fingering);
  guideTargets = targets; // For the finger keys (pressFinger).
}

// The centre of the ring: "puis" and the names of the next 3 notes after the group, each in the colour of its note.
// A wider space comes between two groups.
let comingKey = '';
function showComing(notes) {
  const key = notes.map((n) => `${n.id}:${n.string}`).join();
  if (key === comingKey) return;
  comingKey = key;
  $('hudnext').replaceChildren(...(notes.length ? [t('puis')] : []), ...notes.map((n, k) => {
    const b = document.createElement('b'), s = tuning.strings[n.string];
    b.textContent = s.name;
    b.style.color = noteColor(s.midi);
    if (k && n.time - notes[k - 1].time > STRUM_GAP) b.className = 'gap';
    return b;
  }));
}

/* ---------- Focus total on a portrait screen: the band over the ring ---------- */
// style.css shows #fband in focus total on a portrait screen: the song map, the note thread and the early or late bar.
// With the band of the lyrics, only the early or late bar. The band stays hidden until a lesson is loaded.
const portrait = matchMedia('(orientation: portrait)');
const bandOn = () => settings.focus === 'full' && portrait.matches && !tuneOn();
const smhead = $('smhead');
// A new lesson: one button per section of the song map, at its place on the lesson time, and no ticks.
// A tap loops the section; a tap on the looped section goes back to the whole lesson, with no loop.
function buildBand() {
  $('fband').hidden = false;
  $('smap').hidden = !lesson.sections.length;
  $('smap').replaceChildren(...lesson.sections.map((sec, k) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', title: sec.name });
    b.setAttribute('aria-label', sec.name);
    b.style.left = `${(sec.start / lesson.duration) * 100}%`;
    b.style.width = `${((sec.end - sec.start) / lesson.duration) * 100}%`;
    b.onclick = () => {
      const back = sel === k;
      selectRange(back ? -1 : k);
      setLoop(!back);
    };
    return b;
  }), smhead);
  offsets = [];
  $('ticks').replaceChildren();
  $('tlcal').hidden = true;
}
// The song map: the tint of each section is its accuracy in the current run (none while no note of it is judged), the
// current section is pressed.
function renderMap() {
  if (!lesson) return;
  const buttons = $('smap').querySelectorAll('button');
  lesson.sections.forEach((sec, k) => {
    const b = buttons[k], acc = listen ? null : scorer.accuracyIn(sec.start, sec.end);
    if (!b) return;
    if (acc === null) b.style.removeProperty('--p'); else b.style.setProperty('--p', `${Math.round(100 * acc)}%`);
    b.setAttribute('aria-pressed', sel === k);
  });
}
// The playhead of the song map, each frame.
function moveHead(at) {
  if (!bandOn()) return;
  const x = `${((100 * Math.min(lesson.duration, Math.max(0, at))) / lesson.duration).toFixed(2)}%`;
  if (smhead.style.left !== x) smhead.style.left = x;
}

// The note thread: the current group, then the next groups. Each note shows its name with its octave, in the colour of
// its note, and its finger under it. The groups have their time gap (threadX); a group that does not fit is hidden, and
// the visible groups are centred.
// One element per group, kept while the group stays, so that it slides to its new place (style.css). Made again only
// when the groups, the valiha or the size of the thread change.
const THREAD = 7, COL = 3; // Groups after the current one; em of one note.
let thread = { key: '', tuning: null, els: new Map() };
new ResizeObserver(() => { thread.key = ''; }).observe($('thread'));
function showThread(pending) {
  if (!bandOn() || !$('lyrband').hidden) { thread.key = ''; return; }
  if (tuning !== thread.tuning) {
    thread.els.forEach((el) => el.remove());
    thread = { key: '', tuning, els: new Map() };
  }
  const groups = [];
  for (let i = 0; i < pending.length && groups.length <= THREAD; i += groups.at(-1).length) groups.push(firstGroup(pending.slice(i)));
  const keys = groups.map((g) => `${settings.fingering}:${g.map((n) => `${n.id}:${n.string}`).join()}`), key = keys.join('|');
  if (key === thread.key) return;
  thread.key = key;
  const box = $('thread'), room = box.clientWidth / parseFloat(getComputedStyle(box).fontSize);
  const w = groups.map((g) => COL * g.length), x = threadX(groups.map((g) => g[0].time), w, lesson.beat);
  // The visible run is at the centre of the thread: all groups move by half of the free room.
  const fits = x.map((v, k) => v + w[k] <= room), dx = (room - Math.max(0, ...x.map((v, k) => (fits[k] ? v + w[k] : 0)))) / 2;
  const els = new Map(groups.map((g, k) => {
    let el = thread.els.get(keys[k]);
    if (!el) {
      const fingers = fingersFor(g.map((n) => n.string), tuning, settings.fingering);
      el = document.createElement('span');
      el.className = 'th';
      el.append(...g.map((n) => {
        const s = tuning.strings[n.string], col = document.createElement('span'), name = document.createElement('b');
        name.style.color = noteColor(s.midi);
        name.append(s.name, Object.assign(document.createElement('sub'), { textContent: s.octave }));
        col.append(name, Object.assign(document.createElement('small'), { textContent: FINGER_LETTERS[fingers.get(n.string) - 1] ?? '' }));
        return col;
      }));
      box.append(el);
    }
    el.classList.toggle('now', k === 0);
    el.style.translate = `${x[k] + dx}em`;
    el.style.visibility = fits[k] ? '' : 'hidden';
    return [keys[k], el];
  }));
  for (const [k, el] of thread.els) if (!els.has(k)) el.remove();
  thread.els = els;
}

// The early or late bar: a tick for each hit with an offset (none in wait mode), at its place (timing), in the colour
// of its grade; it fades in 3 s (style.css). The last 20 offsets stay. "Calibrer" shows when the mean of the last 12
// is more than 40 ms early or late: it opens the settings on the tab "Micro et MIDI", with the latency offset.
let offsets = [];
function addTick(offset, grade) {
  offsets = [...offsets.slice(-19), offset];
  const { x, calibrate } = timing(offsets, lesson.bpm / bpm), tick = document.createElement('i'), ticks = $('ticks');
  tick.className = grade;
  tick.style.left = `${50 + 50 * x}%`;
  ticks.append(tick);
  if (ticks.childElementCount > 20) ticks.firstChild.remove();
  $('tlcal').hidden = !calibrate;
}
$('tlcal').onclick = () => {
  if (playing) setPlaying(false);
  offsets = [];
  $('tlcal').hidden = true;
  $('settingsbtn').click();
  $('set-tab-input').click();
};

// The notes that wait mode waits for, while it holds the clock.
function heldGroup() {
  if (!playing || listen || !wait || runClosed) return [];
  const g = scorer.nextGroup(songAt);
  return g.length && songAt >= g[0].time - 1e-6 ? g : [];
}

const gradeOf = (id) => (listen ? null : scorer.grade(id));
// The notes: in listen mode, a note that the app plays is shown as a perfect hit at its time.
const shownGrade = (id) => (listen ? (heardIds.has(id) ? 'perfect' : null) : scorer.grade(id));
const keyOf = (i) => keyLabel.get(i) ?? '';
let last = performance.now() / 1000;
function frame(ts) {
  const now = ts / 1000, dt = Math.min(0.05, now - last);
  last = now;
  if (lesson && !tuneOn()) {
    if (playing) {
      if (!listen) practiced += dt;
      advance(dt);
    }
    if (rec?.state === 'on' && playing) {
      rec.lesson = { id: lesson.id, title: lesson.title, artist: lesson.artist };
      if (listen) rec.listened = true; else rec.scored = true;
    }
    frameAt = { perf: ts, song: songAt };
    // Listen mode draws at the time the learner hears.
    const at = listen ? Math.max(0, songAt - (audio.latency * bpm) / lesson.bpm) : songAt;
    updateGuide(at);
    const waiting = new Set(heldGroup().map((n) => n.id));
    if (rec?.state === 'on') recFrame(at, waiting);
    // One view of the notes at a time: the lanes on the sheet, or the radial lanes on the ring.
    if (settings.arrival === 'fall') {
      lanes.draw(at, drawn, shownGrade, now, {
        grid: { beat: lesson.beat, perBar: lesson.beatsPerBar },
        waiting,
        labels: settings.labels,
        keyOf,
        effects: settings.effects,
      });
    } else radial.draw(at, drawn, shownGrade, now, { mode: settings.arrival, waiting, beat: lesson.beat, effects: settings.effects });
    overview.draw(Math.max(range.start, songAt), map ?? lesson, drag ?? (sel === -1 ? null : range), gradeOf);
    showRemark(commentAt(remarks, at));
    showLyrics(at, now);
    moveHead(at);
    $('clock').textContent = `${mmss(Math.max(range.start, songAt))} / ${mmss(lesson.duration)}`; // The lead-in shows the start.
  } else if (!tuneOn()) { // No lesson: the lanes with no note, so that the strings still light as in a pause.
    if (settings.arrival === 'fall') lanes.draw(0, [], shownGrade, now, { labels: settings.labels, keyOf, effects: settings.effects });
    else radial.draw(0, [], shownGrade, now, { mode: settings.arrival, effects: settings.effects });
  }
  // The strings that the microphone waits for: they need less evidence (hear.js). None out of a run.
  hearing?.expect(lesson && playing && !listen && !runClosed ? scorer.expect(songAt, wait, (EXPECT_AHEAD * bpm) / lesson.bpm) : []);
  requestAnimationFrame(frame);
}

/* ---------- Song card and lyrics: the tabs of the sheet and the band over the ring ---------- */
// "Notes": the lanes (or the ledger) and the next string. "Paroles" and "Chanson" take their place (style.css,
// .sheet[data-tab]). The lesson and its keys go on.
const sheet = document.querySelector('.sheet');
let lyr = null; // The lyrics on screen, made again for each new lesson object (buildLyrics).
const pickSheetTab = bindTabs($('sheettabs'), (tab) => {
  const id = tab.dataset.tab;
  $('lyrpanel').hidden = id !== 'lyrics';
  $('songpanel').hidden = id !== 'song';
  if (id === 'notes') delete sheet.dataset.tab; else sheet.dataset.tab = id;
  if (lyr) lyr.line = null; // The current line comes into view at the next frame.
});
$('lyrbandon').onchange = (e) => setSetting('lyrics', e.target.checked);
// The band over the ring: a lesson with lyrics, and the setting on.
function showBand() {
  $('lyrband').hidden = !(lesson?.lyrics?.length && settings.lyrics);
}
// The tabs of a song: "Chanson" with a song card (artist, origin, recording or lyrics), "Paroles" with lyrics. With
// neither, no tabs: the sheet stays as before. A new lesson opens on "Notes".
function renderSong() {
  const l = lesson, lyrics = l?.lyrics ?? [], song = Boolean(l && (l.artist || l.origin || l.recording || lyrics.length));
  $('sheettabs').hidden = !song;
  $('sheettab-lyrics').hidden = !lyrics.length;
  pickSheetTab($('sheettab-notes'));
  showBand();
  if (!song) return;
  const rows = [[t('Artiste'), l.artist], [t('Origine'), l.origin], [t('Source'), l.source], [t('Licence'), l.licence]];
  $('songcard').replaceChildren(...rows.filter(([, v]) => v).map(([k, v]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    row.append(dt, dd);
    return row;
  }));
  $('songlyr').hidden = !l.lyricsSource;
  $('songlyr').textContent = l.lyricsSource ? t('Paroles : {source}', { source: l.lyricsSource }) : '';
  $('songrec').hidden = !l.recording;
  if (l.recording) $('songrec').href = l.recording; else $('songrec').removeAttribute('href');
}
// Fills p with line li of the lyrics: one span per syllable with its chord over it (b) and its text in a span (the
// hit animation of the band moves the text, not the chord), a space before a new word. Returns the spans.
function fillLine(p, li) {
  const spans = lesson.lyrics[li].syllables.map((s, si) => {
    const el = document.createElement('span');
    el.className = 'sy';
    if (lyr.keys[li][si]) el.style.setProperty('--c', `var(--${lyr.keys[li][si]})`);
    if (s.chord) el.append(Object.assign(document.createElement('b'), { textContent: s.chord }));
    el.append(Object.assign(document.createElement('span'), { textContent: s.text }));
    p.append(...(s.space ? [' ', el] : [el]));
    return el;
  });
  p.classList.toggle('chords', lesson.lyrics[li].syllables.some((s) => s.chord));
  return spans;
}
// lyr: the lesson, the layer 1 notes of the onset of each syllable and the token of their colour (the note of the
// highest string on the valiha of the learner), the lines of the tab "Paroles" ({ box, spans }), the current line
// there, and the band ({ at: its first line, spans: [[line, syllable, span]] }). The hit animation of the band:
// was (key "line:syllable" of each syllable of the band at the last frame -> it was hit), zaps (key -> frame time of
// the start of its animation), last (the song time of the last frame).
function buildLyrics() {
  const onsets = syllableNotes(lesson.lyrics, lesson.notes), midi = (n) => tuning.strings[n.string].midi;
  lyr = { lesson, onsets, line: null, band: { at: null, spans: [] }, was: new Map(), zaps: new Map(), last: null,
    keys: onsets.map((l) => l.map((ns) => (ns.length ? `note-${noteToken(Math.max(...ns.map(midi)))}` : null))) };
  lyr.lines = lesson.lyrics.map((line, li) => {
    const box = document.createElement('div'), p = document.createElement('p'), sr = document.createElement('p');
    box.className = 'lyl';
    sr.className = 'sr';
    sr.textContent = line.text; // The spans cut the words: screen readers get the line.
    p.className = 'ly';
    p.setAttribute('aria-hidden', 'true');
    box.append(sr, p);
    const spans = fillLine(p, li);
    if (line.translation) box.append(Object.assign(document.createElement('p'), { className: 'tr', textContent: line.translation }));
    return { box, spans };
  });
  $('lyrlines').replaceChildren(...lyr.lines.map((x) => x.box));
  $('lyrlines').scrollTop = 0;
}
// Each frame, at the song time `at`: the current line and syllable, and the state of each syllable. In a run of the
// learner a syllable is hit when all the layer 1 notes of its onset are hit (or passed by the chord tolerance), and
// missed when one is missed: the state comes from the scorer, so a new run starts with no state. In listen mode the
// syllables before `at` take the colour of their note. now: the frame clock (s), for the hit animation of the band.
function showLyrics(at, now) {
  const L = lesson.lyrics ?? [], panel = !$('lyrpanel').hidden, band = !$('lyrband').hidden;
  if (!L.length || (!panel && !band)) return;
  if (lyr?.lesson !== lesson) buildLyrics();
  const { line, syllable } = lyricAt(L, at);
  const grade = (n) => scorer.grade(n.id) ?? (scorer.isOpen(n.id) ? null : 'passed');
  const paint = (el, li, si) => {
    const s = L[li].syllables[si], g = listen ? (s.start !== null && s.start <= at ? 'hit' : null) : syllableGrade(lyr.onsets[li][si], grade);
    const c = `sy${li === line && si === syllable ? ' now' : ''}${g ? ` ${g}` : ''}`;
    if (el.className !== c) el.className = c;
    return g;
  };
  if (band) {
    const first = line >= 0 ? line : L.findIndex((l) => l.start > at); // Before a line: the line to come.
    if (first !== lyr.band.at) {
      lyr.band.at = first;
      lyr.band.spans = [];
      $('lyrband').querySelectorAll('p').forEach((p, k) => {
        p.replaceChildren();
        if (first >= 0 && L[first + k]) fillLine(p, first + k).forEach((el, si) => lyr.band.spans.push([first + k, si, el]));
      });
    }
    zapBand(at, now, lyr.band.spans.map(([li, si, el]) => [li, si, el, paint(el, li, si) === 'hit']));
  }
  if (panel) {
    lyr.lines.forEach((x, li) => {
      x.box.classList.toggle('now', li === line);
      x.spans.forEach((el, si) => paint(el, li, si));
    });
    if (line !== lyr.line) {
      lyr.line = line;
      if (line >= 0) lyr.lines[line].box.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
  }
}

// The hit animation of the band (zapAt, sparks of radial.js): a syllable that becomes hit grows, glows and shakes, and
// small bolts jump out of it on the canvas #lyrfx. Once per change to hit: a syllable new in the band, or a jump of the
// song time (a seek, a new run, a rewind), starts no animation and stops the running ones. Only with the effects and
// with no reduced motion; else only the colour changes. The canvas is drawn only while an animation runs.
// spans: [[line, syllable, span, hit]] of the band. The seed of a syllable (its shape) is the same in the video.
function zapBand(at, now, spans) {
  const fx = settings.effects && !reduce, jump = lyr.last === null || at < lyr.last - 1e-6 || at - lyr.last > 0.5;
  lyr.last = at;
  if (jump || !fx) lyr.zaps.clear();
  const cv = $('lyrfx'), drawn = cv.dataset.drawn === '1', live = [];
  for (const [li, si, el, hit] of spans) {
    const key = `${li}:${si}`, text = el.lastChild;
    if (!hit) lyr.zaps.delete(key);
    else if (fx && !jump && lyr.was.get(key) === false && !lyr.zaps.has(key)) lyr.zaps.set(key, now);
    const start = lyr.zaps.get(key);
    if (start !== undefined && now - start < ZAP) live.push([text, R[lyr.keys[li][si]], li * 101 + si, zapAt(now - start, li * 101 + si)]);
    else if (text.style.length) text.removeAttribute('style');
  }
  lyr.was = new Map(spans.map(([li, si, , hit]) => [`${li}:${si}`, hit]));
  for (const [key, start] of lyr.zaps) if (now - start >= ZAP) lyr.zaps.delete(key);
  if (!live.length && !drawn) return;
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1, x = cv.getContext('2d');
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) {
    cv.width = Math.round(r.width * d);
    cv.height = Math.round(r.height * d);
  }
  x.setTransform(d, 0, 0, d, 0, 0);
  x.clearRect(0, 0, r.width, r.height);
  cv.dataset.drawn = live.length ? '1' : '';
  const darkRoom = rgb(R.fg).reduce((m, v) => m + v, 0) / 3 > 128; // As radial.js: light text, dark theme.
  for (const [text, colour, seed, z] of live) {
    Object.assign(text.style, { scale: String(z.scale), translate: `${z.jolt[0]}px ${z.jolt[1]}px`,
      textShadow: z.glow > 0 ? `0 0 ${0.25 * z.glow}em var(--c), 0 0 ${0.7 * z.glow}em var(--c)` : '' });
    const b = text.getBoundingClientRect();
    if (b.width && colour) sparks(x, b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top, b.width, b.height, colour, z.spark, seed, darkRoom);
  }
}

/* ---------- Header accuracy and path ---------- */
function renderHud() {
  const s = scorer.stats();
  $('acc').textContent = (s.judged || s.wrong) && !runClosed ? pct(s.accuracy) : '-';
  renderLedger();
  renderMap();
}

// The sheet of the radial lanes: the accuracy of each section in the current run ("-" while no note of the section
// is judged), and the record of the lesson.
function renderLedger() {
  if (!lesson) return;
  $('passes').replaceChildren(...lesson.sections.map((sec) => {
    const acc = listen ? null : scorer.accuracyIn(sec.start, sec.end), row = document.createElement('div');
    row.innerHTML = '<dt></dt><dd><i></i><b></b></dd>';
    const [dt, bar, b] = row.querySelectorAll('dt, i, b');
    dt.textContent = dt.title = sec.name;
    bar.style.setProperty('--p', `${Math.round(100 * (acc ?? 0))}%`);
    b.textContent = acc === null ? '-' : pct(acc);
    return row;
  }));
  const best = recordText(progress.lessons[lesson.id]);
  $('best').hidden = preview;
  $('bestval').textContent = best ?? t('À découvrir');
  $('bestval').classList.toggle('none', !best);
}

// "N %", or "N % (Simple)" for the record of a lower version (recordOf). null with no record.
function recordText(rec) {
  const r = recordOf(rec);
  return r && (r.version ? t('{acc} ({version})', { acc: pct(r.acc), version: t(r.version) }) : pct(r.acc));
}

function renderStreak() {
  const d = today(), n = streak(progress.days, d), time = progress.time ?? {};
  $('streak').textContent = n;
  $('streakunit').textContent = tn(n, 'jour', 'jours');
  $('todaytime').textContent = t("aujourd'hui {time}", { time: mins(time[d]) });
  // The letter of each day in the interface language (L M M J V S D, M T W T F S S).
  const letter = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(lang, { weekday: 'narrow' });
  $('week').innerHTML = week(progress.days, d)
    .map((w) => `<div class="${w.done ? 'ok' : ''} ${w.isToday ? 'today' : ''}" title="${t('{day} : {time}', { day: dayLabel(w.date), time: mins(time[w.date]) })}"><i></i>${letter(w.date)}</div>`).join('');
}

/* ---------- The cabinet: the session of today ---------- */
// Up to 3 levels (index.html), one disc per level, facing the learner: the slots of session() (repertoire.js), top to
// bottom. A square sleeve (material m0 to m2 and colour data-c of its place in the path; kraft for a draft, grey
// board for a received disc) with the disc label in its round hole, and a paper card against it: the kicker, the
// full title and a status line. The current lesson has the bookmark, and its disc is on the record player. The
// preview has one disc, "Aperçu". "Tout le répertoire" under the levels opens the repertoire dialog.
const TILT = ['-.8deg', '.6deg', '-.4deg']; // The card of each level leans a little.
// The kickers of session() (repertoire.js) are French keys: t(kicker) shows them.
const DUE = t('À rejouer'), KIND = { draft: t('Brouillon'), received: t('Reçu') };
// A lesson of the path or a disc of Mes disques, for the cabinet and the repertoire. n: its number in the path, 0 for
// a disc or the preview. fresh: no record.
function itemOf(id, day) {
  const d = mineOf(id), k = path.indexOf(id), m = d?.lesson ?? meta[id] ?? {}, rec = preview ? null : progress.lessons[id];
  return {
    id, n: k + 1, kind: d?.kind, title: d?.title ?? m.title ?? t('Leçon {n}', { n: k + 1 }), instruction: m.instruction, group: m.group,
    source: d ? d.draft?.source ?? d.entry.meta.source : m.source, artist: m.artist, key: keyName(m.tuning), bpm: m.bpm, rec,
    replay: toReplay(rec, day), fresh: !recordOf(rec),
  };
}
// "Leçon 10, Ah ! vous dirai-je, maman, record 88 % (Simple), à rejouer". A disc: "<title>, brouillon, à découvrir".
function itemName(it) {
  const r = recordText(it.rec);
  return [it.n && t('Leçon {n}', { n: it.n }), it.title, it.kind && KIND[it.kind].toLowerCase(), r ? t('record {r}', { r }) : t('à découvrir'),
    it.replay && DUE.toLowerCase()].filter(Boolean).join(', ');
}
// Free play: the lesson of firstToPlay takes the first slot ("Commencer" or "Reprendre"), with no bookmark.
function renderPath() {
  const day = today(), shelf = $('lessons'), focus = shelf.contains(document.activeElement);
  const slots = preview ? (lesson ? [{ id: lesson.id, kicker: t('Aperçu') }] : [])
    : session({ path, mine: mine.map((d) => d.id), progress, current: lesson?.id ?? firstToPlay(progress, path), day });
  shelf.querySelectorAll('.level').forEach((lv, k) => lv.replaceChildren(...(slots[k] ? [slot(slots[k], k, day)] : [])));
  if (focus) shelf.querySelector('[aria-current]')?.focus(); // A click on a disc: the focus stays on the new current one.
  const k = lesson ? path.indexOf(lesson.id) : -1;
  $('playernum').textContent = k < 0 ? '' : roman(k + 1);
  $('player').dataset.c = k < 0 ? '' : k % 7;
  $('diskbtn').hidden = !mineOf(lesson?.id);
  $('closebtn').hidden = preview || !lesson;
  if ($('rep').open) renderRep();
}
function slot({ id, kicker }, level, day) {
  const it = itemOf(id, day), now = lesson?.id === id, r = recordText(it.rec), b = document.createElement('button');
  const k = Math.max(0, it.n - 1), [mat, c] = it.kind ? (it.kind === 'draft' ? [0, 0] : [1, 4]) : [k % 3, k % 7];
  b.type = 'button';
  b.className = `slot m${mat}`;
  b.dataset.c = c;
  b.style.setProperty('--tilt', TILT[level]);
  b.innerHTML = '<span class="sleeve" aria-hidden="true"><span class="vinyl"><span class="lab"><b></b></span></span></span>'
    + '<span class="card" aria-hidden="true"><span class="tg"></span><span class="ttl"></span><span class="st"></span></span>';
  const [num, tg, ttl, st] = b.querySelectorAll('.lab b, .tg, .ttl, .st');
  num.textContent = it.n ? roman(it.n) : '';
  tg.textContent = t(kicker);
  ttl.textContent = it.title;
  const days = r && daysSince(it.rec.last, day);
  st.textContent = !r ? t('À découvrir') : t(kicker) === DUE
    ? tn(days, 'Il y a {n} jour, record {r}', 'Il y a {n} jours, record {r}', { r }) : t('Record {r}', { r });
  b.setAttribute('aria-label', t('{kicker} : {name}', { kicker: t(kicker), name: itemName(it) }));
  if (now) {
    b.setAttribute('aria-current', 'step');
    b.firstChild.insertAdjacentHTML('afterbegin', '<span class="rib"></span>');
  }
  b.onclick = () => {
    setDrawer(false);
    if (!now) openLesson(id);
  };
  return b;
}

/* ---------- Mes disques: the studio drafts and the received discs ---------- */
// The discs of the learner: each draft of the studio (valiha.studio.v1) with one note or more, id 'brouillon-<uid>',
// and each received disc (valiha.disks.v1, disks.js), id 'recu-<hash>'. Newest first. The tab "Mes disques" of the
// repertoire lists them, the session of today can show them. They play like a lesson and keep their progress under
// their id, but they never change the path, firstToPlay or "Leçon suivante".
// mine: [{ id, kind: 'draft' | 'received', title, date, lesson (parseLesson shape, reference tuning), draft | entry }].
let mine = [];
const mineOf = (id) => mine.find((d) => d.id === id);
function readMine() {
  mine = [];
  if (preview || !refs.size) return;
  for (const d of loadStore(store).drafts) {
    try {
      if (!d.notes.length || !refs.has(d.tuning)) continue;
      const id = `brouillon-${d.uid}`, title = d.title.trim() || t('Sans titre'), l = draftToLesson(d, refs.get(d.tuning));
      mine.push({ id, kind: 'draft', title, date: d.updated, draft: d,
        lesson: { ...l, id, title, tuning: d.tuning, sections: l.sections.filter((x) => x.start < x.end) } });
    } catch { /* A broken draft stays out. */ }
  }
  for (const e of loadDisks(store)) {
    try {
      if (metaProblem(e.meta, BAD_LINK)) continue;
      const l = parseLesson(e.meta, fromBase64(e.midi), refs.get(e.meta.tuning)), title = e.meta.title.trim() || t('Sans titre');
      if (!l.notes.length) continue;
      const instruction = typeof l.instruction === 'string' ? l.instruction : '';
      mine.push({ id: e.id, kind: 'received', title, date: e.added, entry: e, lesson: { ...l, id: e.id, title, instruction } });
    } catch { /* An invalid entry stays out. */ }
  }
  mine.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/* ---------- Tout le répertoire ---------- */
// A modal sheet of paper of fixed size (index.html, #rep): the tabs "Parcours" and "Mes disques", a search, filter
// chips and the lines in columns and pages, with no scroll. The list is one tab stop (aria-activedescendant).
// rep.items: the lines that match. rep.pages[p][c]: the entries of column c of page p, a line or { head } (a group
// heading). rep.pos: line id -> { p, c, y }, y the top of the line in its column (px). active: the id of the active line.
const rep = { tab: 'path', active: null, items: [], pages: [], pos: new Map() };
const repList = $('replist'), repChips = [...$('repchips').children], repTabs = [...$('reptabs').children];
const pickRepTab = bindTabs($('reptabs'), (tab) => {
  rep.tab = tab.dataset.tab;
  repList.setAttribute('aria-labelledby', tab.id);
  rep.active = null;
  renderRep();
});
function openRep() {
  if (preview || !refs.size) return;
  if (!$('rep').open) {
    $('rep').showModal();
    pickRepTab(repTabs[mineOf(lesson?.id) ? 1 : 0]); // The tab of the current lesson or disc.
    rep.active = lesson?.id ?? null;
  }
  renderRep();
  $('repq').focus();
}
// Fill the columns in order, with the line and heading heights of style.css (--ln, --hd). A heading keeps its first
// line with it.
function paginate() {
  const css = getComputedStyle(repList), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const cols = parseInt(css.getPropertyValue('--cols'), 10) || 1, cap = repList.clientHeight;
  const ln = parseFloat(css.getPropertyValue('--ln')) * rem, hd = parseFloat(css.getPropertyValue('--hd')) * rem;
  rep.pages = [];
  rep.pos = new Map();
  let col = null, used = 0, group;
  for (const it of rep.items) {
    const head = it.group && it.group !== group ? it.group : null;
    group = it.group;
    if (!col || (col.length && used + ln + (head ? hd : 0) > cap)) {
      let page = rep.pages.at(-1);
      if (!page || page.length === cols) rep.pages.push(page = []);
      page.push(col = []);
      used = 0;
    }
    if (head) { col.push({ head }); used += hd; }
    rep.pos.set(it.id, { p: rep.pages.length - 1, c: rep.pages.at(-1).length - 1, y: used });
    col.push(it);
    used += ln;
  }
}
const repPage = () => rep.pos.get(rep.active)?.p ?? 0;
function renderRep() {
  const day = today(), ids = rep.tab === 'path' ? path : mine.map((d) => d.id), empty = rep.tab === 'mine' && !mine.length;
  const chips = repChips.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.f);
  rep.items = ids.map((id) => itemOf(id, day)).filter((it) => matches(it, $('repq').value, chips));
  paginate();
  if (!rep.pos.has(rep.active)) rep.active = rep.items[0]?.id ?? null;
  const p = repPage(), n = Math.max(1, rep.pages.length);
  repList.dataset.tab = rep.tab;
  repList.replaceChildren(...(rep.pages[p] ?? []).map((entries) => {
    const c = document.createElement('div');
    c.className = 'lc';
    c.setAttribute('role', 'presentation');
    c.append(...entries.map((x) => (x.head ? Object.assign(document.createElement('div'), { className: 'gh', textContent: x.head }) : repLine(x))));
    for (const h of c.querySelectorAll('.gh')) h.setAttribute('aria-hidden', 'true');
    return c;
  }));
  if (rep.active) repList.setAttribute('aria-activedescendant', `rep-${rep.active}`);
  else repList.removeAttribute('aria-activedescendant');
  $('repnone').hidden = empty || rep.items.length > 0;
  $('repempty').hidden = !empty;
  $('repopen').hidden = rep.tab !== 'mine';
  // Nothing to search or filter in an empty tab. Visibility keeps the place of the tools (fixed layout).
  for (const el of [$('repq').closest('.find'), $('repchips')]) el.style.visibility = empty ? 'hidden' : '';
  repTabs[0].querySelector('.cnt').textContent = path.length;
  repTabs[1].querySelector('.cnt').textContent = mine.length;
  $('reppage').textContent = `${p + 1} / ${n}`;
  setDisabled($('repprev'), p <= 0, t('Page précédente : vous êtes sur la première page'), t('Page précédente'));
  setDisabled($('repnext'), p >= n - 1, t('Page suivante : vous êtes sur la dernière page'), t('Page suivante'));
}
// A line: the roman number (or the tag of a disc), the title, the key and the tempo, the record, "À rejouer".
function repLine(it) {
  const o = document.createElement('div'), now = it.id === lesson?.id;
  o.id = `rep-${it.id}`;
  o.className = 'ln';
  o.setAttribute('role', 'option');
  if (it.id === rep.active) o.setAttribute('aria-selected', 'true');
  if (now) o.setAttribute('aria-current', 'true');
  o.setAttribute('aria-label', itemName(it));
  o.innerHTML = `${now ? '<span class="rib"></span>' : ''}<b class="${it.kind ? 'tg' : 'num'}"></b><span class="mid"><span class="tt"></span>`
    + `<span class="mt"></span></span><span class="rt"><span class="rec"></span>${it.replay ? `<span class="tg">${DUE}</span>` : ''}</span>`;
  const [num, tt, mt, rec] = o.querySelectorAll('b, .tt, .mt, .rec');
  num.textContent = it.kind ? KIND[it.kind] : roman(it.n);
  tt.textContent = it.title;
  mt.textContent = [t(it.key), it.bpm && `${Math.round(it.bpm)} bpm`].filter(Boolean).join(', ');
  rec.textContent = recordText(it.rec) ?? t('À découvrir');
  o.onclick = () => openItem(it.id);
  return o;
}
// Open a line: the dialog closes (the focus goes back to the button that opened it), then the phone drawer.
function openItem(id) {
  $('rep').close();
  setDrawer(false);
  if (id !== lesson?.id) openLesson(id);
}
const moveTo = (id) => { if (id) { rep.active = id; renderRep(); } };
const firstOf = (p) => (rep.pages[p] ?? []).flat().find((x) => !x.head)?.id;
// Left and right: the line at the nearest height in the next column, on the next page after the last column.
function across(d) {
  const { p, c, y } = rep.pos.get(rep.active);
  let pp = p, cc = c + d;
  if (cc < 0) { pp = p - 1; cc = (rep.pages[pp] ?? []).length - 1; } else if (cc >= rep.pages[p].length) { pp = p + 1; cc = 0; }
  const lines = ((rep.pages[pp] ?? [])[cc] ?? []).filter((x) => !x.head);
  return lines.reduce((a, x) => (!a || Math.abs(rep.pos.get(x.id).y - y) < Math.abs(rep.pos.get(a.id).y - y) ? x : a), null)?.id;
}
repList.addEventListener('keydown', (e) => {
  if (!rep.active || e.ctrlKey || e.metaKey || e.altKey) return;
  const ids = rep.items.map((it) => it.id), i = ids.indexOf(rep.active);
  const act = {
    ArrowDown: () => ids[i + 1], ArrowUp: () => ids[i - 1], ArrowRight: () => across(1), ArrowLeft: () => across(-1),
    Home: () => ids[0], End: () => ids.at(-1), PageDown: () => firstOf(repPage() + 1), PageUp: () => firstOf(repPage() - 1),
  }[e.key];
  // The dialog closes at once: stop the key, else the window handlers see Space with no modal and start the lesson.
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openItem(rep.active); return; }
  if (act) { e.preventDefault(); moveTo(act()); return; }
  // A typed letter: the next title that starts with it.
  if (e.key.length === 1 && e.key.trim()) {
    const c = norm(e.key), it = [...rep.items.slice(i + 1), ...rep.items.slice(0, i + 1)].find((x) => norm(x.title).startsWith(c));
    if (it) { e.preventDefault(); moveTo(it.id); }
  }
});
on('repprev', () => moveTo(firstOf(repPage() - 1)));
on('repnext', () => moveTo(firstOf(repPage() + 1)));
const repReset = () => { rep.active = null; renderRep(); };
$('repq').addEventListener('input', repReset);
$('repq').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && rep.items.length) { e.preventDefault(); repList.focus(); }
});
for (const b of repChips) b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); repReset(); };
$('repclear').onclick = () => {
  $('repq').value = '';
  for (const b of repChips) b.setAttribute('aria-pressed', 'false');
  repReset();
  $('repq').focus();
};
$('repopen').onclick = () => $('diskfile').click();
$('repbtn').onclick = openRep;
$('repclose').onclick = () => $('rep').close();
// Escape clears the search first, then closes the dialog (the browser).
$('rep').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('repq').value) return;
  e.preventDefault();
  $('repq').value = '';
  repReset();
});
// The browser gives the focus back to the element of before. Else the focus goes to the button.
$('rep').addEventListener('close', () => { if (document.activeElement === document.body) $('repbtn').focus(); });
addEventListener('resize', () => { if ($('rep').open) renderRep(); });

// The menu of the current disc of Mes disques, on the head of the sheet.
let shareLink = null; // Promise of the share link of the current disc, made when the menu opens.
bindMenu($('diskmenu'), $('diskbtn'), () => {
  const m = $('diskmenu'), d = mineOf(lesson?.id);
  if (!d) { m.replaceChildren(); return; }
  shareLink = Promise.resolve().then(() => { const f = diskFiles(d); return shareUrl(f.meta, f.midi); });
  shareLink.catch(() => {});
  m.replaceChildren(...[
    diskTake?.uid === d.id && menuItem(m, diskAudio ? t('Arrêter la prise') : t('Écouter la prise'), toggleDiskAudio),
    menuItem(m, t('Partager le lien'), () => shareDisk(d)),
    d.kind === 'draft'
      ? menuItem(m, t('Ouvrir dans le studio'), () => location.assign(`studio.html?draft=${encodeURIComponent(d.draft.uid)}`))
      : menuItem(m, t('Retirer de Mes disques…'), () => removeDisk(d)),
  ].filter(Boolean));
});
// The take of the current draft disc (takes.js), read when the disc opens: { uid: disc id, wav }. diskAudio: the take
// that plays ("Écouter la prise"); a second click stops it.
let diskTake = null, diskAudio = null;
function readDiskTake() {
  stopDiskAudio();
  diskTake = null;
  const d = mineOf(lesson?.id);
  if (d?.kind !== 'draft') return;
  getTake(d.draft.uid).then((take) => { if (take?.wav && lesson?.id === d.id) diskTake = { uid: d.id, wav: take.wav }; }, () => {});
}
function toggleDiskAudio() {
  if (diskAudio) return stopDiskAudio();
  const a = new Audio(URL.createObjectURL(diskTake.wav)), end = () => { if (diskAudio === a) stopDiskAudio(); };
  diskAudio = a;
  a.onended = a.onerror = end;
  a.play().catch(end);
}
function stopDiskAudio() {
  if (!diskAudio) return;
  diskAudio.pause();
  URL.revokeObjectURL(diskAudio.src);
  diskAudio = null;
}
// lesson.json object and song.mid bytes of a disc. A draft gives them as the studio preview does.
function diskFiles(d) {
  if (d.kind === 'received') return { meta: d.entry.meta, midi: fromBase64(d.entry.midi) };
  const meta = lessonMeta(d.draft);
  meta.id ||= 'brouillon';
  meta.title ||= t('Sans titre');
  meta.sections = meta.sections.filter((s) => s.startBeat < s.endBeat);
  return { meta, midi: draftToMidi(d.draft, refOf(d.draft.tuning)) };
}
// The share sheet of the system when it exists, else the clipboard.
async function shareDisk(d) {
  let url;
  try { url = await shareLink; } catch { toast(t("Le lien de ce disque n'a pas pu être créé."), 5000); return; }
  if (navigator.share) {
    try { await navigator.share({ title: d.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('Lien copié.'));
  } catch {
    toast(t("Le lien n'a pas pu être copié. Autorisez le presse-papiers, puis réessayez."), 5000);
  }
}
async function removeDisk(d) {
  const ok = await ask({
    title: t('Retirer ce disque ?'), text: t('« {title} » quitte Mes disques. Son record reste sur cet appareil.', { title: d.title }), ok: t('Retirer'),
  });
  if (!ok) return;
  if (!saveDisks(loadDisks(store).filter((e) => e.id !== d.id), store)) {
    toast(t("Le disque n'a pas pu être retiré : l'espace de stockage est bloqué."), 5000);
    return;
  }
  readMine();
  if (lesson?.id === d.id) freePlay();
  else renderPath();
  toast(t('Disque retiré de Mes disques.'));
}

// Dialog of a disc: a title, rows [label, value] or a text, "Annuler" and the button `ok`. Resolves true on `ok`.
function ask({ title, rows = [], text = '', ok, focusOk = false }) {
  const d = $('diskdlg');
  $('diskdlgtitle').textContent = title;
  $('diskdlgtext').textContent = text;
  $('diskdlgtext').hidden = !text;
  $('diskdlgrows').hidden = !rows.length;
  $('diskdlgrows').replaceChildren(...rows.map(([k, v]) => {
    const row = document.createElement('div');
    row.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v }));
    return row;
  }));
  $('diskok').textContent = ok;
  d.returnValue = '';
  d.showModal();
  if (focusOk) $('diskok').focus();
  return new Promise((resolve) => d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true }));
}
$('diskcancel').onclick = () => $('diskdlg').close('');
$('diskok').onclick = () => $('diskdlg').close('ok');

// A disc from a share link or from files: check it, show it, then store it and open it. code: its share code (it
// gives the id). bad: the message for a bad disc.
async function offerDisk({ meta, midi }, code, bad) {
  $('rep').close(); // "Ouvrir un disque" of the repertoire: the toast and the dialog of the disc show over the room.
  let why = metaProblem(meta, bad), l = null;
  if (!why) {
    try { l = parseLesson(meta, midi, refs.get(meta.tuning)); } catch { /* why below */ }
    if (!l?.notes.length) why = bad;
  }
  if (why) { toast(why, 5000); return; }
  const id = diskId(code);
  setDrawer(false);
  if (mineOf(id)) {
    if (lesson?.id !== id) await openLesson(id);
    toast(t('Ce disque est déjà dans Mes disques.'));
    return;
  }
  const author = typeof meta.author === 'string' ? meta.author.trim() : '';
  const rows = [author && [t('Auteur'), author], [t('Notes'), String(l.notes.length)], [t('Durée'), mmss(l.duration)]].filter(Boolean);
  if (!(await ask({ title: meta.title.trim() || t('Sans titre'), rows, ok: t('Ajouter à Mes disques'), focusOk: true }))) return;
  const entry = { id, meta, midi: toBase64(midi), added: today() };
  if (!saveDisks([...loadDisks(store).filter((e) => e.id !== id), entry], store)) {
    toast(t("Le disque n'a pas pu être rangé : l'espace de stockage est plein ou bloqué."), 5000);
    return;
  }
  readMine();
  await openLesson(id);
}
// A link with #disque=<code>: the hash goes at once, so that a reload does not ask again.
async function takeLink() {
  const code = new URLSearchParams(location.hash.slice(1)).get('disque');
  if (code === null) return;
  history.replaceState(null, '', location.pathname + location.search);
  let disk;
  try { disk = await decodeDisk(code); } catch (e) { toast(e.message, 5000); return; }
  await offerDisk(disk, code, BAD_LINK);
}
// "Ouvrir un disque": a zip of the studio, or lesson.json and song.mid together.
const MAX_FILE = 4 * 1024 * 1024; // Bytes. A lesson folder is a few kilobytes.
async function readFiles(files) {
  const bytes = async (f) => {
    if (f.size > MAX_FILE) throw new Error(BAD_FILE);
    return new Uint8Array(await f.arrayBuffer());
  };
  const zip = files.find((f) => /\.zip$/i.test(f.name));
  if (zip) return readZip(await bytes(zip));
  const json = files.find((f) => /\.json$/i.test(f.name)), mid = files.find((f) => /\.midi?$/i.test(f.name));
  if (!json || !mid) throw new Error(BAD_FILE);
  try {
    return { meta: JSON.parse(new TextDecoder().decode(await bytes(json))), midi: await bytes(mid) };
  } catch {
    throw new Error(BAD_FILE);
  }
}
$('diskfile').onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length || !refs.size) return;
  try {
    const disk = await readFiles(files);
    await offerDisk(disk, await encodeDisk(disk.meta, disk.midi), BAD_FILE);
  } catch (err) {
    toast(err.message === BAD_FILE ? BAD_FILE : t("Ce fichier n'a pas pu être lu."), 5000);
  }
};
// The studio saves its drafts in another tab, a received disc can come from another tab: the level follows.
addEventListener('storage', (e) => {
  if (preview || !refs.size || ![STORE_KEY, DISKS_KEY, null].includes(e.key)) return;
  readMine();
  renderPath();
});
addEventListener('hashchange', () => { if (!preview && refs.size) takeLink(); });

// "Tout" and the free range on the left of the strip. Above the strip the sections are chapters: each button covers
// the time of its section (style.css puts the row on the time axis of the canvas). A long name ends with an ellipsis;
// the tooltip has the full name.
function renderChips() {
  const chip = (text, k) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: text });
    b.dataset.k = k;
    b.onclick = () => selectRange(k);
    return b;
  };
  // The custom range from a drag on the overview: a pressed chip and a clear button.
  const custom = document.createElement('span');
  custom.className = 'custom';
  custom.id = 'custom';
  const clear = t('Effacer la sélection');
  custom.innerHTML = `<button type="button" class="chip" aria-pressed="true">${t('Sélection')}</button><button type="button" class="chipx" aria-label="${clear}" title="${clear}">${icon('x')}</button>`;
  custom.firstChild.onclick = rewind;
  custom.lastChild.onclick = () => selectRange(-1, null, songAt);
  $('chips').replaceChildren(chip(t('Tout'), -1), custom, $('commentbtn'), $('verchip'));
  $('seclab').replaceChildren(...lesson.sections.map((sec, k) => {
    const b = chip(sec.name, k);
    b.title = sec.name;
    b.style.left = `${(sec.start / lesson.duration) * 100}%`;
    b.style.width = `${((sec.end - sec.start) / lesson.duration) * 100}%`;
    return b;
  }));
  buildBand();
}

/* ---------- Comments ---------- */
// The comments of the lesson (from the teacher, lesson.comments) and of the learner (key valiha.comments.v1, seconds at
// base tempo, by lesson id; none in the preview). While the time is in a comment, the sheet shows it (the latest start
// wins; on a tie, the comment of the learner). A mark at the start of each comment sits over the chapters: a click on a
// mark of the teacher moves the playhead there, a click on a mark of the learner opens the editor.
let myComments = preview ? {} : loadComments(store);
let remarks = []; // [{ start, end, text, mine, k }]: k is the index in the list of the learner for the lesson.
function renderRemarks() {
  const own = (myComments[lesson.id] ?? []).map((c, k) => ({ ...c, mine: true, k }));
  remarks = [...lesson.comments.map((c) => ({ ...c, mine: false })), ...own].sort((a, b) => a.start - b.start);
  $('remarks').replaceChildren(...remarks.map((c) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: c.mine ? 'mine' : '', innerHTML: icon('comment') });
    b.title = c.mine ? t('Mon commentaire : {text}', { text: c.text }) : t('Commentaire : {text}', { text: c.text });
    b.setAttribute('aria-label', b.title);
    b.style.left = `${(c.start / lesson.duration) * 100}%`;
    b.onclick = () => {
      if (c.mine) openMine(c.k, c.start, c.end, b);
      else if (c.start < range.start || c.start >= range.end) selectRange(-1, null, c.start);
      else seek(c.start);
    };
    return b;
  }));
  shownRemark = undefined;
  renderCommentBtn();
}
let shownRemark;
function showRemark(c) {
  if (c === shownRemark) return;
  shownRemark = c;
  $('remark').hidden = !c;
  $('remark').classList.remove('open');
  if (!c) return;
  $('remark').classList.toggle('mine', c.mine);
  $('remarkk').textContent = c.mine ? t('Mon commentaire') : t('Commentaire');
  $('remarktxt').textContent = $('remark').title = c.text;
}
$('remark').onclick = () => $('remark').classList.toggle('open');
function renderCommentBtn() {
  const b = $('commentbtn');
  setDisabled(b, preview || !lesson || sel === -1, preview ? t("Les commentaires ne sont pas enregistrés dans l'aperçu.")
    : !lesson ? NO_LESSON : t('Choisissez un passage ou faites une sélection pour le commenter.'), t('Commenter ce passage'));
  b.setAttribute('aria-label', b.title);
}
// The editor (#notepop). editing: { id: lesson id, k: index in the list of the learner or -1, start, end } while open.
let editing = null;
function openMine(k, start, end, anchor) {
  const c = myComments[lesson.id]?.[k], s = lesson.sections.find((x) => Math.abs(x.start - start) < 1e-6 && Math.abs(x.end - end) < 1e-6);
  editing = { id: lesson.id, k: c ? k : -1, start, end };
  $('noterange').textContent = s ? t('Passage « {name} »', { name: s.name }) : t('Sélection de {from} à {to}', { from: mmss(start), to: mmss(end) });
  $('notetext').value = c?.text ?? '';
  $('notedel').hidden = !c;
  renderNote();
  $('notepop').showPopover();
  place($('notepop'), anchor);
  $('notetext').focus();
}
function renderNote() {
  $('notecount').textContent = `${$('notetext').value.length} / ${COMMENT_MAX}`;
  setDisabled($('notesave'), !$('notetext').value.trim(), t('Écrivez un commentaire.'), t('Enregistrer'));
}
// Writes the list of the learner for lesson `id`. False when the storage refuses it.
function saveMine(id, list) {
  const all = { ...myComments };
  if (list.length) all[id] = [...list].sort((a, b) => a.start - b.start);
  else delete all[id];
  if (!saveComments(all, store)) {
    toast(t("Le commentaire n'a pas pu être enregistré : le navigateur bloque le stockage."), 5000);
    return false;
  }
  myComments = all;
  if (lesson) renderRemarks();
  return true;
}
// The button opens the comment of the learner on the selected range, or a new one.
on('commentbtn', (e) => {
  const k = (myComments[lesson.id] ?? []).findIndex((c) => Math.abs(c.start - range.start) < 1e-6 && Math.abs(c.end - range.end) < 1e-6);
  openMine(k, range.start, range.end, e.currentTarget);
});
$('notetext').addEventListener('input', renderNote);
// The keys stay in the editor: no shortcut of the lesson. Escape closes it (the browser).
$('notepop').addEventListener('keydown', (e) => e.stopPropagation());
$('notepop').addEventListener('toggle', (e) => { if (e.newState !== 'open') editing = null; });
$('notecancel').onclick = () => $('notepop').hidePopover();
$('notesave').onclick = (e) => {
  const text = $('notetext').value.trim();
  if (disabled(e.currentTarget) || !editing) return;
  const { id, k, start, end } = editing;
  if (saveMine(id, [...(myComments[id] ?? []).filter((_, j) => j !== k), { start, end, text }])) $('notepop').hidePopover();
};
$('notedel').onclick = () => {
  const { id, k } = editing, old = myComments[id] ?? [];
  $('notepop').hidePopover();
  if (saveMine(id, old.filter((_, j) => j !== k))) toast(t('Commentaire supprimé.'), 5000, () => saveMine(id, old));
};

/* ---------- Path drawer (phone) ---------- */
function setDrawer(open) {
  const was = app.dataset.drawer === 'open';
  if (open) app.dataset.drawer = 'open';
  else delete app.dataset.drawer;
  $('pathbtn').setAttribute('aria-expanded', open);
  if (open) ($('lessons').querySelector('[aria-current]') ?? $('lessons').querySelector('button'))?.focus();
  else if (was && phone.matches) $('pathbtn').focus();
}
$('pathbtn').onclick = () => setDrawer(app.dataset.drawer !== 'open');
$('backdrop').onclick = () => setDrawer(false);

/* ---------- Lessons ---------- */
// The head of the sheet: a typed kicker ("Leçon 3", "Mes disques" or "Aperçu"), the title, the instruction.
function showHead(kicker, title, instruction) {
  $('kicker').textContent = kicker;
  $('ltitle').textContent = title;
  $('cons').textContent = instruction;
}
function showLesson() {
  hideState();
  delete app.dataset.free;
  showHead(preview ? t('Aperçu') : mineOf(lesson.id) ? t('Mes disques') : t('Leçon {n}', { n: lessonIndex() + 1 }), lesson.title, lesson.instruction);
  setBpm(lesson.bpm);
  renderChips();
  renderRemarks();
  setReady(true);
  renderSong();
  renderPath();
  selectRange(-1);
  readDiskTake();
}

async function openLesson(id) {
  endTap(true);
  if (lesson) closeRun(false);
  setPlaying(false);
  const slow = slowLoad();
  try {
    raw = mineOf(id)?.lesson ?? await loadLesson(BASE, id, refOf);
  } catch {
    freePlay();
    showState('lesson', () => openLesson(id));
    return;
  } finally {
    clearTimeout(slow);
  }
  fitLesson(true);
  showLesson();
}

// Free play: no lesson. At start, after "Fermer la leçon", and when the current disc leaves Mes disques. The strings
// play with their sound and their light, with no guide and no score. The play controls wait for a lesson
// (setReady). A take goes on.
function freePlay() {
  endTap(true);
  if (lesson) {
    if (listen) setListen(false); // Before the lesson goes: setListen seeks in it.
    closeRun(false);
  }
  setPlaying(false);
  raw = lesson = null;
  app.dataset.free = ''; // style.css hides the next string, the figures and the centre of the ring.
  hideState();
  showHead(t('Jeu libre'), t('Jouez librement'), t('Touchez les cordes. Pour suivre une leçon, choisissez-la dans le répertoire.'));
  showKeyHint();
  setReady(false);
  renderSong();
  renderPath();
  // No guide, no sections, no comments, no notes on the overview. The video of a take shows no notes from now on.
  ring.guide([], { left: [], right: [] });
  $('chips').replaceChildren($('commentbtn'), $('verchip'));
  $('seclab').replaceChildren();
  $('remarks').replaceChildren();
  remarks = [];
  $('fband').hidden = true;
  $('summary').hidden = true;
  $('clock').textContent = '0:00 / 0:00';
  const m = $('map');
  m.getContext('2d').clearRect(0, 0, m.width, m.height);
  recView('notes', [[], 0]);
  recView('lyrics', [[], []]);
}
$('closebtn').onclick = () => {
  freePlay();
  $(phone.matches ? 'pathbtn' : 'repbtn').focus(); // The button hides: the focus goes to the way to a lesson.
};

// The studio preview: a lesson from localStorage, played like a normal lesson, with no progress saved.
function readPreview() {
  try {
    const { meta, midi } = JSON.parse(store.getItem(PREVIEW_KEY));
    const bytes = Uint8Array.from(atob(midi), (c) => c.charCodeAt(0));
    return parseLesson(meta, bytes, refOf(meta.tuning));
  } catch {
    return null;
  }
}

async function start() {
  renderStreak();
  renderHud();
  setReady(false);
  if (preview) { app.dataset.preview = ''; $('previewbar').hidden = false; $('repbtn').hidden = true; }
  else {
    let ok = false;
    try { ok = storageOK(store); } catch { /* ok stays false */ }
    if (!ok) toast(t('Votre progrès ne peut pas être enregistré sur cet appareil. Le navigateur bloque le stockage.'), 5000);
  }
  const slow = slowLoad();
  try {
    // The reference tuning valiha-16 is needed. Another one that does not load only leaves out its lessons.
    const [list, p] = await Promise.all([
      Promise.all(TUNINGS.map((id) => (id === TUNING ? loadTuning(BASE, id) : loadTuning(BASE, id).catch(() => null)))),
      preview ? [] : loadPath(BASE),
    ]);
    for (const x of list) if (x) refs.set(x.id, x);
    path = p;
  } catch {
    clearTimeout(slow);
    showState('start', () => location.reload());
    return;
  }
  clearTimeout(slow);
  applyInstrument(false);
  bindPointer($('ring'), () => tuning, press, { pairs: () => (coarse.matches || settings.chromatic) && !tuneOn(), onPair: pressPair });
  setTourDemo(() => ring.demo());
  // A string key gives a string index; a finger key gives { hand, finger } (setKeys).
  bindKeys(codes, (k) => (typeof k === 'number' ? press(k) : pressFinger(k)), () => (tapping ? tap() : togglePlay())); // Space is a tap during a session of taps.

  const midi = createMidi(tuning, press, midiState, { octave: () => settings.midiOctave });
  $('midi').onclick = () => { if (!disabled($('midi'))) midi.connect(); };

  if (preview) {
    raw = readPreview();
    if (raw) { meta[raw.id] = raw; fitLesson(true); showLesson(); } else showState('preview');
  } else {
    // The lesson.json of each lesson of the path, for the cabinet and the repertoire. A missing file only costs its line.
    await Promise.all(path.map((id) => fetch(`${BASE}/lessons/${id}/lesson.json`)
      .then((r) => r.json()).then((m) => { meta[id] = m; }).catch(() => {})));
    readMine();
    freePlay(); // The learner chooses a lesson: none opens by itself.
  }
  if (lesson) $('play').focus({ preventScroll: true }); // No jump to the transport on a phone.
  requestAnimationFrame(frame);
  if (!preview) await takeLink(); // A share link of a disc: its dialog comes before the guided tour.
  if (!preview && !tourSeen(store)) startTour({ phone: phone.matches });
}

const MIDI = {
  unsupported: [t('MIDI non disponible'), t('Ce navigateur ne prend pas en charge le Web MIDI. Utilisez Chrome ou Edge.')],
  idle: [t('Connecter un clavier MIDI'), t("Demander l'accès au clavier MIDI")],
  denied: [t('Accès MIDI refusé'), t('Accès MIDI refusé. Autorisez-le dans les réglages du site, puis cliquez à nouveau.')],
  none: [t('Aucun clavier MIDI'), t('Aucun clavier MIDI détecté. Branchez un clavier, puis cliquez à nouveau.')],
  connected: [t('Clavier MIDI'), ''],
};
function midiState(state, names) {
  if (state === 'outside') {
    if (!outsideShown) toast(t("Ces touches ne correspondent à aucune corde. Changez l'octave dans les réglages."), 5000);
    outsideShown = true;
    return;
  }
  const b = $('midi'), [text, tip] = MIDI[state], connected = state === 'connected';
  const label = connected ? t('Clavier MIDI : {names}', { names }) : tip;
  $('miditxt').textContent = text;
  b.querySelector('.dot').hidden = !connected;
  b.title = label;
  b.setAttribute('aria-label', label);
  if (state === 'unsupported') b.setAttribute('aria-disabled', 'true');
  if (state === 'denied') toast(t('Accès MIDI refusé. Autorisez-le dans les réglages du site, puis réessayez.'), 5000);
  else if (state === 'none') toast(midiPrev === 'connected' ? t('Clavier MIDI débranché.') : t('Aucun clavier MIDI détecté. Branchez un clavier, puis réessayez.'), 5000);
  else if (connected && midiPrev !== 'connected') toast(t('Clavier connecté : {names}.', { names }));
  midiPrev = state;
  showInputs();
}

/* ---------- Play on the microphone ---------- */
// The microphone hears the real valiha (hear.js). A string heard goes to press() with its song time and no app sound.
// Out of a run (pause, no lesson) it only lights: the learner checks that the app hears each string.
// micState: 'off', 'wait' (the browser asks for the microphone) or 'on'.
let mic = null, micRun = 0, micState = 'off', micResume = false, hearing = null, hearBase = 0, clock = null, micLevel = 0;
let frameAt = { perf: 0, song: 0 }; // The song time of the last frame, and its performance.now() in ms.
let micCalib = null; // During a microphone calibration: gets the performance.now() of each attack, and nothing else runs.
let sounds = []; // App sounds: { at: performance.now() of the start, strings: the strings that it looks like, null for all }.
const MIC_OFF = micProblem(true); // Why this browser cannot play on the microphone, or ''.
const levelDots = document.querySelectorAll('#micbtn .dot, #inputbtn .dot');

function setMic(state) {
  micState = state;
  // The source of a take follows the microphone: it starts during a take of the app sound, the take starts again on
  // the microphone (micRec); it stops during a take of the microphone, the take ends.
  if (rec?.source === 'app' && state === 'on') micRec();
  else if (rec?.source === 'mic' && state === 'off') stopRec();
  const b = $('micbtn'), label = state === 'on' ? t('Micro actif') : t('Jouer au micro');
  b.setAttribute('aria-pressed', state !== 'off');
  $('mictxt').textContent = label;
  b.title = MIC_OFF || label;
  b.setAttribute('aria-label', MIC_OFF || label);
  if (state !== 'on') { micLevel = 0; for (const d of levelDots) d.style.opacity = ''; }
  showInputs();
  showKeep();
}
// Phone: one header button "Entrée" for the microphone and the MIDI keyboard, as the header has no room for both.
// Its dot shows when one of them is on.
function showInputs() {
  const on = [micState === 'on' && t('micro actif'), midiPrev === 'connected' && t('clavier MIDI connecté')].filter(Boolean);
  const b = $('inputbtn'), label = on.length ? t('Entrée : {list}', { list: on.join(', ') }) : t('Entrée : micro ou clavier MIDI');
  b.title = label;
  b.setAttribute('aria-label', label);
  b.querySelector('.dot').hidden = !on.length;
  $('micbtn').querySelector('.dot').hidden = micState !== 'on';
}

// Call in a user gesture: the microphone starts in it. Resolves with the reason when it cannot start, else ''.
// quiet: no toast for the reason (the caller shows it).
async function startMicPlay(quiet = false) {
  if (MIC_OFF) { if (!quiet) toast(MIC_OFF, 5000); return MIC_OFF; }
  if (micState !== 'off') return '';
  const run = ++micRun;
  setMic('wait');
  try {
    const m = await openMic({ onSamples: (block, first) => { if (run === micRun && mic) onSamples(block, first); } });
    if (run !== micRun) { m.close(); return ''; } // Stopped during the request.
    mic = m;
    hearing = clock = null;
    kept = preview ? null : createKeep(m.sampleRate);
    setMic('on');
  } catch (e) {
    if (run !== micRun) return '';
    setMic('off');
    if (!quiet) toast(e.message, 5000);
    return e.message;
  }
  return '';
}
function stopMicPlay() {
  micRun++;
  mic?.close();
  mic = hearing = clock = kept = null;
  setMic('off');
}
const toggleMic = () => (micState === 'off' ? startMicPlay() : stopMicPlay());

/* ---------- Keep what I just played ---------- */
// While the microphone is on, `kept` (keep.js) holds its last KEEP_S seconds and the strings heard in free play
// (no lesson playing, no count-in). From MIN_NOTES strings the button "Garder ce que je viens de jouer" shows: it turns
// them into a studio draft (Mes disques), and the sound into a take (takes.js). Nothing goes on the disk before.
let kept = null;
const keepBtns = document.querySelectorAll('.keepbtn');
function showKeep() {
  const off = !kept || kept.notes.length < MIN_NOTES;
  if (keepBtns[0].hidden === off) return;
  if (off && [...keepBtns].includes(document.activeElement)) $('play').focus({ preventScroll: true });
  for (const b of keepBtns) b.hidden = off;
}
async function keepPlay() {
  if (!kept || kept.notes.length < MIN_NOTES) return;
  const s = loadStore(store), { samples, startBeat } = kept.clip();
  const d = freeDraft(keepNotes(kept.notes), s.drafts, new Date(), refOf(keyRef()).id);
  if (!saveStore({ ...s, drafts: [...s.drafts, d] }, store)) {
    toast(t("Le jeu n'a pas pu être gardé : l'espace de stockage est plein ou bloqué."), 5000);
    return;
  }
  kept.clear();
  showKeep();
  readMine();
  renderPath();
  try {
    const wav = new Blob([encodeWav(cleanSound(samples, RATE), RATE)], { type: 'audio/wav' });
    await putTake(d.uid, { wav, startBeat, bpm: d.bpm });
    toast(t('Gardé dans Mes disques.'));
  } catch {
    toast(t("Gardé dans Mes disques, sans le son : ce navigateur n'a pas pu l'enregistrer."), 5000);
  }
}
for (const b of keepBtns) b.onclick = keepPlay;

/* ---------- Enregistrer: record what I play ---------- */
// The button of the floor (or Maj+R) records the sound and the strings played, with a clock. The source is fixed at
// the start: the microphone when it is on (its blocks after the gain, onSamples), else the sound of the app
// (audio.capture: the valiha, not the metronome). At the stop, the dialog of the take opens (openTake).
// rec: { state: 'count' | 'on', source: 'mic' | 'app', rate, first: stream index of the first sample (null before the
// first block), perf0: the performance.now() time of the first sample, blocks: [Int16Array], length: samples, events:
// [{ string, ms, velocity, by: 'player' | 'app' }] (strings of the valiha of the learner; 'app': a note of listen mode),
// view: the journal of the screen (recView), frames: [performance.now(), song time, ...] of each frame, notes, waitKey,
// grades, song: the last journal values (recFrame), date, lesson: { id, title, artist } of a lesson that played during the take
// (also in listen mode), scored and listened: it played out of and in listen mode, timer, stop }.
const REC_LABEL = t('Enregistrer (Maj+R)'), REC_STOP = t("Arrêter l'enregistrement (Maj+R)");
const MIN_TAKE = 0.5; // s. A shorter take opens nothing.
let rec = null, recLater = null; // recLater: a take that stopped while the page was hidden; it opens when it comes back.
function showRec() {
  const b = $('rec'), c = $('recclock');
  b.setAttribute('aria-pressed', Boolean(rec));
  setIcon(b, rec ? 'stop' : 'rec');
  setDisabled(b, tuneOn() && !rec, TUNING_ON, rec ? REC_STOP : REC_LABEL);
  c.hidden = !rec;
  c.toggleAttribute('data-on', rec?.state === 'on');
}
function toggleRec() {
  if (rec) stopRec();
  else if (!tuneOn()) startRec();
}
function startRec() {
  const source = micState !== 'off' ? 'mic' : 'app';
  if (source === 'app') {
    unlock(); // The click is the user gesture.
    if (!audio.on) {
      $('sound').click();
      toast(t("Son de la valiha activé pour l'enregistrement."));
    }
  }
  rec = newRec(source);
  showRec();
  if (settings.recCount) countRec(3); else beginRec();
}
const newRec = (source) => ({ state: 'count', source, rate: 0, first: null, perf0: null, blocks: [], length: 0, events: [], view: [],
  frames: [], notes: null, waitKey: null, grades: new Map(), song: null, lesson: null, timer: 0, stop: null });
// The learner turns the microphone on during a take of the app sound: the learner now plays the real valiha. In the
// count-in, the take only changes its source. Else what the app captured goes and the take starts again on the microphone.
function micRec() {
  if (rec.state === 'count') { rec.source = 'mic'; return; }
  rec.stop?.(); // A capture still starting stops in beginRec (rec !== r).
  rec = newRec('mic');
  beginRec();
  toast(t("L'enregistrement recommence au micro."));
}
// The count-in of a take (setting recCount): 3, 2, 1, one second apart, a click on each (accent on 1), the number at the
// place of the count-in of the lessons and in the clock. Nothing is captured.
function countRec(n) {
  if (!n) { showCount(0); beginRec(); return; }
  audio.click(n === 1);
  showCount(n);
  $('recclock').textContent = n;
  rec.timer = setTimeout(() => countRec(n - 1), 1000);
}
async function beginRec() {
  const r = rec;
  r.state = 'on';
  r.date = new Date();
  if (lastGuide) recView('guide', lastGuide); // The guide on the screen at the start.
  $('recclock').textContent = clockText(0);
  showRec();
  if (r.source === 'mic') return; // onSamples gives the blocks.
  try {
    r.stop = await audio.capture((block, first) => recBlock(r, block, first, audio.sampleRate));
  } catch {
    if (rec === r) { rec = null; showRec(); }
    toast(t("Ce navigateur ne permet pas d'enregistrer. Utilisez un navigateur récent."), 5000);
    return;
  }
  if (rec !== r) r.stop(); // Stopped during the start.
}
// One block of the take: Int16 (half the memory of Float32), the clock, the stop at MAX_S.
function recBlock(r, block, first, rate) {
  if (rec !== r) return;
  r.rate ||= rate;
  if (r.first === null) {
    r.first = first;
    r.perf0 = r.source === 'mic' ? micPerf(first, rate, clock) : performance.now() - (audio.now - first / rate) * 1000;
  }
  r.blocks.push(Int16Array.from(block, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)));
  r.length += block.length;
  const c = $('recclock'), text = clockText(r.length / r.rate);
  if (c.textContent !== text) c.textContent = text;
  if (r.length >= MAX_S * r.rate) {
    stopRec();
    toast(t('Enregistrement arrêté : 10 minutes au plus.'), 5000);
  }
}
// String i is played: its time from the first sample of the take. Each source uses the clock of its own samples, so
// that the note falls on its sound in the take. Microphone: `real` of a string heard is the time of its attack sample
// (micPerf), and the first sample takes the same clock: the difference is exact to the sample. Sound of the app: the
// pluck starts at the audio time `now`, the time of the samples of audio.capture; performance.now() would add the
// unknown offset between the two clocks.
function recNote(i, velocity, real, by = 'player') {
  const r = rec;
  if (r.first === null) return; // No sample yet: the string is before the take.
  const ms = r.source === 'mic' ? real - micPerf(r.first, r.rate, clock) : (audio.now - r.first / r.rate) * 1000;
  // ponytail: a string heard in the last 0.25 s of a take (HEAR_DELAY) comes after the stop and is lost.
  if (ms >= 0) r.events.push({ string: i, ms, velocity, by });
}
// The journal of the screen during a take, for the video (recvideo.js): [performance.now(), kind, args]. kind: a call
// of the ring ('light', 'wrong', 'guide', 'finger', 'mark'), 'bump' (the membrane and the pulse of the note name),
// 'notes' ([the notes drawn, the beat]), 'waiting' ([note ids]), 'grade' ([note id, grade]), 'lyrics' ([the aligned
// lyrics, the notes of the lesson]). The time is the time of the
// sound: viewAt (the attack of a string heard on the microphone), else now minus recLag.
let viewAt = null, lastGuide = null;
// Listen mode shows each note when the speakers give it; the sound of the app is in the take when it plays.
const recLag = () => (listen && rec.source === 'app' ? audio.latency * 1000 : 0);
function recView(kind, args) {
  if (rec?.state === 'on') rec.view.push([viewAt ?? performance.now() - recLag(), kind, args]);
}
// The ring of the screen, whose calls go to the journal of a take. guide returns false when nothing changed.
function journaled(o) {
  for (const k of ['light', 'wrong', 'guide', 'finger', 'mark']) {
    const f = o[k];
    o[k] = (...a) => {
      const r = f(...a);
      if (r === false) return r;
      if (k === 'guide') lastGuide = a;
      recView(k, a);
      return r;
    };
  }
  return o;
}
// Each frame of a take: the song time drawn, and the notes, the held notes and the grades when they change (grades of
// the notes that the radial lanes can draw: 1.5 s before the song time to FALL after it). A grade of before the take
// gets an old time: the video shows no effect for it.
function recFrame(at, waiting) {
  const r = rec, now = performance.now() - recLag(), graded = r.frames.length ? now : now - 1e4;
  r.frames.push(now, at);
  if (r.notes !== drawn) { r.notes = drawn; r.view.push([now, 'notes', [drawn, lesson.beat]]); }
  if (r.song !== lesson) { r.song = lesson; r.view.push([now, 'lyrics', [lesson.lyrics ?? [], lesson.notes]]); }
  const key = [...waiting].join();
  if (key !== r.waitKey) { r.waitKey = key; r.view.push([now, 'waiting', [...waiting]]); }
  for (const n of drawn) {
    if (n.time > at + FALL) break;
    if (n.ghost || n.time < at - 2) continue;
    const g = shownGrade(n.id);
    if ((r.grades.get(n.id) ?? null) !== g) { r.grades.set(n.id, g); r.view.push([graded, 'grade', [n.id, g]]); }
  }
}
// later: the page is hidden, the dialog opens when it comes back. A count-in stops with no take.
function stopRec(later = false) {
  const r = rec;
  if (!r) return;
  rec = null;
  clearTimeout(r.timer);
  if (r.state === 'count') showCount(0);
  r.stop?.();
  showRec();
  if (r.state === 'count') return;
  if (!r.rate || r.length < MIN_TAKE * r.rate) { toast(t('Prise trop courte.')); return; }
  let samples = new Int16Array(r.length);
  r.blocks.reduce((at, b) => { samples.set(b, at); return at + b.length; }, 0);
  // A quiet take with noise: see cleanSound. ponytail: on the main thread, about 0.6 s per minute of take; move it
  // to a Worker if a long take freezes the page at the stop.
  if (r.source === 'mic') samples = cleanSound(samples, r.rate);
  // The lesson of the take: its accuracy when notes were judged, else "écoute de la leçon" after listen mode. With
  // neither the line would say the title again (the field Titre has it): no line.
  const s = r.scored && lesson?.id === r.lesson.id ? scorer.stats() : null, acc = s?.judged ? s.accuracy : null;
  const listened = Boolean(r.listened) && acc === null;
  const line = acc !== null ? t('{title} : précision {acc}', { title: r.lesson.title, acc: pct(acc) })
    : listened ? t('{title} : écoute de la leçon', { title: r.lesson.title }) : '';
  // The journal in ms of the take. ponytail: one offset for the whole take; the audio clock may drift some ms in 10 min.
  for (const e of r.view) e[0] -= r.perf0;
  for (let j = 0; j < r.frames.length; j += 2) r.frames[j] -= r.perf0;
  // The default title: the lesson, and its artist when it has one ("Frère Jacques, Traditionnel").
  const title = r.lesson ? [r.lesson.title, r.lesson.artist].filter(Boolean).join(', ') : keepTitle(r.date);
  const tk = { samples, rate: r.rate, events: r.events, date: r.date, line: line || '', title,
    view: { entries: r.view, frames: r.frames }, options: videoOptions(settings, { dark: dark.matches, acc, listened }), ...trimBounds(samples, r.rate) };
  if (later) recLater = tk; else openTake(tk);
}
on('rec', toggleRec);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopRec(true); return; }
  const tk = recLater;
  recLater = null;
  if (tk) openTake(tk);
});
showRec();

/* ---------- The dialog of a take ---------- */
// The title, the lesson of the take, the waveform with two trim handles (keyboard: two range inputs over it), "Écouter"
// for the trimmed part, then "Partager", "Télécharger", "Garder" (a draft of Mes disques with the sound, as
// "Garder ce que je viens de jouer") and "Supprimer". Closing the dialog (Escape, the cross) deletes the take too; the
// toast gives "Annuler", which opens it again with the same trim. take: { samples (Int16Array), rate, events, date,
// line, title, from, to (samples), kept, peaks, video, card }. takeAudio: the trimmed part that plays.
// Tabs "Son" and "Vidéo": Partager and Télécharger act on the file of the tab (renderRecActions).
const TRIM = 12; // px. Width of the thumbs of the trim handles (settings.css): the time axis goes between their centres.
let take = null, takeAudio = null;
const takeMs = (tk) => [(tk.from / tk.rate) * 1000, (tk.to / tk.rate) * 1000];
const takeWav = (tk) => encodeWav(tk.samples.subarray(tk.from, tk.to), tk.rate);
const takeName = () => $('rectitle').value.trim();
const wavFile = (tk) => new File([takeWav(tk)], fileName(takeName(), tk.date, 'wav'), { type: 'audio/wav' });
const canShare = (files) => Boolean(navigator.canShare?.({ files }));
// Tab "Vidéo" (recvideo.js): take.video { url, file } once made. With no video format the tab is "Image": take.card,
// the PNG share card, made when the tab shows. making: the AbortController of the video being made. A change of the
// trim or of the title drops the video and the card.
const VIDEO = videoFormat();
let recTab = 'audio', making = null;
if (!VIDEO) {
  $('rectab-video').textContent = t('Image');
  $('recvideo').toggleAttribute('data-image', true);
}
// recTab: 'audio' | 'video' | 'content' | 'texts'. Partager and Télécharger give the WAV on "Son", else the video.
const pickRecTab = bindTabs($('rectabs'), (tab) => {
  recTab = tab.id.slice('rectab-'.length);
  for (const x of tab.parentElement.children) $(x.getAttribute('aria-controls')).hidden = x !== tab;
  if (take) renderVideo();
});
// The scene of the video (recvideo.js): the events and the journal in the trim, in ms from its start, on the strings of
// the valiha of the learner, the samples of the trim, and the options of the take with the title of the field.
function takeScene(tk) {
  const [from, to] = takeMs(tk);
  const events = tk.events.filter((e) => e.ms >= from && e.ms < to && e.string < tuning.strings.length).map((e) => ({ ...e, ms: e.ms - from }));
  return { events, view: sliceJournal(tk.view, from, to), samples: tk.samples.subarray(tk.from, tk.to), rate: tk.rate, tuning,
    durationS: (tk.to - tk.from) / tk.rate, options: { ...tk.options, title: takeName() } };
}
function dropVideo() {
  making?.abort();
  making = null;
  const v = $('recmovie');
  v.pause();
  v.removeAttribute('src');
  v.load();
  if (!take) return;
  if (take.video) URL.revokeObjectURL(take.video.url);
  take.video = take.card = null;
}
function renderVideo() {
  const tk = take, v = tk.video, movie = $('recmovie');
  if (v && movie.getAttribute('src') !== v.url) movie.src = v.url;
  movie.hidden = !v;
  $('recposter').hidden = Boolean(v);
  $('recmake').hidden = Boolean(making);
  $('recmake').textContent = v ? t('Recréer') : t('Créer la vidéo');
  for (const id of ['recprog', 'recprogtext', 'recstop']) $(id).hidden = !making;
  renderRecActions();
  if (recTab !== 'audio' && !v && !making && !tk.card) drawCard(tk); // Also on "Contenu" and "Textes": the card for Partager.
}
// The preview of the video, or the share card with no video format. Only the last call shows its card, 0.15 s after
// the last change (a title typed in the field), and not over a video being made.
async function drawCard(tk) {
  const n = (drawCard.n = (drawCard.n ?? 0) + 1);
  await new Promise((resolve) => setTimeout(resolve, 150));
  if (n !== drawCard.n || take !== tk) return;
  const o = { canvas: document.createElement('canvas'), ...takeScene(tk) };
  const blob = await (VIDEO ? drawPoster(o) : makePoster(o)).then((b) => b ?? true, () => null);
  if (!blob || n !== drawCard.n || take !== tk || making) return;
  const c = $('recposter');
  [c.width, c.height] = [o.canvas.width, o.canvas.height];
  c.getContext('2d').drawImage(o.canvas, 0, 0);
  if (VIDEO) return;
  tk.card = new File([blob], fileName(o.options.title, tk.date, 'png'), { type: 'image/png' });
  renderRecActions();
}
// Partager and Télécharger: the WAV (tab "Son"), the video, or the card (shared with the WAV when the browser can).
function renderRecActions() {
  const tk = take, wav = new File([], 'valiha.wav', { type: 'audio/wav' });
  const file = recTab === 'audio' ? wav : VIDEO ? tk.video?.file : tk.card;
  const share = recTab === 'audio' || VIDEO ? file && canShare([file]) : file && (canShare([wav, file]) || canShare([file]));
  const none = VIDEO ? t("Créez d'abord la vidéo.") : t("L'image est en cours de création.");
  setDisabled($('recdown'), !file, none, '');
  setDisabled($('recshare'), !share, file ? t('Ce navigateur ne sait pas partager un fichier. Utilisez Télécharger.') : none, '');
}
const recFile = () => (recTab === 'audio' ? wavFile(take) : VIDEO ? take.video.file : take.card);
function openTake(tk) {
  if (playing) setPlaying(false); // The sound of the take only.
  take = tk;
  tk.kept = false;
  const dur = tk.samples.length / tk.rate;
  $('recdlgtitle').textContent = takeTitle(tk.date);
  $('rectitle').value = tk.title;
  // "Paroles": only for a take of a lesson with lyrics (an old take has no 'lyrics' entry).
  $('reclyrics').hidden = !tk.view.entries.some(([, k, a]) => k === 'lyrics' && a[0].length);
  showRecOptions(tk.options);
  $('reclesson').hidden = !tk.line;
  $('reclesson').textContent = $('reclesson').title = tk.line;
  for (const [id, at] of [['recfrom', tk.from], ['recto', tk.to]]) {
    $(id).max = dur;
    $(id).value = at / tk.rate;
    $(id).setAttribute('aria-valuetext', clockText(at / tk.rate));
  }
  $('recdlg').showModal();
  pickRecTab($('rectab-audio'));
  renderTake();
}
function renderTake() {
  const none = !takeNotes(take.events, ...takeMs(take)).notes.length;
  $('reclen').textContent = clockText((take.to - take.from) / take.rate);
  setDisabled($('reckeep'), preview || none, preview ? t("Les prises ne sont pas gardées dans l'aperçu.")
    : t('Aucune note jouée dans cette prise.'), t('Garder dans Mes disques'));
  drawTake();
  renderVideo();
}
// The waveform: the peak of each column, in --fg; the parts out of the trim under a veil of --surface-2; the playhead in
// --bamboo. Colours of the dialog, read at each draw (light or dark theme).
function drawTake() {
  const tk = take, cv = $('recwave'), w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (!tk || !w) return;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d'), cs = getComputedStyle($('recdlg')), col = (k) => cs.getPropertyValue(`--${k}`).trim();
  const cols = Math.max(1, Math.round(w - TRIM)), n = tk.samples.length, x = (i) => TRIM / 2 + (i / n) * (w - TRIM);
  if (tk.peaks?.length !== cols) {
    tk.peaks = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      let m = 0;
      for (let k = Math.floor((c * n) / cols), e = Math.floor(((c + 1) * n) / cols); k < e; k++) m = Math.max(m, Math.abs(tk.samples[k]));
      tk.peaks[c] = m / 32768;
    }
  }
  g.scale(dpr, dpr);
  g.fillStyle = col('fg');
  tk.peaks.forEach((p, c) => { const a = Math.max(0.5, p * (h / 2 - 4)); g.fillRect(TRIM / 2 + c, h / 2 - a, 1, 2 * a); });
  g.fillStyle = col('surface-2');
  g.globalAlpha = 0.7;
  g.fillRect(0, 0, x(tk.from), h);
  g.fillRect(x(tk.to), 0, w - x(tk.to), h);
  g.globalAlpha = 1;
  if (takeAudio) {
    g.fillStyle = col('bamboo');
    g.fillRect(x(Math.min(tk.to, tk.from + takeAudio.currentTime * tk.rate)) - 1, 0, 2, h);
  }
}
function toggleTakeAudio() {
  if (takeAudio) { stopTakeAudio(); return; }
  stopDiskAudio();
  const a = new Audio(URL.createObjectURL(new Blob([takeWav(take)], { type: 'audio/wav' }))), end = () => { if (takeAudio === a) stopTakeAudio(); };
  takeAudio = a;
  a.onended = a.onerror = end;
  a.play().catch(end);
  setIcon($('recplay'), 'pause', t('Pause'));
  const tick = () => { if (takeAudio !== a) return; drawTake(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function stopTakeAudio() {
  if (!takeAudio) return;
  takeAudio.pause();
  URL.revokeObjectURL(takeAudio.src);
  takeAudio = null;
  setIcon($('recplay'), 'play', t('Écouter'));
  drawTake();
}
// A trim handle: the take keeps 0.1 s at least, and the part that plays stops.
for (const id of ['recfrom', 'recto']) {
  $(id).addEventListener('input', (e) => {
    const tk = take, gap = Math.round(0.1 * tk.rate), v = Math.round(Number(e.target.value) * tk.rate);
    if (id === 'recfrom') tk.from = Math.max(0, Math.min(v, tk.to - gap)); else tk.to = Math.min(tk.samples.length, Math.max(v, tk.from + gap));
    const at = (id === 'recfrom' ? tk.from : tk.to) / tk.rate;
    if (Math.abs(Number(e.target.value) - at) > 1e-3) e.target.value = at;
    e.target.setAttribute('aria-valuetext', clockText(at));
    stopTakeAudio();
    dropVideo();
    renderTake();
  });
}
on('recplay', toggleTakeAudio);
$('rectitle').addEventListener('input', () => { dropVideo(); renderVideo(); });
// The options of the video, tabs "Contenu" and "Textes": each control named rv-<key> shows take.options[key]. The
// field "Sous-titre" shows the default subtitle (videoWords) until the learner writes in it.
const recOpts = [...$('recdlg').querySelectorAll('[name^="rv-"]')];
function showRecOptions(o) {
  for (const c of recOpts) {
    const k = c.name.slice(3);
    if (c.type === 'checkbox') c.checked = o[k];
    else if (c.type === 'radio') c.checked = c.value === o[k];
    else c.value = k === 'subtitle' ? videoWords(o).subtitle : o[k];
  }
}
// A change: the take uses it, the device keeps it (not the subtitle: one take only), the video goes, the preview
// comes again. A new language changes a default subtitle with it.
$('recdlg').addEventListener('input', (e) => {
  const c = e.target, k = c.name?.startsWith('rv-') ? c.name.slice(3) : '';
  if (!k || !take) return;
  const v = c.type === 'checkbox' ? c.checked : c.value;
  take.options[k] = v;
  if (k !== 'subtitle') {
    settings = { ...settings, video: { ...settings.video, [k]: v } };
    saveSettings(settings, store);
  }
  if (k === 'lang' && take.options.subtitle === null) $('recsub').value = videoWords(take.options).subtitle;
  dropVideo();
  renderVideo();
});
// The video in real time, drawn on the preview. "Arrêter", a new trim or title, or the close stops it (making.abort).
on('recmake', async () => {
  const tk = take, ac = new AbortController();
  dropVideo();
  making = ac;
  const scene = takeScene(tk), total = clockText(scene.durationS);
  const progress = (f) => {
    $('recprog').value = f;
    $('recprogtext').textContent = `${clockText(f * scene.durationS)} / ${total}`;
  };
  progress(0);
  renderVideo();
  try {
    const blob = await makeVideo({ canvas: $('recposter'), wav: new Blob([takeWav(tk)], { type: 'audio/wav' }), ...scene, onProgress: progress, signal: ac.signal });
    if (making !== ac) return;
    tk.video = { url: URL.createObjectURL(blob), file: new File([blob], fileName(scene.options.title, tk.date, VIDEO.ext), { type: VIDEO.mime.split(';')[0] }) };
  } catch (e) {
    if (e.name !== 'AbortError') toast(t("La vidéo n'a pas pu être créée. Partagez le son."), 5000);
  } finally {
    if (making === ac) making = null;
    if (take === tk) renderVideo();
  }
});
on('recstop', () => making?.abort());
// The system share sheet with the file of the tab. It runs in the click: no await before navigator.share.
on('recshare', async () => {
  const card = recTab !== 'audio' && !VIDEO, wav = card ? wavFile(take) : null;
  const files = card ? (canShare([wav, take.card]) ? [wav, take.card] : [take.card]) : [recFile()];
  try {
    await navigator.share({ files, title: takeName() || takeTitle(take.date) });
  } catch (e) {
    if (e.name !== 'AbortError') toast(t("Le fichier n'a pas pu être partagé. Utilisez Télécharger."), 5000);
  }
});
on('recdown', () => {
  const file = recFile(), url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
// "Garder": as keepPlay. The strings go on the reference tuning of the key of the valiha of the learner.
on('reckeep', async () => {
  const tk = take, s = loadStore(store), ref = refOf(keyRef());
  const events = tk.events.filter((e) => e.string < tuning.strings.length).map((e) => ({ ...e, string: refString(tuning, ref, e.string) }));
  const { notes, startBeat } = takeNotes(events, ...takeMs(tk));
  const d = { ...freeDraft(notes, s.drafts, tk.date, ref.id), title: takeName() || keepTitle(tk.date), ...(tk.line && { source: tk.line }) };
  if (!saveStore({ ...s, drafts: [...s.drafts, d] }, store)) {
    toast(t("Le jeu n'a pas pu être gardé : l'espace de stockage est plein ou bloqué."), 5000);
    return;
  }
  tk.kept = true;
  $('recdlg').close();
  readMine();
  renderPath();
  try {
    await putTake(d.uid, { wav: new Blob([takeWav(tk)], { type: 'audio/wav' }), startBeat, bpm: d.bpm });
    toast(t('Gardé dans Mes disques.'));
  } catch {
    toast(t("Gardé dans Mes disques, sans le son : ce navigateur n'a pas pu l'enregistrer."), 5000);
  }
});
// Closing the dialog of a take that is not kept deletes the take: the dialog of the app asks first ("Supprimer", the
// cross, Escape). After "Garder" the dialog closes at once.
async function closeTake() {
  if (take && !take.kept && !(await ask({ title: t('Supprimer la prise ?'),
    text: t("Elle n'est pas gardée dans Mes disques. Ce que vous n'avez ni téléchargé ni partagé sera perdu."), ok: t('Supprimer') }))) return;
  $('recdlg').close();
}
on('recdel', closeTake);
$('recx').onclick = closeTake;
$('recdlg').addEventListener('cancel', (e) => { e.preventDefault(); closeTake(); });
$('recdlg').addEventListener('close', () => {
  stopTakeAudio();
  dropVideo();
  const tk = take;
  take = null;
  if (tk && !tk.kept) toast(t('Prise supprimée.'));
});
addEventListener('resize', drawTake);
dark.addEventListener('change', drawTake);

// The listen function of runCalibration (calibrate.js), for the settings. Call in a user gesture. It starts the
// microphone when it is off, and the stop function stops it only then.
async function listenMic(onAttack) {
  const own = micState === 'off';
  const why = own ? await startMicPlay(true) : '';
  if (why) throw new Error(why);
  micCalib = onAttack;
  return () => {
    micCalib = null;
    if (own) stopMicPlay();
  };
}

// One block of the microphone (1024 samples, no gap): gain, level, clock, then the strings heard.
function onSamples(block, first) {
  const now = performance.now(), sr = mic.sampleRate;
  let sum = 0;
  for (let j = 0; j < block.length; j++) { block[j] *= settings.micGain; sum += block[j] * block[j]; }
  // performance.now() at audio time 0, from the block that came to the main thread with the shortest delay.
  // ponytail: it may rise by 0.01 ms per block (about 0.5 ms/s), so that a drift of the two clocks does not stay hidden.
  const off = now - ((first + block.length) / sr) * 1000;
  clock = { audio: 0, perf: clock ? Math.min(off, clock.perf + 0.01) : off };
  if (tapping) tapSamples(block, first, sr, clock);
  if (kept) { kept.push(block, first); showKeep(); }
  if (rec?.state === 'on' && rec.source === 'mic') recBlock(rec, block, first, sr);
  if (!reduce) { // Reduced motion: a still dot, and the text "Micro actif" says it.
    const db = 20 * Math.log10(Math.sqrt(sum / block.length) + 1e-9);
    micLevel = Math.max(Math.min(1, Math.max(0, (db + 60) / 45)), micLevel * 0.85);
    for (const d of levelDots) d.style.opacity = (0.15 + 0.85 * micLevel).toFixed(2);
  }
  membrane?.samples(block, sr); // Before the strings heard, so that a new bump measures this block.
  // A new hearing when the setting membraneGain changes: it sets the level of the weak events.
  if (hearing?.gain !== settings.membraneGain) {
    hearing = createHearing({ sampleRate: sr, pitches: tuning.strings.map((s) => s.pitch), weak: WEAK / settings.membraneGain });
    hearing.gain = settings.membraneGain;
    hearBase = first; // Times of hear.js count from this sample.
  }
  for (const e of hearing.push(block)) heard(e.string, e.strength, hearBase + Math.round(e.time * sr), e.weak);
}

// String `string` heard on the microphone, strength 0 to 1, its attack at sample `index` of the stream.
// weak: heard under the level of a note (hear.js): the membrane shows it, the score does not take it.
function heard(string, strength, index, weak = false) {
  if (tapping) return; // Taper le tempo: a string heard is a tap only.
  const at = micPerf(index, mic.sampleRate, clock);
  if (sounds.some((s) => at >= s.at && at < s.at + APP_SOUND && (!s.strings || s.strings.has(string)))) return;
  if (micCalib) { if (!weak) micCalib(at); return; } // Calibration: no score, no light.
  // Listen mode, "Écouter la prise" or "Écouter" in the dialog of a take: the app plays, the microphone pauses.
  if (tuneOn() || (listen && playing) || diskAudio || takeAudio) return;
  viewAt = at; // A take journals the view of this string at its attack, not when the app knew it.
  try {
    bump(string, strength, true);
    if (weak) { ring.finger(string); return; } // Shown like a played string (membrane, finger), not scored.
    if (kept && !playing) { kept.note(refString(tuning, refOf(keyRef()), string), index); showKeep(); }
    // Wait mode: the score takes the held group at any time. Else the time of the attack on the song clock.
    const rate = playing ? bpm / lesson.bpm : 0;
    press(string, 40 + 87 * strength, wait || !lesson ? songAt : attackSongTime(index, mic.sampleRate, clock, frameAt, rate, settings.micLatencyMs), at);
  } finally {
    viewAt = null;
  }
}

// Every sound of the app goes through pluck or click: the microphone must not take it for the valiha.
// A pluck: each string heard in the next APP_SOUND ms is ignored, and hear.js forgets its onsets in progress.
// A click: only the strings that look like a click are ignored and there is no reset, so that a string played
// on the beat still counts.
const { pluck, click } = audio;
audio.pluck = function (...args) {
  if (this.on && mic) { addSound(performance.now(), null); hearing?.reset(); }
  return pluck.apply(this, args);
};
audio.click = function (accent = false, when = 0) {
  const osc = click.call(this, accent, when);
  if (osc && mic) addSound(performance.now() + Math.max(0, when - this.now) * 1000, clickStrings());
  return osc;
};
const addSound = (at, strings) => { sounds = [...sounds.filter((s) => s.at > at - 2000), { at, strings }]; };
// Strings with one of their harmonics 1 to 4 within 50 cents of a click frequency.
const clickStrings = () => new Set(tuning.strings.filter((s) => CLICK_HZ.some((f) => [1, 2, 3, 4].some((h) => {
  return Math.abs(1200 * Math.log2(f / (h * 440 * 2 ** ((s.pitch - 69) / 12)))) < 50;
}))).map((s) => s.index));

if (MIC_OFF) $('micbtn').setAttribute('aria-disabled', 'true');
setMic('off');
on('micbtn', toggleMic);
bindMenu($('inputmenu'), $('inputbtn'), () => {
  const m = $('inputmenu'), midi = $('midi');
  m.replaceChildren(
    menuItem(m, micState === 'off' ? t('Jouer au micro') : t('Arrêter le micro'), toggleMic, { why: MIC_OFF }),
    menuItem(m, $('miditxt').textContent, () => midi.click(), { why: disabled(midi) ? midi.title : '' }),
  );
});

// The computer keys. Setting keyboard 'strings': one key per string, 8 keys per hand at most (keyMap), the other
// strings have no key. 'valiha': one key per finger (fingerKeys).
function setKeys() {
  keys = keyMap(tuning);
  codes.clear();
  for (const [code, k] of settings.keyboard === 'valiha' ? fingerKeys() : keys.codes) codes.set(code, k);
  fillKeyHelp();
}
// "5, 7 à 9 et 12": string numbers, runs of 3 or more joined with "à".
function numberList(nums) {
  const runs = [];
  for (const k of nums) { const r = runs.at(-1); if (r && k === r[1] + 1) r[1] = k; else runs.push([k, k]); }
  const parts = runs.flatMap(([a, b]) => (b - a > 1 ? [t('{a} à {b}', { a, b })] : b > a ? [`${a}`, `${b}`] : [`${a}`]));
  return parts.length > 1 ? t('{list} et {last}', { list: parts.slice(0, -1).join(', '), last: parts.at(-1) }) : parts[0];
}
async function fillKeyHelp() {
  const valiha = settings.keyboard === 'valiha', keyed = new Set(keys.codes.values());
  const none = valiha ? [] : tuning.strings.filter((s) => !keyed.has(s.index)).map((s) => s.index + 1);
  $('keysnote').hidden = !valiha && !none.length;
  $('keysnote').textContent = valiha ? t('Une touche par doigt, comme sur le vrai valiha. Elle joue la prochaine corde de ce doigt, sinon une de ses cordes ci-dessous. Une touche par corde : Réglages, onglet Valiha, « Clavier ».')
    : none.length > 1 ? t("Les cordes {list} n'ont pas de touche.", { list: numberList(none) })
      : none.length ? t("La corde {n} n'a pas de touche.", { n: none[0] }) : '';
  $('kbdmshift').hidden = !valiha; // M is a finger key: Maj+M is the metronome.
  const printed = await printedKeys([...keys.codes.keys(), ...FINGER_KEYS.left, ...FINGER_KEYS.right, 'KeyB', 'KeyM', 'KeyV', 'KeyT', 'KeyR']);
  const esc = (k) => k.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
  const note = (i) => `${tuning.strings[i].name}<sub>${tuning.strings[i].octave}</sub>`;
  const own = ownFingers(tuning, settings.fingering), letter = (i) => printed.get(FINGER_KEYS[tuning.strings[i].hand][own.get(i) - 1]);
  keyLabel.clear();
  if (valiha) for (const s of tuning.strings) keyLabel.set(s.index, letter(s.index));
  else for (const [code, i] of keys.codes) keyLabel.set(i, printed.get(code));
  for (const hand of ['left', 'right']) {
    const cls = hand === 'left' ? 'lh' : 'rh';
    $(hand === 'left' ? 'keysleft' : 'keysright').innerHTML = valiha
      ? FINGER_KEYS[hand].map((code, k) => `<li><kbd>${esc(printed.get(code))}</kbd><span>${FINGER_NAMES[k][0].toUpperCase()}${FINGER_NAMES[k].slice(1)}</span><span class="${cls}">${
        tuning.strings.filter((s) => s.hand === hand && own.get(s.index) === k + 1).map((s) => note(s.index)).join(' ')}</span></li>`).join('')
      : keys[hand].map(({ code, string }) => `<li><kbd>${esc(printed.get(code))}</kbd><span class="${cls}">${note(string)}</span></li>`).join('');
  }
  const pics = (hand) => new Map(valiha && fine.matches ? FINGER_KEYS[hand].map((code, k) => [k + 1, printed.get(code)]) : []);
  ring.keys({ left: pics('left'), right: pics('right') });
  $('kbdb').textContent = printed.get('KeyB');
  $('kbdm').textContent = printed.get('KeyM');
  $('kbdv').textContent = printed.get('KeyV');
  $('kbdt').textContent = printed.get('KeyT');
  $('kbdr').textContent = printed.get('KeyR');
}

/* ---------- Keyboard shortcuts (the string keys and Space are in bindKeys) ---------- */
// Step through: the next or previous group of notes of the range, played and lit, no scoring.
function step(dir) {
  if (playing) setPlaying(false);
  const n = dir > 0 ? shown.find((x) => x.time > songAt + 1e-3) : shown.findLast((x) => x.time < songAt - 1e-3);
  if (!n) return;
  const group = shown.filter((x) => (dir > 0 ? x.time >= n.time : x.time <= n.time) && Math.abs(x.time - n.time) <= CHORD);
  seek(Math.min(...group.map((x) => x.time)));
  for (const x of group) { audio.pluck(tuning.strings[x.string].pitch); ring.light(x.string); lanes.light(x.string); bump(x.string, TAP); }
}
function chipStep(d) {
  const k = Math.min(lesson.sections.length - 1, Math.max(-1, (typeof sel === 'number' ? sel : -1) + d));
  if (k !== sel) selectRange(k);
}
// Escape closes the top layer first, then stops the count-in or the song, then closes the summary.
function escape() {
  if (app.dataset.drawer === 'open') setDrawer(false);
  else if (helpOpen()) return; // The browser closes the popover.
  else if (tapping) endTap(true);
  else if (playing) setPlaying(false);
  else if (lesson && !$('summary').hidden) closeSummary();
}
// The cross of the summary and Escape: back to the start of the range, no play. The learner plays freely on the ring,
// "Jouer" plays the lesson again.
function closeSummary() {
  rewind();
  $('play').focus();
}
addEventListener('keydown', (e) => {
  if (isTextField(e.target) || e.ctrlKey || e.metaKey || e.altKey || modalOpen()) return;
  if (tuneOn()) { // The tuner: no lesson shortcut. Escape closes the drawer or the help first, then ends the tuner.
    if (e.key === 'Escape' && app.dataset.drawer === 'open') setDrawer(false);
    else if (e.key === 'Escape' && !helpOpen()) closeTuner();
    return;
  }
  if (e.key === 'Escape') { escape(); return; }
  if (e.key === '?') { e.preventDefault(); $('keyhelp').togglePopover(); return; }
  if (e.key === '/' && !preview) { e.preventDefault(); openRep(); return; }
  if (e.code === 'KeyR' && e.shiftKey) { e.preventDefault(); if (!e.repeat) toggleRec(); return; } // Also with no lesson.
  if (!lesson || (codes.has(e.code) && !e.shiftKey)) return; // A string or finger key plays (bindKeys): Maj+M is the metronome.
  const digit = /^Digit(\d)$/.exec(e.code);
  const act = digit ? (+digit[1] <= lesson.sections.length ? () => selectRange(+digit[1] - 1) : null) : {
    ArrowRight: () => (e.shiftKey ? chipStep(1) : step(1)),
    ArrowLeft: () => (e.shiftKey ? chipStep(-1) : step(-1)),
    ArrowUp: () => setBpm(bpm + 4),
    ArrowDown: () => setBpm(bpm - 4),
    Home: rewind,
    KeyB: () => setLoop(!loop),
    KeyM: () => setSetting('metronome', !settings.metronome),
    KeyT: tap,
    KeyV: count > 1 ? () => setVersion((version % count) + 1) : null,
  }[e.code];
  if (!act || (e.repeat && !e.code.startsWith('Arrow'))) return;
  e.preventDefault();
  act();
});

/* ---------- Controls ---------- */
// Arrival of the notes: the eye of the bottom bar opens a menu of 3 modes. The choice is a setting. It changes only the
// view: the lesson, the time and the run go on.
bindMenu($('viewmenu'), $('view'), () => {
  const m = $('viewmenu'), item = (mode, label, hint) => Object.assign(
    menuItem(m, label, () => setSetting('arrival', mode), { checked: settings.arrival === mode }), { title: hint });
  m.replaceChildren(
    item('in', t('Intérieur'), t("Les notes arrivent du centre du cercle, jusqu'à leur corde.")),
    item('out', t('Extérieur'), t("Les notes arrivent de l'extérieur du cercle, jusqu'à leur corde.")),
    item('fall', t('Tombent'), t("Les notes tombent dans les colonnes de la feuille, jusqu'aux chevalets.")));
});
on('play', togglePlay);
on('restart', rewind);
on('loop', () => setLoop(!loop));
on('wait', () => { wait = !wait; $('wait').setAttribute('aria-pressed', wait); });
// One click plays the lesson to listen to it; a second click stops it.
on('listen', () => {
  setListen(!listen);
  if (listen && !playing) togglePlay();
  else if (!listen && playing) setPlaying(false);
});
on('metro', () => setSetting('metronome', !settings.metronome));
$('sound').onclick = (e) => {
  audio.on = !audio.on;
  e.currentTarget.setAttribute('aria-pressed', audio.on);
  setIcon(e.currentTarget, audio.on ? 'vol' : 'mute');
};
holdStep('slower', -4);
holdStep('faster', 4);
$('again').onclick = () => { rewind(); play(); };
on('sumx', closeSummary);
// "Leçon suivante" plays the next lesson at once (count-in first): no click on "Jouer".
on('next', async () => { await openLesson(path[lessonIndex() + 1]); togglePlay(); });

// Overview: a click moves the playhead, a drag of 4 px or more selects a custom range (whole beats),
// a double-click clears the range.
$('map').addEventListener('pointerdown', (e) => {
  if (!lesson || e.button !== 0) return;
  const cv = e.currentTarget, x0 = e.clientX, t0 = overview.timeAt(x0, lesson.duration);
  const snap = (v) => Math.min(lesson.duration, Math.round(v / lesson.beat) * lesson.beat);
  let moved = false;
  cv.setPointerCapture(e.pointerId);
  const move = (m) => {
    if (!moved && Math.abs(m.clientX - x0) < 4) return;
    moved = true;
    const t1 = overview.timeAt(m.clientX, lesson.duration);
    drag = { start: snap(Math.min(t0, t1)), end: snap(Math.max(t0, t1)) };
  };
  const up = (u) => {
    cv.removeEventListener('pointermove', move);
    cv.removeEventListener('pointerup', up);
    cv.removeEventListener('pointercancel', up);
    const r = drag;
    drag = null;
    if (u.type === 'pointercancel') return;
    if (!moved) {
      if (t0 < range.start || t0 >= range.end) selectRange(-1, null, t0);
      else seek(t0);
    } else if (r.end > r.start) selectRange('custom', r);
  };
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
});
$('map').addEventListener('dblclick', () => { if (lesson && sel !== -1) selectRange(-1, null, songAt); });

// Full screen, only where the browser allows it (not on iOS Safari).
if (document.fullscreenEnabled) {
  const buttons = document.querySelectorAll('.fsbtn');
  const sync = () => {
    const full = Boolean(document.fullscreenElement), label = full ? t('Quitter le plein écran') : t('Plein écran');
    for (const b of buttons) {
      setIcon(b, full ? 'minimize' : 'maximize', label);
      const span = b.querySelector('span');
      if (span) span.textContent = label;
    }
  };
  for (const b of buttons) {
    b.hidden = false;
    b.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }
  document.addEventListener('fullscreenchange', sync);
}

// Offline label in the header.
const network = () => { $('offline').hidden = navigator.onLine; };
addEventListener('online', network);
addEventListener('offline', network);
network();

// The first user gesture starts the sound (browsers block audio before it).
const unlock = () => { if (tuning) audio.unlock(tuning.strings.map((s) => s.pitch)); };
addEventListener('pointerdown', unlock, true);
addEventListener('keydown', unlock, true);
// Save the practice time when the page closes. The run goes on if the page comes back.
addEventListener('pagehide', flushTime);

start();
