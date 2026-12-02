// Learner app: state, clock, wait mode, loop, listen mode, tempo, scoring, HUD, path, summary, progress.
import { loadPath, loadTuning, loadLesson } from './lesson.js';
import { createScorer, WINDOWS } from './score.js';
import { loadProgress, saveProgress, recordRun, practiceDay, starsFor, streak, week, level, isUnlocked } from './progress.js';
import { createRing } from './ring.js';
import { createLanes, createOverview } from './lanes.js';
import { createAudio } from './audio.js';
import { keyMap, printedKeys, bindPointer, bindKeys, createMidi } from './input.js';

const BASE = '.';
const TUNING = 'valiha-16';
const GROUP = 0.03; // Notes closer than this sound together.
const TOASTS = [10, 25, 50];
const LOCKED = "Obtenez une étoile à la leçon précédente pour l'ouvrir";
const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const today = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/* ---------- State ---------- */
let tuning, ring, lanes, overview, keys;
let path = [], titles = {}, lesson = null, progress = loadProgress();
let range = { start: 0, end: 0 }, sel = -1; // sel: section index, -1 for the whole lesson.
let shown = []; // Notes of the range.
let scorer = createScorer([]), runFrom = 0, runClosed = true, sessionXp = 0;
let t = 0, playing = false, wait = true, loop = false, listen = false, bpm = 60, listenNext = 0;
const audio = createAudio();

/* ---------- Theme and canvas colours ---------- */
const C = {};
function readTokens() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['surface', 'surface-2', 'line', 'fg', 'muted', 'bamboo', 'left', 'right', 'tube']) C[k] = cs.getPropertyValue('--' + k).trim();
}
readTokens();
const dark = matchMedia('(prefers-color-scheme: dark)');
dark.addEventListener('change', readTokens);
$('theme').onclick = () => {
  const d = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = (d ? d === 'dark' : dark.matches) ? 'light' : 'dark';
  readTokens();
};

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
function restartAnim(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

/* ---------- Runs and scoring ---------- */
const lessonIndex = () => path.indexOf(lesson.id);

// A run is the part of the range from `from` to the range end. Each run has its own scorer.
function newRun(from) {
  scorer = createScorer(shown.filter((n) => n.time >= from));
  runFrom = from;
  runClosed = false;
}

// Banks the XP of the run. A complete run of the whole lesson also records the stars.
function closeRun(complete) {
  if (runClosed) return null;
  runClosed = true;
  const s = scorer.stats();
  if (!s.judged) return s;
  const whole = sel < 0 && runFrom <= (lesson.notes[0]?.time ?? 0);
  progress = complete && whole ? recordRun(progress, lesson.id, s, today()) : { ...progress, xp: progress.xp + s.xp };
  sessionXp += s.xp;
  saveProgress(progress);
  renderPath();
  renderHud();
  return s;
}

function seek(time) {
  closeRun(false);
  t = time;
  listenNext = lesson.notes.findIndex((n) => n.time >= t);
  if (listenNext < 0) listenNext = lesson.notes.length;
  if (!listen) newRun(t);
  $('summary').hidden = true;
  renderHud();
}

function selectRange(k) {
  sel = k;
  range = k < 0 ? { start: 0, end: lesson.duration } : lesson.sections[k];
  shown = lesson.notes.filter((n) => n.time >= range.start && n.time < range.end);
  for (const [i, chip] of [...$('chips').children].entries()) chip.setAttribute('aria-pressed', i - 1 === k);
  seek(range.start);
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
  if (!progress.days.includes(today())) {
    progress = practiceDay(progress, today());
    saveProgress(progress);
    renderStreak();
  }
  judge(grade);
  lanes.spark(note.string);
  const { combo } = scorer.stats();
  if (TOASTS.includes(combo)) {
    $('toasttxt').textContent = `${combo} notes justes d'affilée`;
    const T = $('toast');
    T.hidden = true; void T.offsetWidth; T.hidden = false;
    clearTimeout(onHit.timer);
    onHit.timer = setTimeout(() => { T.hidden = true; }, 2800);
  }
  renderHud(true);
}

// A string is played: by touch, by the computer keyboard or by MIDI.
function press(i) {
  audio.pluck(tuning.strings[i].midi);
  const scoring = lesson && playing && !listen && !runClosed;
  const r = scoring ? scorer.hit(i, t) : null;
  if (scoring && !r) {
    ring.wrong(i);
    lanes.light(i, true);
    return;
  }
  ring.light(i);
  lanes.light(i);
  if (r) onHit(r);
}

/* ---------- Transport ---------- */
function setPlaying(on) {
  playing = on;
  setIcon($('play'), on ? 'pause' : 'play', on ? 'Pause' : 'Jouer');
}
function togglePlay() {
  if (!lesson) return;
  if (!playing && (!$('summary').hidden || t >= range.end)) seek(range.start);
  setPlaying(!playing);
}

function endRange() {
  if (listen) {
    if (!loop) setPlaying(false);
    seek(range.start);
    return;
  }
  const s = closeRun(true) ?? scorer.stats();
  if (loop) { seek(range.start); return; }
  setPlaying(false);
  t = range.end;
  showSummary(s);
}

function showSummary(s) {
  const whole = sel < 0;
  $('sumtitle').textContent = whole ? 'Leçon terminée' : `Passage terminé : ${lesson.sections[sel].name}`;
  $('sumstars').hidden = !whole;
  $('sumstars').innerHTML = starsHtml(starsFor(s.accuracy));
  $('sumacc').textContent = `${Math.round(100 * s.accuracy)} %`;
  $('sumxp').textContent = `+${fmt(s.xp)}`;
  const nextId = path[lessonIndex() + 1], next = $('next');
  next.hidden = !nextId;
  if (nextId) setDisabled(next, !isUnlocked(progress, path, nextId), 'Obtenez une étoile à cette leçon pour ouvrir la suivante', '');
  $('summary').hidden = false;
  (nextId && !disabled(next) ? next : $('again')).focus();
}

function setBpm(v) {
  const lo = Math.round(lesson.bpm * 0.5), hi = Math.round(lesson.bpm * 1.5);
  bpm = Math.min(hi, Math.max(lo, v));
  $('bpm').textContent = $('mlbpm').textContent = `${bpm} bpm`;
  setDisabled($('slower'), bpm <= lo, 'Tempo minimum atteint (moitié du tempo de base)', 'Ralentir');
  setDisabled($('faster'), bpm >= hi, 'Tempo maximum atteint (une fois et demie le tempo de base)', 'Accélérer');
}

function setListen(on) {
  if (on) closeRun(false);
  listen = on;
  $('listen').setAttribute('aria-pressed', on);
  setDisabled($('wait'), on, "Mode attente : inactif pendant l'écoute", 'Mode attente : le morceau attend la bonne corde');
  seek(t >= range.end ? range.start : t);
}

/* ---------- Clock ---------- */
function advance(dt) {
  const notes = lesson.notes;
  let nt = t + dt * bpm / lesson.bpm;
  if (listen) {
    for (; listenNext < notes.length && notes[listenNext].time <= nt; listenNext++) {
      const n = notes[listenNext];
      if (n.time < range.start || n.time >= range.end) continue;
      audio.pluck(n.midi);
      ring.light(n.string);
      lanes.light(n.string);
    }
  } else if (wait && !runClosed) {
    // Wait mode: the song stops at the next group until all its notes are hit.
    const g = scorer.nextGroup(t);
    if (g.length && nt >= g[0].time) nt = Math.max(t, g[0].time);
  }
  t = nt;
  if (!listen && !wait && !runClosed) {
    const missed = scorer.expire(t);
    if (missed.length) { judge('miss'); renderHud(); }
  }
  if (t >= range.end) endRange();
}

// The guide: next group of notes, and the next strings of each hand.
function updateGuide() {
  const pending = shown.filter((n) => (listen || runClosed
    ? n.time >= t
    : n.time >= t - WINDOWS.good && scorer.grade(n.id) === null));
  const first = pending[0]?.time;
  const group = pending.filter((n) => n.time - first <= GROUP);
  const targets = {};
  for (const h of ['left', 'right']) {
    const mine = pending.filter((n) => n.hand === h);
    targets[h] = mine.slice(0, 2).filter((n, k) => k === 0 || n.time - mine[0].time <= GROUP).map((n) => n.string);
  }
  ring.guide(group.map((n) => n.string), targets);
}

const gradeOf = (id) => (listen ? null : scorer.grade(id));
let last = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000);
  last = ts;
  if (lesson) {
    if (playing) advance(dt);
    updateGuide();
    lanes.draw(t, shown, gradeOf, ts / 1000);
    overview.draw(t, lesson, sel < 0 ? null : range, gradeOf);
    $('clock').textContent = `${mmss(t)} / ${mmss(lesson.duration)}`;
  }
  requestAnimationFrame(frame);
}

/* ---------- HUD and sidebar ---------- */
function renderHud(bump = false) {
  const s = scorer.stats(), live = runClosed ? 0 : s.xp;
  $('acc').textContent = s.judged && !runClosed ? `${Math.round(100 * s.accuracy)} %` : '-';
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
  const d = today(), n = streak(progress.days, d);
  $('streak').textContent = n;
  $('streakunit').textContent = n > 1 ? 'jours' : 'jour';
  $('week').innerHTML = week(progress.days, d)
    .map((w) => `<div class="${w.done ? 'ok' : ''} ${w.isToday ? 'today' : ''}"><i></i>${w.label}</div>`).join('');
}

function renderPath() {
  const ol = $('lessons');
  ol.replaceChildren(...path.map((id, k) => {
    const li = document.createElement('li'), b = document.createElement('button');
    const stars = progress.lessons[id]?.stars ?? 0, open = isUnlocked(progress, path, id), now = lesson?.id === id;
    b.type = 'button';
    b.className = `lesson${now ? ' now' : stars ? ' done' : ''}${open ? '' : ' locked'}`;
    const st = !open ? icon('lock') : stars && !now ? icon('check') : k + 1;
    b.innerHTML = `<span class="st">${st}</span><div><b></b>${stars ? `<small class="stars" aria-label="${stars} sur 3 étoiles">${starsHtml(stars)}</small>` : ''}${now ? '<span class="hint"></span><div class="prog"><i id="runprog"></i></div>' : ''}</div>`;
    b.querySelector('b').textContent = titles[id] ?? `Leçon ${k + 1}`;
    if (now) { b.setAttribute('aria-current', 'step'); b.querySelector('.hint').textContent = lesson.instruction; }
    if (!open) { b.setAttribute('aria-disabled', 'true'); b.title = LOCKED; }
    b.onclick = () => { if (open && !now) openLesson(id); };
    li.append(b);
    return li;
  }));
}

function renderChips() {
  const names = ['Tout', ...lesson.sections.map((s) => s.name)];
  $('chips').replaceChildren(...names.map((name, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = name;
    b.setAttribute('aria-pressed', k - 1 === sel);
    b.onclick = () => selectRange(k - 1);
    return b;
  }));
}

/* ---------- Lessons ---------- */
async function openLesson(id) {
  setPlaying(false);
  try {
    lesson = await loadLesson(BASE, id, tuning);
  } catch {
    $('subtitle').textContent = 'Impossible de charger la leçon. Vérifiez la connexion, puis rechargez la page.';
    return;
  }
  const label = `Leçon ${lessonIndex() + 1}`;
  $('subtitle').textContent = `${label} · ${lesson.title}`;
  $('mllesson').replaceChildren(Object.assign(document.createElement('b'), { textContent: label }), ` · ${lesson.title}`);
  setBpm(lesson.bpm);
  sel = -1;
  renderChips();
  renderPath();
  selectRange(-1);
}

async function start() {
  renderStreak();
  renderHud();
  try {
    [tuning, path] = await Promise.all([loadTuning(BASE, TUNING), loadPath(BASE)]);
  } catch {
    $('subtitle').textContent = "Impossible de charger l'application. Vérifiez la connexion, puis rechargez la page.";
    return;
  }
  $('mltuning').textContent = tuning.name;
  ring = createRing($('ring'), tuning);
  lanes = createLanes($('lanes'), tuning, C, reduce);
  overview = createOverview($('map'), tuning, C);
  bindPointer($('ring'), press);
  keys = keyMap(tuning);
  bindKeys(keys.codes, press, togglePlay);
  fillKeyHelp();

  const midi = createMidi(tuning, press, midiState);
  $('midi').onclick = () => { if (!disabled($('midi'))) midi.connect(); };

  // Titles for the path. A missing file only costs its title.
  await Promise.all(path.map((id) => fetch(`${BASE}/lessons/${id}/lesson.json`)
    .then((r) => r.json()).then((m) => { titles[id] = m.title; }).catch(() => {})));
  const current = path.find((id) => isUnlocked(progress, path, id) && (progress.lessons[id]?.stars ?? 0) < 3) ?? path[0];
  await openLesson(current);
  $('play').focus({ preventScroll: true }); // No jump to the transport on a phone.
  requestAnimationFrame(frame);
}

function midiState(state, names) {
  const b = $('midi'), connected = state === 'connected';
  $('miditxt').textContent = connected ? 'Clavier MIDI' : state === 'unsupported' ? 'MIDI non disponible' : 'Connecter un clavier MIDI';
  b.querySelector('.dot').hidden = !connected;
  if (state === 'unsupported') b.setAttribute('aria-disabled', 'true');
  b.title = {
    unsupported: 'Ce navigateur ne prend pas en charge le Web MIDI. Utilisez Chrome ou Edge.',
    idle: "Demander l'accès au clavier MIDI",
    denied: "Accès MIDI refusé. Autorisez-le dans les réglages du site, puis cliquez à nouveau.",
    none: 'Aucun clavier MIDI détecté. Branchez un clavier.',
    connected: names,
  }[state];
}

async function fillKeyHelp() {
  const printed = await printedKeys([...keys.codes.keys()]);
  for (const hand of ['left', 'right']) {
    $(hand === 'left' ? 'keysleft' : 'keysright').innerHTML = keys[hand].map(({ code, string }) => {
      const s = tuning.strings[string];
      const key = printed.get(code).replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
      return `<li><kbd>${key}</kbd><span class="${hand === 'left' ? 'lh' : 'rh'}">${s.name}<sub>${s.octave}</sub></span></li>`;
    }).join('');
  }
}

/* ---------- Controls ---------- */
$('play').onclick = togglePlay;
$('restart').onclick = () => { if (lesson) seek(range.start); };
$('loop').onclick = (e) => { loop = !loop; e.currentTarget.setAttribute('aria-pressed', loop); };
$('wait').onclick = (e) => {
  if (disabled(e.currentTarget)) return;
  wait = !wait;
  e.currentTarget.setAttribute('aria-pressed', wait);
};
$('listen').onclick = () => {
  if (lesson) setListen(!listen);
};
$('sound').onclick = (e) => {
  audio.on = !audio.on;
  e.currentTarget.setAttribute('aria-pressed', audio.on);
  setIcon(e.currentTarget, audio.on ? 'vol' : 'mute');
};
$('slower').onclick = (e) => { if (lesson && !disabled(e.currentTarget)) setBpm(bpm - 4); };
$('faster').onclick = (e) => { if (lesson && !disabled(e.currentTarget)) setBpm(bpm + 4); };
$('again').onclick = () => { seek(range.start); setPlaying(true); };
$('next').onclick = (e) => { if (!disabled(e.currentTarget)) openLesson(path[lessonIndex() + 1]); };
$('map').addEventListener('pointerdown', (e) => {
  if (!lesson) return;
  const time = overview.timeAt(e.clientX, lesson.duration);
  if (time < range.start || time >= range.end) selectRange(-1);
  seek(time);
});

// The first user gesture starts the sound (browsers block audio before it).
const unlock = () => { if (tuning) audio.unlock(tuning.strings.map((s) => s.midi)); };
addEventListener('pointerdown', unlock, true);
addEventListener('keydown', unlock, true);
// Bank the XP of an open run when the page closes. A new run goes on if the page comes back.
addEventListener('pagehide', () => { if (lesson && !runClosed) { closeRun(false); newRun(t); } });

start();
