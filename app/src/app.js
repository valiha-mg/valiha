// Learner app: state, clock, wait mode, loop, listen mode, metronome, count-in, tempo, scoring,
// HUD, path, summary, progress, settings, shortcuts and the studio preview.
import { parseLesson, loadPath, loadTuning, loadLesson } from './lesson.js';
import { createScorer, firstGroup, WINDOWS, CHORD } from './score.js';
import {
  loadProgress, saveProgress, recordRun, practiceDay, addPracticeTime, storageOK,
  starsFor, streak, week, level, isUnlocked,
} from './progress.js';
import { loadSettings, saveSettings, applySettings, openSettings } from './settings.js';
import { tourSeen, startTour } from './tour.js';
import { createRing } from './ring.js';
import { createLanes, createOverview } from './lanes.js';
import { createAudio } from './audio.js';
import { retune, changedStrings } from './tuning.js';
import { loadPitches, openTuner, closeTuner, pickString } from './retune.js';
import { keyMap, printedKeys, bindPointer, bindKeys, createMidi, isTextField } from './input.js';

const BASE = '.';
const TUNING = 'valiha-16';
const PREVIEW_KEY = 'valiha.preview.v1'; // Written by the studio: { meta, midi: base64 of song.mid }.
const TOASTS = [10, 25, 50];
const LOCKED = "Obtenez une étoile à la leçon précédente pour l'ouvrir";
const NO_LESSON = 'Aucune leçon chargée';
const TUNING_ON = "Inactif pendant l'accordage";
const WAIT_LABEL = 'Mode attente : le morceau attend la bonne corde';
const TRANSPORT = ['restart', 'play', 'loop', 'wait', 'listen', 'metro', 'slower', 'faster', 'bpm'];
const $ = (id) => document.getElementById(id);
const app = document.querySelector('.app');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 960px)');
const preview = new URLSearchParams(location.search).has('preview');
// The localStorage getter throws when the browser blocks storage. Lot B functions get null then.
const store = (() => { try { return localStorage; } catch { return null; } })();
const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
const pct = (x) => `${Math.round(100 * x)} %`;
const mins = (s = 0) => (s > 0 && s < 60 ? "moins d'1 min" : `${Math.round(s / 60)} min`);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const today = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const dayLabel = (date) => {
  const s = new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
  return s[0].toUpperCase() + s.slice(1);
};

/* ---------- State ---------- */
let tuning, ring, lanes, overview, keys;
const keyLabel = new Map(); // string index -> printed computer key
let path = [], titles = {}, lesson = null, progress = loadProgress();
let range = { start: 0, end: 0 }, sel = -1; // sel: -1 for the whole lesson, a section index, or 'custom'.
let shown = []; // Notes of the range.
let scorer = createScorer([]), runFrom = 0, runClosed = true, sessionXp = 0;
let t = 0, playing = false, wait = true, loop = false, listen = false, bpm = 60;
let listenNext = 0, listenLit = 0; // Listen mode: next note to pluck, next note to light.
let lastBeat = -1, countin = null, practiced = 0, drag = null, midiPrev = 'idle', outsideShown = false;
const audio = createAudio();
let settings = loadSettings(store);

/* ---------- Theme, settings and canvas colours ---------- */
const C = {};
function readTokens() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['surface', 'surface-2', 'line', 'fg', 'muted', 'bamboo', 'left', 'right', 'tube']) C[k] = cs.getPropertyValue('--' + k).trim();
}
const dark = matchMedia('(prefers-color-scheme: dark)');
dark.addEventListener('change', readTokens);

function useSettings() {
  applySettings(settings);
  readTokens();
  audio.volume = settings.volume;
  audio.metronomeVolume = settings.metronomeVolume;
  $('metro').setAttribute('aria-pressed', settings.metronome);
  app.classList.toggle('no-fx', !settings.effects);
}
function setSetting(key, value) {
  settings = { ...settings, [key]: value };
  saveSettings(settings, store);
  useSettings();
}
useSettings();
$('theme').onclick = () => {
  const d = document.documentElement.dataset.theme;
  setSetting('theme', (d ? d === 'dark' : dark.matches) ? 'light' : 'dark');
};
// The settings module saves each change itself. Third argument: the audio object, for runCalibration(audio).
// Fourth: the tuning of the learner, for the "Accordage" group: its button opens the tuner screen.
$('settingsbtn').onclick = () => openSettings(settings, (next) => { settings = next; useSettings(); }, audio,
  tuning && { tuning, open: openTuning });

/* ---------- Tuning of the learner: same strings, own pitches, the tuner screen ---------- */
// The tuner screen replaces the lanes. The lesson pauses and its play controls are inactive.
// The click that opens it is the user gesture that starts the microphone.
const tuneOn = () => app.dataset.mode === 'tune';
function openTuning() {
  if (!tuning || tuneOn()) return;
  if (countin) stopCountIn();
  setPlaying(false);
  setDrawer(false);
  app.dataset.mode = 'tune';
  $('tunebtn').setAttribute('aria-pressed', 'true');
  document.querySelector('.map').inert = true;
  setReady(ready);
  ring.guide([], { left: [], right: [] });
  openTuner(tuning, audio, { change: useTuning, mark: (i) => ring.mark(i), light: (i) => ring.light(i), close: endTuning });
}
function endTuning() {
  const focus = $('tuner').contains(document.activeElement); // The panel hides: its focus goes to the header button.
  delete app.dataset.mode;
  $('tunebtn').setAttribute('aria-pressed', 'false');
  document.querySelector('.map').inert = false;
  setReady(ready);
  if (focus) $('tunebtn').focus();
}
$('mltuning').onclick = openTuning;
$('tunebtn').onclick = () => (tuneOn() ? closeTuner() : openTuning());
function tuningLabel() {
  const b = $('mltuning');
  b.textContent = changedStrings(tuning) ? 'Mon accordage' : tuning.name;
  b.setAttribute('aria-label', `Accordage : ${b.textContent}`);
}
const names = () => tuning.strings.map((s) => `${s.name}${s.octave}`).join();
// next: the new tuning from the tuner. The string objects stay the same, so that the lanes,
// the overview, the input and the lessons keep their reference. The ring draws its names once: it is made again.
function useTuning(next) {
  const before = names();
  next.strings.forEach((s, i) => Object.assign(tuning.strings[i], s));
  tuningLabel();
  if (names() === before) return;
  ring = createRing($('ring'), tuning);
  fillKeyHelp();
}

/* ---------- Small view helpers ---------- */
const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#i-${id}"/></svg>`;
const starsHtml = (n) => [0, 1, 2].map((k) => icon('star', k < n ? '' : 'off')).join('');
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

// One toast at a time. Problems stay 5 s. award: the combo icon.
function toast(text, ms = 2800, award = false) {
  const T = $('toast');
  $('toasttxt').textContent = text;
  T.querySelector('svg').toggleAttribute('hidden', !award);
  T.hidden = true; void T.offsetWidth; T.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { T.hidden = true; }, ms);
}

// Transport buttons are inactive with no lesson and on the tuner screen (their tooltip says why).
for (const id of TRANSPORT) $(id).dataset.label = $(id).getAttribute('aria-label') ?? '';
const refreshWait = () => setDisabled($('wait'), listen, "Mode attente : inactif pendant l'écoute", WAIT_LABEL);
let ready = false; // A lesson is loaded.
function setReady(value) {
  ready = value;
  for (const id of TRANSPORT) setDisabled($(id), !ready || tuneOn(), ready ? TUNING_ON : NO_LESSON, $(id).dataset.label);
  if (ready && !tuneOn()) { setBpm(bpm); refreshWait(); }
}

/* ---------- States over the lanes: loading, errors ---------- */
const STATES = {
  load: { text: 'Chargement de la leçon' },
  lesson: { title: 'Leçon indisponible', text: "La leçon n'a pas pu être chargée. Vérifiez la connexion, puis réessayez." },
  start: { title: "Valiha n'a pas pu démarrer", text: "Les fichiers de l'application n'ont pas pu être chargés. Vérifiez la connexion, puis réessayez." },
  preview: { text: "Aucun aperçu à afficher. Ouvrez l'aperçu depuis le studio." },
};
function showState(kind, retry = null) {
  const s = STATES[kind];
  $('statetitle').textContent = s.title ?? '';
  $('statetext').textContent = s.text;
  $('retry').hidden = !retry;
  $('retry').onclick = retry;
  $('statelink').hidden = kind !== 'preview';
  $('state').hidden = false;
  if (kind !== 'load') $('subtitle').textContent = s.title ?? 'Aperçu indisponible';
}
const hideState = () => { $('state').hidden = true; };
// The loading text shows only when the load is slow, so that a fast load does not flash.
const slowLoad = () => setTimeout(() => showState('load'), 200);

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

// Practice time goes to the progress in whole seconds. The preview saves nothing.
function flushTime() {
  const s = Math.floor(practiced);
  if (preview || s < 1) return;
  practiced -= s;
  progress = addPracticeTime(progress, today(), s);
  saveProgress(progress);
  renderStreak();
}

// Banks the XP of the run. A complete run of the whole lesson also records the stars.
function closeRun(complete) {
  if (runClosed) return null;
  runClosed = true;
  flushTime();
  const s = scorer.stats();
  if (!s.judged || preview) return s;
  progress = complete && fullRun() ? recordRun(progress, lesson.id, s, today()) : { ...progress, xp: progress.xp + s.xp };
  sessionXp += s.xp;
  saveProgress(progress);
  renderPath();
  renderHud();
  return s;
}

function seek(time) {
  closeRun(false);
  t = time;
  listenNext = listenLit = firstAt(t);
  lastBeat = Math.ceil(t / lesson.beat - 1e-9) - 1; // A beat exactly at t clicks when play starts.
  if (!listen) newRun(t);
  $('summary').hidden = true;
  renderHud();
}

// k: -1 for the whole lesson, a section index, or 'custom' with its range r. at: the new playhead.
function selectRange(k, r = null, at = null) {
  sel = k;
  range = r ?? (k === -1 ? { start: 0, end: lesson.duration } : lesson.sections[k]);
  shown = lesson.notes.filter((n) => n.time >= range.start && n.time < range.end);
  for (const b of $('chips').querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', b.dataset.k === String(sel));
  $('custom').hidden = sel !== 'custom';
  seek(at ?? range.start);
}

function judge(grade) {
  const J = $('judge');
  J.textContent = { perfect: 'Parfait', good: 'Bien', miss: 'Raté' }[grade];
  J.className = `judge ${grade}`;
  restartAnim(J, 'show');
  clearTimeout(judge.timer);
  judge.timer = setTimeout(() => J.classList.remove('show'), 700);
}

function onHit({ note, grade }) {
  if (!preview && !progress.days.includes(today())) {
    progress = practiceDay(progress, today());
    saveProgress(progress);
    renderStreak();
  }
  judge(grade);
  lanes.spark(note.string, grade, note.id);
  const { combo } = scorer.stats();
  if (TOASTS.includes(combo)) toast(`${combo} notes justes d'affilée`, 2800, true);
  renderHud(true);
}

// A string is played: by touch, by the computer keyboard or by MIDI.
function press(i, velocity = 100) {
  if (tuneOn()) { pickString(i); return; } // The tuner: the string becomes current and plays, no scoring.
  audio.pluck(tuning.strings[i].pitch, velocity);
  const scoring = lesson && playing && !listen && !runClosed;
  // Latency offset in song seconds. Wait mode holds the clock on the note, so no offset there.
  const lag = scoring && !wait ? ((settings.latencyMs / 1000) * bpm) / lesson.bpm : 0;
  const r = scoring ? scorer.hit(i, t - lag, heldGroup()) : null;
  if (scoring && !r) {
    scorer.wrong(t);
    ring.wrong(i);
    lanes.light(i, true);
    renderHud();
    return;
  }
  ring.light(i, r?.grade);
  lanes.light(i);
  if (r) onHit(r);
}

/* ---------- Transport ---------- */
function setPlaying(value) {
  if (!value) flushTime();
  playing = value;
  setIcon($('play'), value ? 'pause' : 'play', value ? 'Pause' : 'Jouer');
}
// Start from pause. The count-in runs only when the song clock does not wait for the learner.
function play() {
  if (settings.countIn > 0 && !wait && !listen) startCountIn();
  else setPlaying(true);
}
function togglePlay() {
  if (!lesson || modalOpen() || tuneOn()) return;
  if (countin) { stopCountIn(); return; }
  if (playing) { setPlaying(false); return; }
  if (!$('summary').hidden || t >= range.end) seek(range.start);
  play();
}
function setLoop(value) {
  loop = value;
  $('loop').setAttribute('aria-pressed', loop);
}

/* ---------- Count-in: clicks on the audio clock, beat numbers over the lanes ---------- */
function startCountIn() {
  const now = performance.now() / 1000, interval = 60 / bpm;
  countin = { at: audio.now + 0.05, real: now + 0.05, interval, n: settings.countIn * lesson.beatsPerBar, k: 0, shown: -1 };
  setIcon($('play'), 'pause', 'Arrêter le décompte');
}
function stopCountIn() {
  countin = null;
  $('countin').textContent = '';
  setIcon($('play'), 'play', 'Jouer');
}
function tickCountIn(now) {
  const c = countin;
  // Clicks go to the audio clock 0.1 s ahead, so that a cancel stops the next ones.
  for (; c.k < c.n && c.at + c.k * c.interval < audio.now + 0.1; c.k++) audio.click(c.k % lesson.beatsPerBar === 0, c.at + c.k * c.interval);
  const b = Math.floor((now - c.real) / c.interval);
  if (b >= c.n) { stopCountIn(); setPlaying(true); return; }
  if (b < 0 || b === c.shown) return;
  c.shown = b;
  const el = $('countin'), beat = b % lesson.beatsPerBar;
  el.textContent = beat + 1;
  el.classList.toggle('one', beat === 0);
  restartAnim(el, 'tick');
}

/* ---------- End of a run and summary ---------- */
function endRange() {
  if (listen) {
    if (!loop) setPlaying(false);
    seek(range.start);
    return;
  }
  const full = fullRun(), before = progress.lessons[lesson.id]?.best;
  const s = closeRun(true) ?? scorer.stats();
  if (loop) {
    // Tempo trainer: a good loop below the base tempo speeds up by 4 bpm.
    if (settings.trainer && s.judged && s.accuracy >= 0.9 && bpm < lesson.bpm) {
      setBpm(Math.min(lesson.bpm, bpm + 4));
      toast(`Tempo : ${bpm} bpm`);
    }
    seek(range.start);
    return;
  }
  setPlaying(false);
  t = range.end;
  showSummary(s, full, before);
}

// Accuracy of the notes of one section in the current run, or null when no note was judged.
function sectionAccuracy(sec) {
  const c = { perfect: 0, good: 0, miss: 0 };
  for (const n of lesson.notes) {
    const g = n.time >= sec.start && n.time < sec.end ? scorer.grade(n.id) : null;
    if (g) c[g]++;
  }
  const judged = c.perfect + c.good + c.miss;
  return judged ? (c.perfect + 0.7 * c.good) / judged : null;
}

// One advice line: the first rule that applies. Returns [text, button label, action] or null.
function advice(s) {
  if (sel === -1) {
    const weak = lesson.sections.map((sec, k) => ({ k, acc: sectionAccuracy(sec) }))
      .filter((x) => x.acc !== null && x.acc < 0.85).sort((a, b) => a.acc - b.acc)[0];
    if (weak) {
      return [`À revoir : ${lesson.sections[weak.k].name}`, 'Travailler ce passage', () => {
        selectRange(weak.k);
        setLoop(true);
        setBpm(bpm - 8);
        play();
      }];
    }
  }
  const off = s.meanOffset == null ? 0 : (s.meanOffset * lesson.bpm) / bpm; // Real seconds.
  if (!wait && Math.abs(off) > 0.04) {
    return [`Vous jouez en ${off < 0 ? 'avance' : 'retard'} de ${Math.round(Math.abs(off) * 100) * 10} ms en moyenne.`];
  }
  if (sel === -1 && starsFor(s.accuracy) === 3 && bpm < lesson.bpm) {
    return [`Essayez au tempo de base (${Math.round(lesson.bpm)} bpm).`, 'Tempo de base', () => {
      setBpm(lesson.bpm);
      seek(range.start);
      play();
    }];
  }
  return null;
}

function showSummary(s, full, before) {
  const whole = sel === -1;
  $('sumtitle').textContent = whole ? 'Leçon terminée' : sel === 'custom' ? 'Sélection terminée' : `Passage terminé : ${lesson.sections[sel].name}`;
  const record = !preview && full && before != null && s.accuracy > before;
  $('sumrecord').hidden = !record;
  $('sumstars').hidden = !whole;
  $('sumstars').innerHTML = starsHtml(starsFor(s.accuracy));
  const figs = [['Précision', pct(s.accuracy)], ['Parfait', s.perfect], ['Bien', s.good], ['Raté', s.miss]];
  if (s.wrong > 0) figs.push(['Fausses notes', s.wrong]);
  figs.push(['Combo max', `×${s.maxCombo}`], ['XP', `+${fmt(s.xp)}`]);
  $('sumfigs').replaceChildren(...figs.map(([dt, dd]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: dt }), Object.assign(document.createElement('dd'), { textContent: dd }));
    return d;
  }));
  $('sumbest').hidden = preview || !whole || before == null;
  $('sumbest').textContent = `${record ? 'Ancien record' : 'Record'} : ${pct(before ?? 0)}`;
  const a = advice(s);
  $('advice').hidden = !a;
  if (a) {
    $('advicetxt').textContent = a[0];
    $('advicebtn').hidden = !a[1];
    $('advicebtn').textContent = a[1] ?? '';
    $('advicebtn').onclick = a[2] ?? null;
  }
  const nextId = preview ? null : path[lessonIndex() + 1], next = $('next');
  next.hidden = !nextId;
  if (nextId) setDisabled(next, !isUnlocked(progress, path, nextId), 'Obtenez une étoile à cette leçon pour ouvrir la suivante', '');
  $('summary').hidden = false;
  (nextId && !disabled(next) ? next : $('again')).focus();
}

/* ---------- Tempo ---------- */
function setBpm(v) {
  const lo = Math.round(lesson.bpm * 0.5), hi = Math.round(lesson.bpm * 1.5);
  bpm = Math.min(hi, Math.max(lo, Math.round(v)));
  $('bpmn').textContent = bpm;
  $('mlbpm').textContent = `${bpm} bpm`;
  if (!disabled($('bpm'))) $('bpm').title = `${bpm} bpm, ${Math.round((100 * bpm) / lesson.bpm)} % du tempo de base. Cliquez pour saisir.`;
  setDisabled($('slower'), bpm <= lo, 'Tempo minimum atteint (moitié du tempo de base)', 'Ralentir');
  setDisabled($('faster'), bpm >= hi, 'Tempo maximum atteint (une fois et demie le tempo de base)', 'Accélérer');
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
  input.setAttribute('aria-label', 'Tempo en bpm');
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

function setListen(value) {
  if (value) closeRun(false);
  listen = value;
  $('listen').setAttribute('aria-pressed', value);
  refreshWait();
  seek(t >= range.end ? range.start : t);
}

/* ---------- Clock ---------- */
function advance(dt) {
  const notes = lesson.notes;
  let nt = t + (dt * bpm) / lesson.bpm;
  if (listen) {
    for (; listenNext < notes.length && notes[listenNext].time <= nt; listenNext++) {
      const n = notes[listenNext];
      if (n.time >= range.start && n.time < range.end) audio.pluck(tuning.strings[n.string].pitch);
    }
  } else if (wait && !runClosed) {
    // Wait mode: the song stops at the next group until all its notes are hit.
    const g = scorer.nextGroup(t);
    if (g.length && nt >= g[0].time) nt = Math.max(t, g[0].time);
  }
  t = nt;
  if (listen) {
    // The light follows the sound: it waits for the output latency of the audio device.
    const seen = t - (audio.latency * bpm) / lesson.bpm;
    for (; listenLit < notes.length && notes[listenLit].time <= seen; listenLit++) {
      const n = notes[listenLit];
      if (n.time >= range.start && n.time < range.end) { ring.light(n.string); lanes.light(n.string); }
    }
  }
  // Metronome on each beat, accent on the first beat of the bar.
  // ponytail: clicks follow the frame clock (up to 16 ms jitter); schedule on the audio clock ahead if a player hears it.
  const beat = Math.floor(t / lesson.beat + 1e-9);
  if (beat > lastBeat && settings.metronome) audio.click(beat % lesson.beatsPerBar === 0);
  lastBeat = Math.max(lastBeat, beat);
  if (!listen && !wait && !runClosed) {
    const missed = scorer.expire(t);
    if (missed.length) { judge('miss'); renderHud(); }
  }
  if (t >= range.end) endRange();
}

// The guide: next group of notes, and the next strings of each hand.
function updateGuide(at) {
  const pending = shown.filter((n) => (listen || runClosed
    ? n.time >= at
    : n.time >= at - WINDOWS.good && scorer.grade(n.id) === null));
  const group = firstGroup(pending);
  const targets = {};
  for (const h of ['left', 'right']) {
    const mine = pending.filter((n) => n.hand === h);
    targets[h] = mine.slice(0, 2).filter((n, k) => k === 0 || n.time - mine[0].time <= CHORD).map((n) => n.string);
  }
  ring.guide(group.map((n) => n.string), targets, group.length > 1 && group.at(-1).time - group[0].time > CHORD);
}

// The notes that wait mode waits for, while it holds the clock.
function heldGroup() {
  if (!playing || listen || !wait || runClosed) return [];
  const g = scorer.nextGroup(t);
  return g.length && t >= g[0].time - 1e-6 ? g : [];
}

const gradeOf = (id) => (listen ? null : scorer.grade(id));
const keyOf = (i) => keyLabel.get(i) ?? '';
let last = performance.now() / 1000;
function frame(ts) {
  const now = ts / 1000, dt = Math.min(0.05, now - last);
  last = now;
  if (lesson && !tuneOn()) {
    if (countin) tickCountIn(now);
    if (playing) {
      if (!listen) practiced += dt;
      advance(dt);
    }
    // Listen mode draws at the time the learner hears.
    const at = listen ? Math.max(0, t - (audio.latency * bpm) / lesson.bpm) : t;
    updateGuide(at);
    lanes.draw(at, shown, gradeOf, now, {
      grid: { beat: lesson.beat, perBar: lesson.beatsPerBar },
      waiting: new Set(heldGroup().map((n) => n.id)),
      labels: settings.labels,
      keyOf,
      effects: settings.effects,
    });
    overview.draw(t, lesson, drag ?? (sel === -1 ? null : range), gradeOf);
    $('clock').textContent = `${mmss(t)} / ${mmss(lesson.duration)}`;
  }
  requestAnimationFrame(frame);
}

/* ---------- HUD and sidebar ---------- */
function renderHud(bump = false) {
  const s = scorer.stats(), live = runClosed ? 0 : s.xp;
  $('acc').textContent = (s.judged || s.wrong) && !runClosed ? pct(s.accuracy) : '-';
  const c = $('combo');
  c.textContent = `×${runClosed ? 0 : s.combo}`;
  if (bump) restartAnim(c, 'pop');
  $('xp').textContent = `+${fmt(sessionXp + live)} XP`;
  const run = $('runprog');
  if (run) run.style.width = `${s.total ? (100 * s.judged) / s.total : 0}%`;
  const xp = progress.xp + live, lv = level(xp);
  $('lvlnum').textContent = `Niveau ${lv.index + 1}`;
  $('lvlname').textContent = lv.name;
  $('lvl').style.width = `${lv.to ? (100 * (xp - lv.from)) / (lv.to - lv.from) : 100}%`;
  $('lvltxt').textContent = lv.to ? `${fmt(xp)} / ${fmt(lv.to)} XP · ensuite ${lv.next}` : `${fmt(xp)} XP`;
}

function renderStreak() {
  const d = today(), n = streak(progress.days, d), time = progress.time ?? {};
  $('streak').textContent = n;
  $('streakunit').textContent = n > 1 ? 'jours' : 'jour';
  $('todaytime').textContent = `Aujourd'hui : ${mins(time[d])}`;
  $('week').innerHTML = week(progress.days, d)
    .map((w) => `<div class="${w.done ? 'ok' : ''} ${w.isToday ? 'today' : ''}" title="${dayLabel(w.date)} : ${mins(time[w.date])}"><i></i>${w.label}</div>`).join('');
}

function renderPath() {
  const ids = preview ? (lesson ? [lesson.id] : []) : path;
  $('lessons').replaceChildren(...ids.map((id, k) => {
    const li = document.createElement('li'), b = document.createElement('button');
    const rec = preview ? null : progress.lessons[id];
    const stars = rec?.stars ?? 0, open = preview || isUnlocked(progress, path, id), now = lesson?.id === id;
    b.type = 'button';
    b.className = `lesson${now ? ' now' : stars ? ' done' : ''}${open ? '' : ' locked'}`;
    const st = !open ? icon('lock') : stars && !now ? icon('check') : k + 1;
    b.innerHTML = `<span class="st">${st}</span><div><b></b>${stars ? `<small class="stars" aria-label="${stars} sur 3 étoiles">${starsHtml(stars)}</small>` : ''}${now ? '<span class="hint"></span><div class="prog"><i id="runprog"></i></div>' : ''}</div>`;
    b.querySelector('b').textContent = titles[id] ?? `Leçon ${k + 1}`;
    if (now) { b.setAttribute('aria-current', 'step'); b.querySelector('.hint').textContent = lesson.instruction; }
    if (!open) { b.setAttribute('aria-disabled', 'true'); b.title = LOCKED; }
    else if (rec?.plays) b.title = `Jouée ${rec.plays} fois, record ${pct(rec.best)}`;
    b.onclick = () => {
      if (!open) return;
      setDrawer(false);
      if (!now) openLesson(id);
    };
    li.append(b);
    return li;
  }));
}

function renderChips() {
  const names = ['Tout', ...lesson.sections.map((s) => s.name)];
  const chips = names.map((name, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = name;
    b.dataset.k = k - 1;
    b.onclick = () => selectRange(k - 1);
    return b;
  });
  // The custom range from a drag on the overview: a pressed chip and a clear button.
  const custom = document.createElement('span');
  custom.className = 'custom';
  custom.id = 'custom';
  custom.innerHTML = `<button type="button" class="chip" aria-pressed="true">Sélection</button><button type="button" class="chipx" aria-label="Effacer la sélection" title="Effacer la sélection">${icon('x')}</button>`;
  custom.firstChild.onclick = () => seek(range.start);
  custom.lastChild.onclick = () => selectRange(-1, null, t);
  $('chips').replaceChildren(...chips, custom);
}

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
function showLesson() {
  hideState();
  const label = preview ? 'Aperçu' : `Leçon ${lessonIndex() + 1}`;
  $('subtitle').textContent = `${label} · ${lesson.title}`;
  $('mllesson').replaceChildren(Object.assign(document.createElement('b'), { textContent: label }), ` · ${lesson.title}`);
  setBpm(lesson.bpm);
  renderChips();
  setReady(true);
  renderPath();
  selectRange(-1);
}

async function openLesson(id) {
  if (lesson) closeRun(false);
  if (countin) stopCountIn();
  setPlaying(false);
  const slow = slowLoad();
  try {
    lesson = await loadLesson(BASE, id, tuning);
  } catch {
    lesson = null;
    renderPath();
    setReady(false);
    showState('lesson', () => openLesson(id));
    return;
  } finally {
    clearTimeout(slow);
  }
  showLesson();
}

// The studio preview: a lesson from localStorage, played like a normal lesson, with no progress saved.
function readPreview() {
  try {
    const { meta, midi } = JSON.parse(store.getItem(PREVIEW_KEY));
    const bytes = Uint8Array.from(atob(midi), (c) => c.charCodeAt(0));
    return parseLesson(meta, bytes, tuning);
  } catch {
    return null;
  }
}

async function start() {
  renderStreak();
  renderHud();
  setReady(false);
  if (preview) { app.dataset.preview = ''; $('previewbar').hidden = false; }
  else {
    let ok = false;
    try { ok = storageOK(store); } catch { /* ok stays false */ }
    if (!ok) toast('Votre progrès ne peut pas être enregistré sur cet appareil. Le navigateur bloque le stockage.', 5000);
  }
  const slow = slowLoad();
  try {
    [tuning, path] = await Promise.all([loadTuning(BASE, TUNING), preview ? [] : loadPath(BASE)]);
  } catch {
    clearTimeout(slow);
    showState('start', () => location.reload());
    return;
  }
  clearTimeout(slow);
  tuning = retune(tuning, loadPitches(TUNING, store)); // The lessons map to the strings by the reference midi.
  tuningLabel();
  ring = createRing($('ring'), tuning);
  lanes = createLanes($('lanes'), tuning, C, reduce);
  overview = createOverview($('map'), tuning, C);
  bindPointer($('ring'), press);
  keys = keyMap(tuning);
  bindKeys(keys.codes, press, togglePlay);
  fillKeyHelp();

  const midi = createMidi(tuning, press, midiState, { octave: () => settings.midiOctave });
  $('midi').onclick = () => { if (!disabled($('midi'))) midi.connect(); };

  if (preview) {
    lesson = readPreview();
    if (lesson) { titles[lesson.id] = lesson.title; showLesson(); } else showState('preview');
  } else {
    // Titles for the path. A missing file only costs its title.
    await Promise.all(path.map((id) => fetch(`${BASE}/lessons/${id}/lesson.json`)
      .then((r) => r.json()).then((m) => { titles[id] = m.title; }).catch(() => {})));
    const current = path.find((id) => isUnlocked(progress, path, id) && (progress.lessons[id]?.stars ?? 0) < 3) ?? path[0];
    await openLesson(current);
  }
  if (lesson) $('play').focus({ preventScroll: true }); // No jump to the transport on a phone.
  requestAnimationFrame(frame);
  if (!preview && lesson && !tourSeen(store)) startTour({ phone: phone.matches });
}

const MIDI = {
  unsupported: ['MIDI non disponible', 'Ce navigateur ne prend pas en charge le Web MIDI. Utilisez Chrome ou Edge.'],
  idle: ['Connecter un clavier MIDI', "Demander l'accès au clavier MIDI"],
  denied: ['Accès MIDI refusé', 'Accès MIDI refusé. Autorisez-le dans les réglages du site, puis cliquez à nouveau.'],
  none: ['Aucun clavier MIDI', 'Aucun clavier MIDI détecté. Branchez un clavier, puis cliquez à nouveau.'],
  connected: ['Clavier MIDI', ''],
};
function midiState(state, names) {
  if (state === 'outside') {
    if (!outsideShown) toast("Ces touches ne correspondent à aucune corde. Changez l'octave dans les réglages.", 5000);
    outsideShown = true;
    return;
  }
  const b = $('midi'), [text, tip] = MIDI[state], connected = state === 'connected';
  const label = connected ? `Clavier MIDI : ${names}` : tip;
  $('miditxt').textContent = text;
  b.querySelector('.dot').hidden = !connected;
  b.title = label;
  b.setAttribute('aria-label', label);
  if (state === 'unsupported') b.setAttribute('aria-disabled', 'true');
  if (state === 'denied') toast('Accès MIDI refusé. Autorisez-le dans les réglages du site, puis réessayez.', 5000);
  else if (state === 'none') toast(midiPrev === 'connected' ? 'Clavier MIDI débranché.' : 'Aucun clavier MIDI détecté. Branchez un clavier, puis réessayez.', 5000);
  else if (connected && midiPrev !== 'connected') toast(`Clavier connecté : ${names}.`);
  midiPrev = state;
}

async function fillKeyHelp() {
  const printed = await printedKeys([...keys.codes.keys(), 'KeyB', 'KeyM']);
  for (const [code, i] of keys.codes) keyLabel.set(i, printed.get(code));
  for (const hand of ['left', 'right']) {
    $(hand === 'left' ? 'keysleft' : 'keysright').innerHTML = keys[hand].map(({ code, string }) => {
      const s = tuning.strings[string];
      const key = printed.get(code).replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
      return `<li><kbd>${key}</kbd><span class="${hand === 'left' ? 'lh' : 'rh'}">${s.name}<sub>${s.octave}</sub></span></li>`;
    }).join('');
  }
  $('kbdb').textContent = printed.get('KeyB');
  $('kbdm').textContent = printed.get('KeyM');
}

/* ---------- Keyboard shortcuts (the string keys and Space are in bindKeys) ---------- */
// Step through: the next or previous group of notes of the range, played and lit, no scoring.
function step(dir) {
  if (countin) stopCountIn();
  if (playing) setPlaying(false);
  const n = dir > 0 ? shown.find((x) => x.time > t + 1e-3) : shown.findLast((x) => x.time < t - 1e-3);
  if (!n) return;
  const group = shown.filter((x) => (dir > 0 ? x.time >= n.time : x.time <= n.time) && Math.abs(x.time - n.time) <= CHORD);
  seek(Math.min(...group.map((x) => x.time)));
  for (const x of group) { audio.pluck(tuning.strings[x.string].pitch); ring.light(x.string); lanes.light(x.string); }
}
function chipStep(d) {
  const k = Math.min(lesson.sections.length - 1, Math.max(-1, (typeof sel === 'number' ? sel : -1) + d));
  if (k !== sel) selectRange(k);
}
// Escape closes the top layer first, then stops the count-in or the song, then closes the summary.
function escape() {
  if (app.dataset.drawer === 'open') setDrawer(false);
  else if (helpOpen()) return; // The browser closes the popover.
  else if (countin) stopCountIn();
  else if (playing) setPlaying(false);
  else if (lesson && !$('summary').hidden) seek(range.start);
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
  if (!lesson) return;
  const digit = /^Digit(\d)$/.exec(e.code);
  const act = digit ? (+digit[1] <= lesson.sections.length ? () => selectRange(+digit[1] - 1) : null) : {
    ArrowRight: () => (e.shiftKey ? chipStep(1) : step(1)),
    ArrowLeft: () => (e.shiftKey ? chipStep(-1) : step(-1)),
    ArrowUp: () => setBpm(bpm + 4),
    ArrowDown: () => setBpm(bpm - 4),
    Home: () => seek(range.start),
    KeyB: () => setLoop(!loop),
    KeyM: () => setSetting('metronome', !settings.metronome),
  }[e.code];
  if (!act || (e.repeat && !e.code.startsWith('Arrow'))) return;
  e.preventDefault();
  act();
});

/* ---------- Controls ---------- */
on('play', togglePlay);
on('restart', () => seek(range.start));
on('loop', () => setLoop(!loop));
on('wait', () => { wait = !wait; $('wait').setAttribute('aria-pressed', wait); });
on('listen', () => setListen(!listen));
on('metro', () => setSetting('metronome', !settings.metronome));
$('sound').onclick = (e) => {
  audio.on = !audio.on;
  e.currentTarget.setAttribute('aria-pressed', audio.on);
  setIcon(e.currentTarget, audio.on ? 'vol' : 'mute');
};
holdStep('slower', -4);
holdStep('faster', 4);
$('again').onclick = () => { seek(range.start); play(); };
on('next', () => openLesson(path[lessonIndex() + 1]));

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
$('map').addEventListener('dblclick', () => { if (lesson && sel !== -1) selectRange(-1, null, t); });

// Full screen, only where the browser allows it (not on iOS Safari).
if (document.fullscreenEnabled) {
  const buttons = document.querySelectorAll('.fsbtn');
  const sync = () => {
    const full = Boolean(document.fullscreenElement), label = full ? 'Quitter le plein écran' : 'Plein écran';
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

// Offline label in the status bar.
const network = () => { $('offline').hidden = navigator.onLine; };
addEventListener('online', network);
addEventListener('offline', network);
network();

// The first user gesture starts the sound (browsers block audio before it).
const unlock = () => { if (tuning) audio.unlock(tuning.strings.map((s) => s.pitch)); };
addEventListener('pointerdown', unlock, true);
addEventListener('keydown', unlock, true);
// Bank the XP and the practice time when the page closes. A new run goes on if the page comes back.
addEventListener('pagehide', () => {
  if (lesson && !runClosed) { closeRun(false); newRun(t); } else flushTime();
});

start();
