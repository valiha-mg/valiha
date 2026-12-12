// Teacher studio page: drafts, overview, editor, playback, learner preview, import, export, autosave.
import { loadTuning, loadPath, COMMENT_MAX, CREDIT_MAX } from './lesson.js';
import { LYRIC_MAX } from './lyrics.js';
import { KEYS, noteLabel } from './tuning.js';
import { createAudio, SOUNDS, soundOf } from './audio.js';
import { createOverview, createLanes } from './lanes.js';
import { createRing } from './ring.js';
import { createRadial } from './radial.js';
import { firstGroup, CHORD } from './score.js';
import { isTextField, createMidi } from './input.js';
import { createRoll, chain, selText, repeatSpan, movedIndex, withLayer } from './studio-roll.js';
import {
  STORE_KEY, PREVIEW_KEY, BPM_MIN, BPM_MAX, INSTRUCTION_MAX, newDraft, slugify, createHistory, setMeta, setSections,
  sectionsOverlap, songEnd, notesRange, validate, draftToLesson, loadStore, saveStore, STRUM_MS,
  addNotes, removeNotes, cleanNotes, nextId, snap, setComments, setLyrics, fmtRange, fmtAt, barBeat, pitchOrder, ARRIVALS, clean, fmtBeat,
  expand, blockSpan, repeatNotes, repeatBlocks, makeMotif, placeMotif, motifFromTemplate, detachBlock, renameMotif,
  removeMotif, inMotif, repriseSection, moveSection, arpeggioNotes, addArpeggio, chordsToArpeggio, addTemplate,
  removeTemplate, MOTIF_MAX, renameTemplate, itemKey, readKey, findItem, toggleFav, pushRecent, RECENT_MAX, setLayer,
  applyLayers,
} from './studio-model.js';
import { openMic, micProblem, micPerf } from './mic.js';
import { createHearing } from './hear.js';
import { loadInstruments } from './instruments.js';
import {
  takeGroups, attackBeat, addSound, ignored, clickStrings, hearingPitches, EARLY, ONSET_GROUP, keyBeat, keyLength,
} from './studio-capture.js';
import {
  readMidi, bestShift, bestKey, fitCount, mapNotes, draftToMidi, lessonJson, lessonMeta, lessonToDraft, zipStore, toBase64,
} from './studio-midi.js';
import { shareUrl } from './disks.js';
import { getTake, putTake, deleteTake } from './takes.js';
import { t, tn, lang, translatePage } from './i18n.js';
import { mountFeedback } from './feedback.js';

translatePage(); // Before any code reads or writes text of the page.
document.querySelector('#grid optgroup').label = t('Triolets'); // translatePage does not read the label attribute.
for (const a of ['title', 'aria-label']) document.getElementById('undo').setAttribute(a, t('Annuler|défaire')); // Not "Cancel".

const BASE = '.';
const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = matchMedia('(min-width: 900px)'); // Below: read only, with export.
const big = matchMedia('(min-width: 1280px)'); // From here the right column is a column; below, it opens over the roll.
// "label : text" ("label: text" in English).
const lead = (label, text) => t('{label} : {text}', { label, text });
const lower = (s) => s && `${s[0].toLowerCase()}${s.slice(1)}`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const BPM_ERROR = t('Le tempo de base est un nombre entier de {min} à {max} bpm.', { min: BPM_MIN, max: BPM_MAX });
// The message line of a form field: a short text that fits one line of a half column (the full text in the title).
const SHORT = {
  title: t('Titre requis.'), id: t('Minuscules, chiffres et tirets.'), bpm: t('Entier de {min} à {max}.', { min: BPM_MIN, max: BPM_MAX }),
  instruction: t('{n} caractères au plus.', { n: INSTRUCTION_MAX }), author: t('Auteur requis.'), source: t('Source requise.'),
  artist: t('{n} caractères au plus.', { n: CREDIT_MAX }), origin: t('{n} caractères au plus.', { n: CREDIT_MAX }),
  recording: t('Commence par https://.'), lyricsSource: t('Source requise.'),
};

/* ---------- State ---------- */
let tuning = null, roll = null, overview = null, ring = null, radial = null, lanes = null, hist = null, lessonMemo = null;
let store = loadStore();
const view = store.view; // { tool, layer, grid, snap, strumMs, preview, panel, zoom, arrival, chip, sort, arp }, kept in the store.
let playing = false, loop = false, metro = false, playhead = 0, section = -1, playFrom = 0; // playFrom: beat where the sound started.
let checks = { errors: [], warnings: [] }, warnIds = new Set();
const touched = new Set(); // Form fields that show their error.
let saveTimer = 0, saveFailed = false, lastStamp = 0;
let settings = { micGain: 1, micLatencyMs: 0 }; // Settings of the learner app (valiha.settings.v1): microphone, preview.
const audio = createAudio();
const draft = () => hist?.draft ?? null;
const EMPTY = newDraft(0); // What the roll reads when no draft is open.
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1)); // Unique draft keys.
const lesson = () => (lessonMemo ??= draftToLesson(draft(), tuning));
// The notes of a draft as the learner gets them: the free notes and the notes of the blocks (expand).
const notesOf = (d) => (tuning ? expand(d, tuning).notes : d.notes);
let fullD = null, fullV = null;
const full = () => {
  const d = draft();
  if (d !== fullD) { fullD = d; fullV = d && expand(d, tuning); }
  return fullV;
};
// Motif edit mode: the block whose motif the roll edits, or null. The roll then edits cur(): the motif notes seen at
// the place of this block, with the motif note ids. Each command goes through inMotif (run), so that all the blocks
// of the motif follow.
let motifEdit = null, curD = null, curB = null, curV = null;
function cur() {
  const d = draft();
  if (!d || motifEdit === null) return d;
  if (d !== curD || motifEdit !== curB) {
    curD = d;
    curB = motifEdit;
    curV = { ...d, notes: full().notes.filter((n) => n.from?.block === motifEdit)
      .map((n) => withLayer({ id: n.from.note, string: n.string, beat: n.beat, length: n.length }, n.layer)) };
  }
  return curV;
}
const blocksOf = (d) => d?.blocks ?? [];
const motifsOf = (d) => d?.motifs ?? [];

/* ---------- Key of the draft: Do or Sol ---------- */
// tunings: the tuning of each key (KEYS), loaded at start. `tuning` is the tuning of the open draft. ponytail: the roll,
// the overview, the preview and the MIDI keyboard keep the object `tuning` and its strings array, so useTuning copies
// the strings of the key into it. Both keys have the same strings in the same pitch order and hands: only the note of
// the fa strings changes (fa or fa♯). A key with other strings would need these parts made again.
const tunings = {};
const tuningOf = (id) => tunings[id] ?? tunings['valiha-16'];
function useTuning(id) {
  const src = tuningOf(id);
  if (!tuning || tuning.id === src.id) return;
  tuning.id = src.id;
  tuning.name = src.name;
  src.strings.forEach((s, i) => Object.assign(tuning.strings[i], s));
  fullD = curD = null;
  lessonMemo = null;
  ring = createRing($('ring'), tuning, { name: [$('hudname')], hand: [$('hudhand')] }); // The ring writes the note names once.
  renderRoots();
  if (mic) hearWith(); // The microphone listens for the new pitches.
}

/* ---------- Theme and canvas colours ---------- */
// C: the page tokens (roll, radial notes of the preview). O: the paper tokens of the overview strip (studio.css).
const C = {}, O = {};
const NOTES = ['do', 'sol', 're', 'la', 'mi', 'si', 'fa'].map((n) => `note-${n}`);
const dark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => { const th = document.documentElement.dataset.theme; return th ? th === 'dark' : dark.matches; };
function readTokens() {
  const cs = getComputedStyle(document.documentElement), os = getComputedStyle($('ovstrip'));
  for (const k of ['bg', 'surface', 'surface-2', 'line', 'fg', 'muted', 'bamboo', 'left', 'right', 'tube', 'on-accent', 'glow', 'blade', 'lane',
    ...NOTES]) C[k] = cs.getPropertyValue(`--${k}`).trim();
  for (const k of ['fg', 'bamboo', ...NOTES]) O[k] = os.getPropertyValue(`--${k}`).trim();
  // The lamp button names the theme that it gives, as in the learner app.
  const label = isDark() ? t('Éteindre la lampe (mode clair)') : t('Allumer la lampe (mode sombre)');
  $('theme').title = label;
  $('theme').setAttribute('aria-label', label);
  if (hist) roll?.invalidate();
}
// Theme, hand palette and the display settings of the preview (effects, hand guide, hand pictures, arrival).
async function applyTheme() {
  try {
    const { loadSettings, applySettings } = await import('./settings.js');
    settings = loadSettings();
    applySettings(settings, document.documentElement);
  } catch {
    // No settings module or no storage: the system theme stays.
  }
  $('app').classList.toggle('no-fx', settings.effects === false);
  $('app').classList.toggle('no-hands', settings.handGuide === false);
  $('app').classList.toggle('no-handpics', settings.handPictures === false);
  audio.sound = settings.sound; // Unknown or none: "Standard".
  renderSound();
  readTokens();
}
// Saves some settings of the learner app (sound, octave of the MIDI keyboard): both pages use them.
async function saveSetting(patch) {
  Object.assign(settings, patch);
  try {
    const { loadSettings, saveSettings } = await import('./settings.js');
    saveSettings({ ...loadSettings(), ...patch });
  } catch {
    // No settings module or no storage: this page only.
  }
}
dark.addEventListener('change', readTokens);
addEventListener('storage', (e) => { if (e.key === 'valiha.settings.v1') applyTheme(); });
// The lamp: the other theme than the one on the screen, saved in the settings of the learner app (both pages use it).
$('theme').onclick = async () => {
  const theme = isDark() ? 'light' : 'dark';
  try {
    const { loadSettings, saveSettings } = await import('./settings.js');
    saveSettings({ ...loadSettings(), theme });
  } catch {
    document.documentElement.dataset.theme = theme; // No settings module: this page only.
  }
  await applyTheme();
};

// "Son du valiha": the setting `sound` of the learner app (both pages use it). The menu has the sounds and "Écouter";
// it stays open, so that the teacher compares the sounds.
function renderSound() {
  const label = t('Son du valiha : {name}', { name: t(soundOf(audio.sound).name) });
  $('soundbtn').title = label;
  $('soundbtn').setAttribute('aria-label', label);
}
// Do 4, mi 4, sol 4, do 5, as "Écouter" in the settings of the learner app.
function listenSound() {
  unlock();
  const at = audio.now + 0.05;
  [60, 64, 67, 72].forEach((p, k) => audio.pluck(p, 100, at + k * 0.28));
}
$('soundbtn').onclick = (e) => {
  const m = $('soundmenu'), item = (role, text, fn) => {
    const b = h('button', { type: 'button', onclick: fn }, h('span', { textContent: text }), h('kbd'));
    b.setAttribute('role', role);
    return b;
  };
  const check = () => {
    for (const b of m.querySelectorAll('[data-sound]')) {
      const on = b.dataset.sound === audio.sound;
      b.setAttribute('aria-checked', String(on));
      b.lastChild.replaceWith(on ? icon('check') : h('kbd'));
    }
  };
  const label = h('p', { className: 'st-menu-label', textContent: t('Son du valiha') });
  label.setAttribute('aria-hidden', 'true');
  m.replaceChildren(label, ...SOUNDS.map((x) => {
    const b = item('menuitemradio', t(x.name), () => {
      audio.sound = x.id;
      saveSetting({ sound: x.id });
      renderSound();
      check();
      listenSound();
    });
    b.dataset.sound = x.id;
    return b;
  }), h('hr'), item('menuitem', t('Écouter'), listenSound));
  check();
  openMenuAt(m, e.currentTarget);
};

/* ---------- Small view helpers ---------- */
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}
function icon(id) {
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg class="i"><use href="#i-${id}"/></svg>`;
  return tpl.content.firstChild;
}
function ibtn(id, label, onclick) {
  const b = h('button', { type: 'button', className: 'ibtn', title: label, onclick }, icon(id));
  b.setAttribute('aria-label', label);
  return b;
}
function setDisabled(btn, off, why, label) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
  btn.title = off ? why : label;
  if (btn.classList.contains('ibtn')) btn.setAttribute('aria-label', btn.title);
}
const disabled = (btn) => btn.getAttribute('aria-disabled') === 'true';
function setIcon(btn, id) { btn.querySelector('use').setAttribute('href', `#i-${id}`); }
// A message line (.err): one line of fixed height, the full text in its title.
function setErr(el, short, full = short) {
  el.textContent = short;
  el.title = full;
}
// Arrow keys in a segmented control (tabs or radios): the next item is chosen and gets the focus.
function arrows(group, pick) {
  group.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const list = [...group.querySelectorAll('[role="tab"], [role="radio"]')];
    const i = list.findIndex((b) => b.matches('[aria-selected="true"], [aria-checked="true"]')), next = list[(i + d + list.length) % list.length];
    pick(next);
    next.focus();
  });
}
// A radio group: the item that `on` gives is checked and takes the Tab key.
function checkRadios(group, on) {
  for (const b of group.children) {
    b.setAttribute('aria-checked', String(on(b)));
    b.tabIndex = on(b) ? 0 : -1;
  }
}
// Shows the panel of a tab (aria-controls) and hides the panels of the other tabs of its list.
function showTab(tab) {
  for (const x of tab.parentElement.querySelectorAll('[role="tab"]')) {
    const on = x === tab;
    x.setAttribute('aria-selected', String(on));
    x.tabIndex = on ? 0 : -1;
    $(x.getAttribute('aria-controls')).hidden = !on;
  }
}
for (const x of document.querySelectorAll('.st-qtabs [role="tab"], .st-keytabs [role="tab"]')) x.onclick = () => showTab(x);
for (const g of document.querySelectorAll('.st-qtabs, .st-keytabs')) arrows(g, showTab);
mountFeedback($('keys-report'), 'studio'); // Tab "Signaler" of the help.

let toastTimer = 0;
function toast(text, action = null) {
  $('toasttxt').textContent = text;
  const b = $('toastbtn');
  b.hidden = !action;
  b.onclick = () => { $('toast').hidden = true; action(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 6000 : 4000);
}

function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type })), a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Drafts and autosave ---------- */
const latest = () => [...store.drafts].sort((a, b) => b.updated.localeCompare(a.updated))[0] ?? null;

function putDraft(d) {
  const v = { ...d, updated: new Date().toISOString() }, i = store.drafts.findIndex((x) => x.uid === d.uid);
  if (i < 0) store.drafts.push(v); else store.drafts[i] = v;
}
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 500); }
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (saveStore(store)) {
    saveFailed = false;
    $('savestate').textContent = t('Enregistré sur cet appareil à {time}', { time: new Date().toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) });
    return;
  }
  $('savestate').textContent = t('Non enregistré');
  if (!saveFailed) toast(t("Le brouillon n'a pas pu être enregistré : l'espace de stockage est plein ou bloqué. Exportez la leçon."));
  saveFailed = true;
}
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
// The learner app adds drafts ("Garder ce que je viens de jouer"): they join the list, so that the next save keeps them.
addEventListener('storage', (e) => {
  if (e.key !== STORE_KEY) return;
  const known = new Set(store.drafts.map((d) => d.uid)), added = loadStore().drafts.filter((d) => !known.has(d.uid));
  if (!added.length) return;
  store.drafts.push(...added);
  refresh();
});

function openDraft(uid) {
  const d = store.drafts.find((x) => x.uid === uid) ?? null, prev = store.open;
  stopCapture();
  stop();
  closeArp();
  if (editing) $('notepop').hidePopover();
  if (lyricEdit) $('lyricpop').hidePopover();
  if (naming) $('namepop').hidePopover();
  motifEdit = null;
  lastTake = [];
  ghost = null;
  hist = d ? createHistory(d) : null;
  store.open = d?.uid ?? null;
  if (d) store = pushRecent(store, itemKey('lesson', d.uid));
  playhead = 0;
  section = -1;
  touched.clear();
  $('savestate').textContent = '';
  roll?.reset();
  loadTakeSound(store.open);
  refresh();
  if (store.open !== prev) scheduleSave();
}

// A new draft opens in the editor: the explorer closes, unless keep (a copy made in the explorer).
function addDraft(d, message, keep = false) {
  store.drafts.push(d);
  if (!keep) toggleExplorer(false);
  openDraft(d.uid);
  saveNow();
  if (message) toast(message);
}

function newLesson() {
  addDraft({ ...newDraft(stamp()), author: latest()?.author ?? '' });
  selectTab('lesson');
  $('f-title').focus();
}

// The copy opens; "Annuler" takes it away and opens the draft again. Returns the uid of the copy.
function duplicateDraft(uid) {
  const d = store.drafts.find((x) => x.uid === uid), copy = {
    ...structuredClone(d), uid: `d-${stamp()}`,
    title: d.title ? t('{title} (copie)', { title: d.title }) : '', id: d.id ? `${d.id}-copie`.slice(0, 40) : '',
  };
  addDraft(copy, '', true);
  toast(t('Brouillon dupliqué'), () => {
    const i = store.drafts.findIndex((x) => x.uid === copy.uid);
    if (i >= 0) store.drafts.splice(i, 1);
    openDraft(uid);
    saveNow();
  });
  return copy.uid;
}

// A new title (the id follows it while it follows the title, setMeta). The open draft: one command of its history.
// Another draft: a toast with "Annuler".
function renameDraft(uid, title) {
  if (uid === draft()?.uid) return commit(setMeta('title', title));
  const old = store.drafts.find((x) => x.uid === uid), next = setMeta('title', title).apply(old);
  if (next === old) return;
  putDraft(next);
  saveNow();
  refresh();
  toast(t('Leçon renommée.'), () => {
    const i = store.drafts.findIndex((x) => x.uid === uid);
    if (i >= 0) store.drafts[i] = old;
    saveNow();
    refresh();
  });
}

function askDelete(uid) {
  const d = store.drafts.find((x) => x.uid === uid), dlg = $('dlg-delete');
  $('deltext').textContent = t('« {title} » sera retiré de cet appareil.', { title: d.title.trim() || t('Sans titre') });
  dlg.returnValue = '';
  dlg.onclose = () => { if (dlg.returnValue === 'delete') removeDraft(uid); };
  dlg.showModal();
}

// The take of the draft goes too; "Annuler" puts it back.
function removeDraft(uid) {
  const i = store.drafts.findIndex((x) => x.uid === uid);
  const [d] = store.drafts.splice(i, 1);
  const sound = getTake(uid).then(async (x) => { if (x) await deleteTake(uid); return x; }).catch(() => null);
  if (draft()?.uid === uid) openDraft(latest()?.uid);
  else refresh();
  saveNow();
  toast(t('Brouillon supprimé'), async () => {
    store.drafts.splice(Math.min(i, store.drafts.length), 0, d);
    saveNow();
    const x = await sound;
    if (x) await putTake(uid, x).catch(() => {});
    openDraft(d.uid);
  });
}

/* ---------- Edits ---------- */
// Every change of the draft goes through a command: one undo step each.
function commit(cmd) {
  if (!hist || !wide.matches || !hist.push(cmd)) return false;
  changed();
  return true;
}
// A command of the roll: in motif edit mode it changes the motif of the open block.
const run = (cmd) => commit(motifEdit === null ? cmd : inMotif(cmd, motifEdit, tuning));
function changed() {
  ghost = null;
  if (editing) $('notepop').hidePopover(); // Its comment index may change.
  if (lyricEdit) $('lyricpop').hidePopover(); // Its line index may change.
  putDraft(hist.draft);
  scheduleSave();
  refresh();
}
function undo() { if (hist?.undo()) changed(); }
function redo() { if (hist?.redo()) changed(); }

/* ---------- Render ---------- */
function refresh() {
  const d = draft();
  $('app').classList.toggle('nodraft', !d);
  lessonMemo = null;
  if (d) useTuning(d.tuning); // Opening a draft, or undo of "Accord", changes the key.
  checks = d ? validate(d, tuning) : { errors: [], warnings: [] };
  warnIds = new Set(checks.warnings.flatMap((w) => w.ids));
  if (d && section >= d.sections.length) section = -1;
  if (motifEdit !== null && !blocksOf(d).some((b) => b.id === motifEdit)) motifEdit = null; // Undo took its block away.
  renderMotifs();
  renderItems();
  renderHeader();
  renderNarrow();
  if (!d) return;
  renderForm();
  renderSections();
  renderComments();
  renderLyrics();
  renderOverview();
  renderToolbar();
  renderBanner();
  shownBar = ''; // Names and counts of the floating bars may change.
  roll.invalidate();
  roll.refreshHint();
}

function renderHeader() {
  const d = draft(), n = checks.warnings.length;
  const title = d ? d.title.trim() || t('Sans titre') : '';
  $('doctitle').textContent = title;
  $('doctitle').title = title;
  document.title = d ? t('{title}, studio Valiha', { title }) : t('Studio Valiha');
  $('checks').hidden = !n;
  $('checksn').textContent = n;
  $('checkstxt').textContent = tn(n, '{n} point à vérifier', '{n} points à vérifier');
  $('checks').title = t('Aller au point suivant');
  setDisabled($('exportbtn'), !d, t("Ouvrez ou créez une leçon pour l'exporter."), t('Exporter la leçon'));
  setDisabled($('previewbtn'), !d, t("Ouvrez ou créez une leçon pour voir l'aperçu élève."), t('Aperçu élève'));
  setDisabled($('panelbtn'), !d, t('Ouvrez ou créez une leçon pour la régler.'), t('Réglages de la leçon'));
  setDisabled($('trybtn'), !full()?.notes.length, d ? t('Ajoutez au moins une note pour essayer la leçon.') : t("Ouvrez ou créez une leçon pour l'essayer."), t("Essayer dans l'appli élève"));
}

// A small picture of notes (a draft, a motif, a template): one line per note, high strings at the top, in the colour
// of its hand, `end` beats wide. Kept per object (key): a saved change gives a new object.
const thumbs = new WeakMap();
function thumb(key, notes, end) {
  if (!thumbs.has(key)) {
    const S = tuning?.strings ?? [], { rank } = pitchOrder({ strings: S });
    const x = (b) => (2 + (b / end) * 36).toFixed(1), top = Math.max(1, S.length - 1);
    const tpl = document.createElement('template');
    tpl.innerHTML = `<svg class="st-thumb" viewBox="0 0 40 28" aria-hidden="true">${notes.filter((n) => S[n.string]).map((n) =>
      `<rect class="${S[n.string].hand}" x="${x(n.beat)}" y="${(2.5 + ((top - rank[n.string]) / top) * 22).toFixed(1)}" width="${Math.max(1, (n.length / end) * 36).toFixed(1)}" height="1.6" rx=".8"/>`).join('')}</svg>`;
    if (!tuning) return tpl.content.firstChild; // The strings are not loaded yet: an empty picture, not kept.
    thumbs.set(key, tpl.content.firstChild);
  }
  return thumbs.get(key).cloneNode(true);
}
// A motif or a template: its notes over its length.
const motifThumb = (m) => thumb(m, m.notes, Math.max(m.length, ...m.notes.map((n) => n.beat + n.length)));

function renderNarrow() {
  const d = draft();
  $('narrowdraft').hidden = !d;
  if (!d) return;
  $('nd-title').textContent = d.title.trim() || t('Sans titre');
  $('nd-meta').textContent = t('{notes}, {sections}, {bpm} bpm', {
    notes: tn(notesOf(d).length, '{n} note', '{n} notes'), sections: tn(d.sections.length, '{n} passage', '{n} passages'), bpm: d.bpm,
  });
  $('nd-instruction').textContent = d.instruction;
}

function renderToolbar() {
  setDisabled($('undo'), !hist.canUndo, t('Rien à annuler'), t('Annuler : {action}', { action: hist.undoLabel }));
  setDisabled($('redo'), !hist.canRedo, t('Rien à rétablir'), t('Rétablir : {action}', { action: hist.redoLabel }));
  renderPlay();
  renderZoom();
}
function renderPlay() {
  if (!hist) return;
  setIcon($('play'), playing ? 'pause' : 'play');
  setDisabled($('play'), !full().notes.length || mode !== 'off',
    mode !== 'off' ? t('Arrêtez la saisie au valiha pour écouter.') : t('Ajoutez des notes pour écouter la leçon.'), playing ? t('Pause') : t('Écouter'));
}
function renderZoom() {
  setDisabled($('zoomin'), !roll.canZoom(2), t('Zoom maximum atteint'), t('Zoom avant'));
  setDisabled($('zoomout'), !roll.canZoom(0.5), t('Zoom minimum atteint'), t('Zoom arrière'));
}

/* ---------- Lesson form ---------- */
const SONG = ['artist', 'origin', 'recording', 'lyricsSource']; // The song card fields, in the tab "Paroles".
const FORM = ['title', 'id', 'instruction', 'bpm', 'beatsPerBar', 'author', 'source', ...SONG];
const field = (k) => $(k === 'beatsPerBar' ? 'f-bar' : `f-${k}`);
const bpmText = () => {
  const v = Number(field('bpm').value);
  return Number.isInteger(v) && v >= BPM_MIN && v <= BPM_MAX ? '' : BPM_ERROR;
};

function renderForm() {
  const d = draft();
  for (const k of FORM) if (field(k) !== document.activeElement) field(k).value = d[k];
  checkRadios($('f-key'), (b) => b.dataset.tuning === tuning.id);
  renderCount();
  renderErrors();
}
// "Accord" (Do or Sol): one command. The notes stay on their strings, so the fa notes become fa♯ notes and back.
for (const b of $('f-key').children) b.onclick = () => commit(setMeta('tuning', b.dataset.tuning));
arrows($('f-key'), (b) => b.click());
function renderCount() {
  const n = field('instruction').value.length;
  $('instrcount').textContent = `${n} / ${INSTRUCTION_MAX}`;
  $('instrcount').classList.toggle('over', n > INSTRUCTION_MAX);
}
function renderErrors() {
  for (const k of ['title', 'id', 'bpm', 'instruction', 'author', 'source', ...SONG]) {
    const text = !touched.has(k) ? '' : k === 'bpm' ? bpmText() : checks.errors.find((e) => e.field === k)?.text ?? '';
    setErr($(`e-${k}`), text && SHORT[k], text);
    field(k).setAttribute('aria-invalid', String(Boolean(text)));
  }
}
$('panel-lesson').addEventListener('submit', (e) => e.preventDefault());
const onField = (e) => {
  const k = e.target.name;
  if (!FORM.includes(k) || !hist) return;
  touched.add(k);
  let v = e.target.value;
  if (k === 'bpm') {
    if (bpmText()) return renderErrors();
    v = Number(v);
  }
  if (k === 'beatsPerBar') v = Number(v);
  if (k === 'id' || k === 'recording') v = v.trim();
  if (!commit(setMeta(k, v))) renderErrors();
};
const onLeave = (e) => {
  if (!FORM.includes(e.target.name) || !hist) return;
  touched.add(e.target.name);
  renderErrors();
};
for (const x of ['panel-lesson', 'panel-lyrics']) {
  $(x).addEventListener('change', onField);
  $(x).addEventListener('focusout', onLeave);
}
field('instruction').addEventListener('input', renderCount);

/* ---------- Tabs ---------- */
const TABS = ['lesson', 'sections', 'comments', 'lyrics'];
function selectTab(name) {
  if (!sideOn('panel')) toggleSide('panel', true); // The tabs are in the lesson panel.
  showTab($(`tab-${name}`));
}
for (const x of TABS) $(`tab-${x}`).onclick = () => selectTab(x);
arrows($('tab-lesson').parentElement, (tab) => selectTab(tab.id.slice(4)));

/* ---------- Sections (passages) ---------- */
function selectSection(k) {
  section = k;
  const s = draft().sections[k];
  if (s) { playhead = s.startBeat; roll.reveal(s.startBeat); }
  renderSections();
  renderOverview();
  roll.invalidate();
}

function renderSections() {
  const d = draft(), list = $('seclist'), active = document.activeElement;
  const focus = list.contains(active) ? { k: active.closest('li')?.dataset.k, name: active.name } : null;
  $('nosections').hidden = d.sections.length > 0;
  $('secunit').hidden = !d.sections.length;
  const num = (name, value, label) => {
    const el = h('input', { type: 'number', name, value, min: 0, step: view.grid });
    el.setAttribute('aria-label', label);
    return el;
  };
  const head = h('li', { className: 'st-sec head' }, h('span', { textContent: t('Nom') }), h('span', { textContent: t('Début|passage') }), h('span', { textContent: t('Fin') }));
  head.setAttribute('aria-hidden', 'true');
  list.replaceChildren(...(d.sections.length ? [head] : []),
  ...d.sections.map((s, k) => {
    const name = h('input', { name: 'name', value: s.name, autocomplete: 'off' });
    name.setAttribute('aria-label', t('Nom du passage {n}', { n: k + 1 }));
    const on = section === k;
    const loopBtn = ibtn('loop', on ? t('Arrêter la boucle sur ce passage') : t('Lire ce passage en boucle'), () => selectSection(on ? -1 : k));
    loopBtn.setAttribute('aria-pressed', String(on));
    const L = s.endBeat - s.startBeat, prev = d.sections[k - 1], next = d.sections[k + 1], nm = (x, j) => x.name.trim() || t('Passage {n}', { n: j + 1 });
    const acts = h('div', { className: 'st-secacts' },
      textBtn('copyplus', t('Reprendre|passage'), !(L > 0), t('La fin du passage doit venir après son début.'),
        t('Reprendre : ses notes deviennent un motif, et une copie liée se pose juste après. La suite du morceau se décale de {beats} temps.', { beats: fmtBeat(L) }), () => reprise(k)),
      textBtn('up', t('Monter'), !prev, t('Ce passage est déjà le premier.'),
        t('Monter : le passage et ses notes passent avant « {name} ».', { name: prev ? nm(prev, k - 1) : '' }), () => moveSec(k, k - 1)),
      textBtn('down', t('Descendre'), !next, t('Ce passage est déjà le dernier.'),
        t('Descendre : le passage et ses notes passent après « {name} ».', { name: next ? nm(next, k + 1) : '' }), () => moveSec(k, k + 1)));
    const li = h('li', { className: `st-sec${on ? ' now' : ''}` }, name,
      num('startBeat', s.startBeat, t('Début du passage {n}, en temps', { n: k + 1 })), num('endBeat', s.endBeat, t('Fin du passage {n}, en temps', { n: k + 1 })),
      loopBtn, ibtn('trash', t('Supprimer le passage'), () => {
        section = section === k ? -1 : section > k ? section - 1 : section;
        commit(setSections(d.sections.filter((_, j) => j !== k)));
      }), acts);
    li.dataset.k = k;
    return li;
  }));
  if (focus) list.querySelector(`li[data-k="${focus.k}"] [name="${focus.name}"]`)?.focus();
}

$('seclist').addEventListener('change', (e) => {
  const rows = [...$('seclist').querySelectorAll('li.st-sec:not(.head)')];
  const next = rows.map((li) => ({
    name: li.querySelector('[name="name"]').value,
    startBeat: Number(li.querySelector('[name="startBeat"]').value),
    endBeat: Number(li.querySelector('[name="endBeat"]').value),
  }));
  // [short text of the message line, full text]
  const bad = next.some((s) => !Number.isFinite(s.startBeat) || !Number.isFinite(s.endBeat) || s.startBeat < 0)
    ? [t('Début et fin : 0 temps ou plus.'), t('Les débuts et fins sont des nombres de temps, à partir de 0.')]
    : next.some((s) => s.startBeat >= s.endBeat) ? [t('La fin doit suivre le début.'), t("La fin d'un passage doit venir après son début.")]
      : sectionsOverlap(next) ? [t('Les passages se chevauchent.'), t('Les passages ne doivent pas se chevaucher.')] : ['', ''];
  setErr($('e-sections'), ...bad);
  if (bad[0]) {
    e.target.setAttribute('aria-invalid', 'true');
    return;
  }
  commit(setSections(next));
});

// A small button with an icon and a short text. off: inactive, and the tooltip says why.
function textBtn(id, text, off, why, label, fn) {
  const b = h('button', { type: 'button', className: 'btn st-sbtn', onclick: () => { if (!off) fn(); } }, icon(id), h('span', { textContent: text }));
  b.setAttribute('aria-label', text); // The text can hide in a narrow column (studio.css): the name stays.
  setDisabled(b, off, why, label);
  return b;
}
// "Reprendre": a linked repeat of passage k right after it (a new passage after it). The loop follows its passage.
function reprise(k) {
  const was = section;
  if (section > k) section++;
  if (!commit(repriseSection(k))) section = was;
}
// The passage order (Monter, Descendre, drag of a chapter in the overview). The loop follows its passage.
function moveSec(k, to) {
  const was = section;
  section = section < 0 ? -1 : movedIndex(section, k, to);
  if (!commit(moveSection(k, to))) section = was;
}

$('addsection').onclick = () => {
  const d = draft(), start = Math.max(0, ...d.sections.map((s) => s.endBeat));
  if (commit(setSections([...d.sections, { name: t('Passage {n}', { n: d.sections.length + 1 }), startBeat: start, endBeat: start + 2 * d.beatsPerBar }]))) {
    setErr($('e-sections'), '');
    const rows = $('seclist').querySelectorAll('li.st-sec:not(.head) [name="name"]');
    rows[rows.length - 1]?.select();
  }
};

/* ---------- Comments ---------- */
// The comment editor (#notepop, a popover under the pin of the comment): one command per save or delete.
// editing: { k: index in draft.comments, -1 for a new comment, startBeat, endBeat } while it is open.
let editing = null;
function openComment(k, startBeat, endBeat) {
  const c = draft().comments[k];
  editing = { k: c ? k : -1, startBeat: c?.startBeat ?? startBeat, endBeat: c?.endBeat ?? endBeat };
  $('noterange').textContent = fmtRange(editing.startBeat, editing.endBeat, draft().beatsPerBar);
  $('notetext').value = c?.text ?? '';
  $('notedel').hidden = !c;
  renderNote();
  roll.reveal(editing.startBeat);
  const at = roll.pinPoint(editing.startBeat);
  openMenu($('notepop'), at.x - 8, at.y + 4);
  $('notetext').focus();
  roll.invalidate();
}
// A range that has a comment opens it; else a new comment on the range.
function commentRange(start, end) {
  const k = draft().comments.findIndex((c) => Math.abs(c.startBeat - start) < 1e-6 && Math.abs(c.endBeat - end) < 1e-6);
  openComment(k, start, end);
}
// From the list or an error of the export: the playhead goes to the comment, then the editor opens.
function editComment(k) {
  const c = draft().comments[k];
  if (!c) return;
  playhead = c.startBeat;
  openComment(k, c.startBeat, c.endBeat);
}
function renderNote() {
  const n = $('notetext').value.length;
  $('notecount').textContent = `${n} / ${COMMENT_MAX}`;
  setDisabled($('notesave'), !$('notetext').value.trim(), t('Écrivez un commentaire.'), t('Enregistrer'));
}
$('notetext').addEventListener('input', renderNote);
$('notepop').addEventListener('toggle', (e) => {
  if (e.newState === 'open') return;
  editing = null;
  roll?.invalidate();
});
$('notecancel').onclick = () => $('notepop').hidePopover();
$('notesave').onclick = (e) => {
  const text = $('notetext').value.trim();
  if (disabled(e.currentTarget) || !editing) return;
  const { k, startBeat, endBeat } = editing;
  commit(setComments([...draft().comments.filter((_, j) => j !== k), { startBeat, endBeat, text }]));
  $('notepop').hidePopover();
};
$('notedel').onclick = () => {
  const old = draft().comments, k = editing?.k ?? -1;
  $('notepop').hidePopover();
  if (k >= 0 && commit(setComments(old.filter((_, j) => j !== k)))) toast(t('Commentaire supprimé'), () => commit(setComments(old)));
};

function renderComments() {
  const d = draft(), bad = new Map();
  for (const e of checks.errors) if (e.field.startsWith('comment-') && !bad.has(e.field)) bad.set(e.field, e.text);
  $('nocomments').hidden = d.comments.length > 0;
  $('comlist').replaceChildren(...d.comments.map((c, k) => {
    const why = bad.get(`comment-${k}`), b = h('button', { type: 'button', className: 'st-com', onclick: () => editComment(k) },
      h('b', { textContent: c.text.trim() }), h('span', { textContent: fmtRange(c.startBeat, c.endBeat, d.beatsPerBar) }));
    b.title = why ?? c.text.trim();
    if (why) b.append(icon('alert'));
    return h('li', {}, b);
  }));
}

/* ---------- Lyrics ---------- */
// The editor of a line (#lyricpop, the component of the comment editor, under the band at the line start): one command
// per save or delete. lyricEdit: { k: index in draft.lyrics, -1 for a new line } while it is open.
let lyricEdit = null;
function openLyric(k, beat) {
  const l = draft().lyrics[k];
  lyricEdit = { k: l ? k : -1 };
  $('lyrictext').value = l?.text ?? '';
  $('lyrictr').value = l?.translation ?? '';
  $('lyricstart').value = l?.startBeat ?? beat;
  $('lyricstart').step = view.grid;
  $('lyricdel').hidden = !l;
  renderLyricEditor();
  roll.reveal(l?.startBeat ?? beat);
  const at = roll.pinPoint(l?.startBeat ?? beat);
  openMenu($('lyricpop'), at.x - 8, at.y + 4);
  $('lyrictext').focus();
}
// From the list or an error of the export: the playhead goes to the line, then the editor opens.
function editLyric(k) {
  const l = draft().lyrics[k];
  if (!l) return;
  playhead = l.startBeat;
  openLyric(k, l.startBeat);
}
// The start of the editor: a number of beats from 0, not the start of another line. Returns the reason, or ''.
function lyricStartError() {
  const b = Number($('lyricstart').value), k = lyricEdit?.k ?? -1;
  if ($('lyricstart').value === '' || !Number.isFinite(b) || b < 0) return t('Le début est un nombre de temps, à partir de 0.');
  if (draft().lyrics.some((l, j) => j !== k && Math.abs(l.startBeat - b) < 1e-6)) return t('Une autre ligne commence à ce temps.');
  return '';
}
function renderLyricEditor() {
  const n = $('lyrictext').value.length, bad = lyricStartError(), b = Number($('lyricstart').value);
  $('lyriccount').textContent = `${n} / ${LYRIC_MAX}`;
  $('lyricat').textContent = bad ? '' : fmtAt(b, draft().beatsPerBar);
  const why = !$('lyrictext').value.trim() ? t('Écrivez le texte de la ligne.') : bad;
  setDisabled($('lyricsave'), Boolean(why), why, t('Enregistrer'));
}
for (const x of ['lyrictext', 'lyrictr', 'lyricstart']) $(x).addEventListener('input', renderLyricEditor);
$('lyricpop').addEventListener('toggle', (e) => { if (e.newState !== 'open') lyricEdit = null; });
$('lyriccancel').onclick = () => $('lyricpop').hidePopover();
$('lyricsave').onclick = (e) => {
  if (disabled(e.currentTarget) || !lyricEdit) return;
  const { k } = lyricEdit, line = { startBeat: Number($('lyricstart').value), text: $('lyrictext').value.trim(), translation: $('lyrictr').value.trim() };
  commit(setLyrics([...draft().lyrics.filter((_, j) => j !== k), line]));
  $('lyricpop').hidePopover();
};
$('lyricdel').onclick = () => {
  const old = draft().lyrics, k = lyricEdit?.k ?? -1;
  $('lyricpop').hidePopover();
  if (k >= 0 && commit(setLyrics(old.filter((_, j) => j !== k)))) toast(t('Ligne supprimée'), () => commit(setLyrics(old)));
};
// "Ajouter une ligne au curseur": the line at the playhead, on a whole beat. A line that starts there opens.
$('addlyric').onclick = () => {
  const beat = Math.floor(playhead + 1e-6), k = draft().lyrics.findIndex((l) => Math.abs(l.startBeat - beat) < 1e-6);
  playhead = beat;
  openLyric(k, beat);
};
$('lyricsbtn').onclick = () => setView({ lyrics: !view.lyrics });

function renderLyrics() {
  const d = draft(), bad = new Map();
  for (const e of checks.errors) if (e.field.startsWith('lyric-') && !bad.has(e.field)) bad.set(e.field, e.text);
  $('nolyrics').hidden = d.lyrics.length > 0;
  $('lyrlist').replaceChildren(...d.lyrics.map((l, k) => {
    const why = bad.get(`lyric-${k}`), b = h('button', { type: 'button', className: 'st-com', onclick: () => editLyric(k) },
      h('b', { textContent: l.text.trim() }), h('span', { textContent: fmtAt(l.startBeat, d.beatsPerBar) }));
    b.title = why ?? l.text.trim();
    if (why) b.append(icon('alert'));
    return h('li', {}, b);
  }));
}

/* ---------- Playback ---------- */
// The range that plays: the chosen section, else the chosen notes when the loop is on, else the whole lesson.
function playRange() {
  const d = draft(), s = d.sections[section];
  if (s) return { start: s.startBeat, end: s.endBeat };
  const r = loop ? selRange() : null;
  return r ?? { start: 0, end: songEnd(d) + d.bpm / 60 };
}
const loopRange = () => (section >= 0 || (loop && selRange()) ? playRange() : null);
// From the first start to the last end of the selected notes and blocks, or null.
function selRange() {
  const d = draft(), r = notesRange(cur(), roll.selection), set = new Set(roll.blocks);
  const all = [...(r ? [r] : []), ...blocksOf(d).filter((b) => set.has(b.id)).map((b) => blockSpan(d, b))];
  return all.length ? { start: Math.min(...all.map((x) => x.start)), end: Math.max(...all.map((x) => x.end)) } : null;
}

function togglePlay() {
  if (!full()?.notes.length || mode !== 'off') return;
  if (playing) return stop();
  const r = playRange();
  if (playhead < r.start || playhead >= r.end) playhead = r.start;
  audio.unlock(tuning.strings.map((s) => s.midi));
  playing = true;
  playFrom = playhead;
  renderPlay();
  syncTake(); // In the click: a browser plays an audio element only after a user gesture.
}
function stop() {
  if (!playing) return;
  playing = false;
  renderPlay();
}

// Plucks the notes that the playhead passes, as the listen mode of the learner app.
function advance(dt) {
  const d = draft(), r = playRange();
  let next = playhead + (dt * d.bpm) / 60;
  for (const n of full().notes) {
    if (n.beat < playhead || n.beat >= next || n.beat < r.start || n.beat >= r.end) continue;
    audio.pluck(tuning.strings[n.string].midi);
    roll.light(n.string);
    lightRing(n.string);
  }
  if (metro) for (let b = Math.ceil(playhead); b < next; b++) if (b >= r.start && b < r.end) audio.click(b % d.beatsPerBar === 0);
  if (next >= r.end) {
    if (loop) next = playFrom = r.start;
    else { next = r.end; stop(); }
  }
  playhead = next;
}

let last = performance.now(), shownClock = '', shownPos = '', shownFrame = '';
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000);
  last = ts;
  syncTake();
  if (hist && wide.matches) {
    if (playing) advance(dt);
    if (take) runTake(ts);
    if (ghost && ts > ghost.until) { ghost = null; roll.invalidate(); }
    renderTools();
    renderBar();
    roll.draw(ts);
    const l = shown(), sec = (playhead * 60) / draft().bpm;
    overview.draw(sec, l, l.sections[section] ?? null, () => null);
    renderFrame(l);
    if (sideOn('preview')) drawPreview(l, sec, ts / 1000);
    const clock = `${mmss(sec)} / ${mmss(l.notes.length ? l.duration : 0)}`;
    if (clock !== shownClock) $('clock').textContent = shownClock = clock;
    renderPos();
  }
  requestAnimationFrame(frame);
}

/* ---------- Learner preview ---------- */
// The lesson in the version of the active layer: the notes above it are ghost notes (new objects, so that lessonMemo
// does not change). The sound of the studio plays all the notes.
let shownL = null, shownOf = null, shownK = 0;
function shown() {
  const l = lesson(), k = view.layer;
  if (l !== shownOf || k !== shownK) {
    shownOf = l;
    shownK = k;
    shownL = l.notes.some((n) => n.layer > k) ? { ...l, notes: l.notes.map((n) => (n.layer > k ? { ...n, ghost: true } : n)) } : l;
  }
  return shownL;
}
// The notes as the learner sees them, at the playhead, in the arrival of the switch over the preview (view.arrival;
// null: the arrival of the learner settings). "fall": the lanes of the learner sheet. "out", "in": the ring of the
// learner app with its radial notes; the centre names the next string and its hand. While the studio plays, the
// notes that the playhead passes are shown as hits (as the listen mode of the app).
const arrival = () => view.arrival ?? (ARRIVALS.includes(settings.arrival) ? settings.arrival : 'out');
function renderArrival() {
  const a = arrival();
  $('preview').dataset.arrival = a;
  checkRadios($('pvarrival'), (b) => b.dataset.arrival === a);
}
for (const b of $('pvarrival').children) b.onclick = () => { setView({ arrival: b.dataset.arrival }); renderArrival(); };
arrows($('pvarrival'), (b) => b.click());
function drawPreview(l, sec, now) {
  const pending = l.notes.filter((n) => !n.ghost && n.time >= sec - 1e-6), group = firstGroup(pending), targets = {};
  for (const hand of ['left', 'right']) {
    const own = group.filter((n) => n.hand === hand), mine = pending.filter((n) => n.hand === hand);
    targets[hand] = (own.length ? own : mine.slice(0, 3).filter((n) => n.time - mine[0].time <= CHORD)).map((n) => n.string);
  }
  ring.guide(group.map((n) => n.string), targets, group.length > 1 && group.at(-1).time - group[0].time > CHORD, settings.fingering);
  const heard = (id) => (playing && !l.notes[id].ghost && l.notes[id].beat >= playFrom - 1e-6 && l.notes[id].time <= sec ? 'perfect' : null);
  const a = arrival();
  if (a === 'fall') lanes.draw(sec, l.notes, heard, now, { grid: { beat: l.beat, perBar: l.beatsPerBar }, labels: settings.labels, effects: settings.effects });
  else radial.draw(sec, l.notes, heard, now, { mode: a, beat: l.beat, effects: settings.effects });
}
// A string sounds: its point flashes on the ring and its name pulses (no pulse with reduced motion or no effects).
function lightRing(i) {
  ring.light(i);
  lanes.light(i);
  if (!reduce && settings.effects !== false) ring.pulse(i, 0.5);
}

/* ---------- Right column ---------- */
// The learner preview and the lesson panel. From 1280 px their state is kept in view; below, the column opens over
// the roll, closed at each load, and its state is not kept.
const over = { preview: false, panel: false };
const sideOn = (k) => (big.matches ? view[k] : over[k]);
// Closing the preview also ends the big preview.
function toggleSide(k, on = !sideOn(k)) {
  const patch = k === 'preview' && !on ? { zoom: false } : {};
  if (big.matches) setView({ [k]: on, ...patch });
  else { over[k] = on; setView(patch); }
}
// Big preview (view.zoom, key P): the ring box takes the place of the roll and the status line (studio.css, pv-big);
// the overview and the toolbar stay. Only while the preview shows.
const zoomed = () => Boolean(hist) && view.zoom && sideOn('preview');
function setZoom(on) {
  if (!hist) return;
  if (on) toggleExplorer(false);
  if (on && !sideOn('preview')) toggleSide('preview', true);
  if (on && document.activeElement === $('roll')) $('pvzoom').focus(); // The roll is under the preview.
  setView({ zoom: on });
}
function renderSide() {
  for (const [k, cls, btn] of [['preview', 'pv-on', 'previewbtn'], ['panel', 'ls-on', 'panelbtn']]) {
    $('app').classList.toggle(cls, sideOn(k));
    $(btn).setAttribute('aria-pressed', String(sideOn(k)));
  }
  const z = zoomed(), label = z ? t("Réduire l'aperçu") : t("Agrandir l'aperçu");
  $('app').classList.toggle('pv-big', z);
  $('pvzoom').setAttribute('aria-pressed', String(z));
  $('pvzoom').title = label;
  $('pvzoom').setAttribute('aria-label', label);
  setIcon($('pvzoom'), z ? 'shrink' : 'grow');
}
big.addEventListener('change', () => { over.preview = over.panel = false; renderSide(); });
// The right column is under the explorer: its toggles close the explorer first.
$('previewbtn').onclick = (e) => { if (!disabled(e.currentTarget)) { toggleExplorer(false); toggleSide('preview'); } };
$('panelbtn').onclick = (e) => { if (!disabled(e.currentTarget)) { toggleExplorer(false); toggleSide('panel'); } };
$('previewclose').onclick = () => { toggleSide('preview', false); $('previewbtn').focus(); };
$('pvzoom').onclick = () => setZoom(!zoomed());
$('panelclose').onclick = () => { toggleSide('panel', false); $('panelbtn').focus(); };

/* ---------- Overview ---------- */
// The whole lesson (createOverview of lanes.js), the passages as chapters above it, the comments under it, the
// visible part of the roll as a frame. Positions in the same scale as the canvas: 8 px margin on each side.
// left and width in % of the range a to b (0 to 1 is the whole strip), cut to the strip.
const clamp01 = (x) => Math.min(1, Math.max(0, x)), pct = (x) => `${(x * 100).toFixed(3)}%`;
const place = (a, b) => ({ left: pct(clamp01(a)), width: pct(Math.max(0, clamp01(b) - clamp01(a))) });
function renderOverview() {
  const d = draft(), l = lesson(), at = (beat) => (beat * l.beat) / l.duration;
  $('chapters').replaceChildren(...d.sections.map((s, k) => {
    const on = section === k, b = h('button', { type: 'button', textContent: s.name, onclick: () => { if (!chapMoved) selectSection(on ? -1 : k); } });
    b.title = on ? t('Arrêter la boucle sur ce passage : {name}. Glissez pour le déplacer.', { name: s.name })
      : t('Lire ce passage en boucle : {name}. Glissez pour le déplacer.', { name: s.name });
    b.setAttribute('aria-pressed', String(on));
    b.onpointerdown = (e) => chapDrag(e, k);
    Object.assign(b.style, place(at(s.startBeat), at(s.endBeat)));
    return b;
  }), $('chapdrop'));
  $('ovmarks').replaceChildren($('ovview'), ...d.comments.map((c) => {
    const i = h('i', { className: 'st-ovc' });
    Object.assign(i.style, place(at(c.startBeat), at(c.endBeat)));
    return i;
  }));
}
// A chapter dragged along the strip goes to the nearest passage edge (moveSection, one command). A line shows where.
let chapMoved = false;
function chapDrag(e, k) {
  if (e.button !== 0 || !hist) return;
  const btn = e.currentTarget, x0 = e.clientX, d = draft(), l = lesson(), at = (beat) => (beat * l.beat) / l.duration;
  const edges = [...d.sections.map((s) => at(s.startBeat)), at(d.sections.at(-1).endBeat)], mark = $('chapdrop');
  let to = k, moving = false;
  btn.setPointerCapture(e.pointerId);
  btn.onpointermove = (m) => {
    if (!moving && Math.abs(m.clientX - x0) < 4) return;
    moving = true;
    btn.classList.add('drag');
    const r = $('chapters').getBoundingClientRect(), f = (m.clientX - r.left) / r.width;
    const j = edges.reduce((best, x, i) => (Math.abs(x - f) < Math.abs(edges[best] - f) ? i : best), 0);
    to = j > k ? j - 1 : j;
    mark.hidden = to === k;
    mark.style.left = pct(clamp01(edges[j]));
  };
  btn.onpointerup = btn.onpointercancel = (u) => {
    btn.onpointermove = btn.onpointerup = btn.onpointercancel = null;
    btn.classList.remove('drag');
    mark.hidden = true;
    if (!moving) return;
    chapMoved = true; // The click that follows the drag does not loop the passage.
    setTimeout(() => { chapMoved = false; });
    if (u.type !== 'pointercancel' && to !== k) moveSec(k, to);
  };
}
// ponytail: roll.span ({ start, end } in beats) and roll.scrollTo(beat) come from studio-roll.js; with no such API
// the frame stays hidden and a drag does not move the roll.
function renderFrame(l) {
  const s = roll.span, at = (beat) => (beat * l.beat) / l.duration, box = s && place(at(s.start), at(s.end));
  const key = box ? `${box.left}|${box.width}` : '';
  if (key === shownFrame) return;
  shownFrame = key;
  $('ovview').hidden = !box;
  if (box) Object.assign($('ovview').style, box);
}
// A click moves the playhead and the roll there, as the ruler; a drag moves the roll only.
$('ovstrip').addEventListener('pointerdown', (e) => {
  if (!hist || !overview || e.button !== 0) return;
  const strip = e.currentTarget, x0 = e.clientX;
  const beatAt = (x) => (overview.timeAt(x, lesson().duration) * draft().bpm) / 60;
  const centre = (b) => {
    const s = roll.span;
    if (s && roll.scrollTo) roll.scrollTo(b - (s.end - s.start) / 2); else roll.reveal(b);
  };
  let moved = false;
  strip.setPointerCapture(e.pointerId);
  strip.onpointermove = (m) => {
    if (!moved && Math.abs(m.clientX - x0) < 4) return;
    moved = true;
    centre(beatAt(m.clientX));
  };
  strip.onpointerup = strip.onpointercancel = (u) => {
    strip.onpointermove = strip.onpointerup = strip.onpointercancel = null;
    if (moved || u.type === 'pointercancel') return;
    playhead = snap(beatAt(u.clientX), view.snap ? view.grid : 0);
    centre(playhead);
  };
});

/* ---------- Status line ---------- */
// Right of the hint: the string and the time under the pointer (roll.at from studio-roll.js), else the selection.
let pointer = null;
$('roll').addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; });
$('roll').addEventListener('pointerleave', () => { pointer = null; });
function renderPos() {
  const d = draft(), at = pointer && roll.at?.(pointer.x, pointer.y);
  let text = selText(roll.selection.length, roll.blocks.length);
  if (at) {
    const s = tuning.strings[at.string], g = view.snap ? view.grid : 1 / 16, b = barBeat(Math.floor(at.beat / g + 1e-9) * g, d.beatsPerBar);
    text = t('Corde {n} ({note}), {beat}', { n: at.string + 1, note: noteLabel(s.midi), beat: b });
  }
  if (text !== shownPos) $('pos').textContent = shownPos = text;
}

/* ---------- Prise audio ---------- */
// The take of the open draft (takes.js), written by "Garder ce que je viens de jouer" in the learner app. While the
// toggle "Prise audio" is on, an audio element follows the playhead: rate draft bpm / take bpm, the pitch stays.
let takeSound = null, takeOn = true, takeRun = 0;
function loadTakeSound(uid) {
  const run = ++takeRun;
  if (takeSound) { takeSound.audio.pause(); URL.revokeObjectURL(takeSound.audio.src); }
  takeSound = null;
  takeOn = true;
  renderTake();
  if (!uid) return;
  getTake(uid).then((x) => {
    if (run !== takeRun || !x?.wav) return;
    const audio = new Audio(URL.createObjectURL(x.wav));
    audio.preservesPitch = true;
    takeSound = { audio, startBeat: x.startBeat, bpm: x.bpm };
    renderTake();
  }, () => {});
}
function renderTake() {
  $('takebtn').hidden = !takeSound;
  $('takebtn').setAttribute('aria-pressed', String(takeOn));
}
// At each frame: play, pause, seek, loop and stop follow the transport. During the entry by the valiha the take is
// silent. ponytail: a gap over 0.15 s (a seek, a loop, a slow frame) moves the sound to the playhead; a smaller drift
// stays until then.
function syncTake() {
  const s = takeSound;
  if (!s) return;
  const at = ((playhead - s.startBeat) * 60) / s.bpm; // Seconds in the take.
  if (!playing || !takeOn || mode !== 'off' || at < 0 || at >= s.audio.duration) {
    if (!s.audio.paused) s.audio.pause();
    return;
  }
  s.audio.playbackRate = draft().bpm / s.bpm;
  if (Math.abs(s.audio.currentTime - at) > 0.15) s.audio.currentTime = at;
  if (s.audio.paused) s.audio.play().catch(() => {});
}
$('takebtn').onclick = () => {
  takeOn = !takeOn;
  renderTake();
  syncTake();
};

/* ---------- Toolbar ---------- */
// Tool, grid, snap, strum spread and the right column. Saved with the drafts, with no "saved" message: they are not
// lesson data.
function setView(patch) {
  Object.assign(view, patch);
  saveStore(store);
  renderView();
}
function renderView() {
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === view.tool));
  for (const b of document.querySelectorAll('[data-layer]')) b.setAttribute('aria-pressed', String(Number(b.dataset.layer) === view.layer));
  const lb = $('layerbtn'), lt = t('Palier {n} : changer de palier ou proposer les paliers', { n: view.layer });
  lb.textContent = String(view.layer);
  lb.title = lt;
  lb.setAttribute('aria-label', lt);
  $('grid').value = String(view.grid);
  $('snap').setAttribute('aria-pressed', String(view.snap));
  $('lyricsbtn').setAttribute('aria-pressed', String(view.lyrics));
  for (const el of $('seclist').querySelectorAll('input[type="number"]')) el.step = view.grid;
  renderSide();
  roll.refreshHint();
  roll.invalidate();
}
$('undo').onclick = (e) => { if (!disabled(e.currentTarget)) undo(); };
$('redo').onclick = (e) => { if (!disabled(e.currentTarget)) redo(); };
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setView({ tool: b.dataset.tool });
for (const b of document.querySelectorAll('[data-layer]')) b.onclick = () => setView({ layer: Number(b.dataset.layer) });
$('grid').onchange = (e) => setView({ grid: Number(e.target.value) });
$('snap').onclick = () => setView({ snap: !view.snap });
$('strumbtn').onclick = (e) => showStrumMenu(e.currentTarget);
$('zoomin').onclick = (e) => { if (!disabled(e.currentTarget)) roll.zoom(1.25); };
$('zoomout').onclick = (e) => { if (!disabled(e.currentTarget)) roll.zoom(0.8); };
$('fit').onclick = () => roll.fit();
$('home').onclick = () => { playhead = 0; roll.reveal(0); };
$('play').onclick = (e) => { if (!disabled(e.currentTarget)) togglePlay(); };
$('loop').onclick = (e) => {
  loop = !loop;
  e.currentTarget.setAttribute('aria-pressed', String(loop));
  roll.invalidate();
};
$('metro').onclick = (e) => {
  metro = !metro;
  e.currentTarget.setAttribute('aria-pressed', String(metro));
};
$('checks').onclick = () => {
  const w = checks.warnings.find((x) => x.beat > playhead + 1e-6) ?? checks.warnings[0];
  if (!w) return;
  toggleExplorer(false);
  playhead = w.beat;
  selectFound(w);
  roll.reveal(w.beat);
  $('roll').focus();
  $('hint').textContent = w.text;
};
// Selects the notes of a warning ({ ids, block }): a free note as a note, a block note as its block.
function selectFound(item) {
  if (motifEdit !== null) endMotif();
  const set = new Set(item.ids), ex = full().notes.filter((n) => set.has(n.id));
  const bids = new Set([...ex.filter((n) => n.from).map((n) => n.from.block), ...(item.block ? [item.block] : [])]);
  roll.select(ex.filter((n) => !n.from).map((n) => n.id), [...bids]);
}

/* ---------- Entry by the valiha (microphone or MIDI keyboard) ---------- */
// The teacher plays the real valiha and hear.js finds the strings, or plays a MIDI keyboard (see "MIDI keyboard"
// below). "Pas à pas": each onset group becomes notes at the playhead, then the playhead moves on by one entry length.
// "En temps réel": a take at the bpm of the draft, after one bar of count-in; the take goes in as one command when it
// stops. The studio never takes its own sounds for the valiha: see the wraps of audio.pluck and audio.click below.
const MIC_OFF = micProblem(true); // Why this browser cannot hear the valiha, or ''.
const CLEAN_WHY = t('Sélectionnez des notes ou enregistrez une prise en temps réel.');
const CAPTURE_HINTS = {
  wait: t('Le micro démarre. Autorisez-le si le navigateur le demande.'),
  step: t('Pas à pas : jouez une corde ou un accord. Espace ajoute un silence, Retour arrière reprend la dernière saisie, Échap arrête.'),
  count: t("Décompte d'une mesure, puis jouez au tempo. Espace ou Échap arrête la prise."),
  take: t('Prise en cours : jouez au tempo. Espace ou Échap arrête la prise.'),
  stepMidi: t('Pas à pas : jouez une touche ou un accord au clavier MIDI. Espace ajoute un silence, Retour arrière reprend la dernière saisie, Échap arrête.'),
  countMidi: t("Décompte d'une mesure, puis jouez au tempo au clavier MIDI. Espace ou Échap arrête la prise."),
  takeMidi: t('Prise en cours : jouez au tempo au clavier MIDI. Espace ou Échap arrête la prise.'),
};
let mode = 'off'; // 'off', 'step' or 'take'.
let withMic = false; // The entry listens to the microphone: it is open (mic), or opening, while mode is not 'off'. Else the MIDI keyboard only.
let mic = null, micRun = 0, hearing = null, hearBase = 0, clock = null, micLevel = 0, pitches = [], clickSet = new Set();
let sounds = []; // Studio sounds: { at: performance.now() of the start, strings: Set, or null for all } (studio-capture.js).
let pending = [], steps = []; // Step entry: strings heard and not yet grouped, entered groups { beat, ids } for Backspace.
let take = null, lastTake = [], ghost = null, rollHint = '', notice = '', noticeTimer = 0;
const entryLength = () => (view.snap ? view.grid : 0.5);
const ready = () => mode !== 'off' && (!withMic || Boolean(mic)); // The entry takes notes.

function renderCapture() {
  const b = $('capturebtn'), on = mode !== 'off', dot = b.querySelector('.dot'), off = MIC_OFF && midiState === 'unsupported';
  const state = !ready() ? t('démarrage du micro')
    : mode === 'step' ? (withMic ? t('pas à pas, micro actif') : t('pas à pas, clavier MIDI'))
      : withMic ? t('en temps réel, micro actif') : t('en temps réel, clavier MIDI');
  const label = off ? MIC_OFF : on ? t('Saisie au valiha : {state}', { state }) : t('Saisie au valiha');
  if (off) b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-pressed', String(on));
  b.title = label;
  b.setAttribute('aria-label', label);
  dot.hidden = !mic;
  if (!mic) { micLevel = 0; dot.style.opacity = ''; }
  renderHint();
  if (hist) { renderPlay(); roll.invalidate(); }
}
// The hint of the status line: a short notice, else the entry by the valiha, else the arpeggio panel, else the roll.
const ARP_HINT = t("Aperçu de l'arpège à la tête de lecture. Cliquez sur la règle pour le placer ailleurs, puis « Ajouter ».");
function renderHint() {
  const cap = !ready() ? 'wait' : `${mode === 'step' ? 'step' : take?.counting ? 'count' : 'take'}${withMic ? '' : 'Midi'}`;
  const text = notice || (mode !== 'off' ? CAPTURE_HINTS[cap] : arpOpen ? ARP_HINT : rollHint);
  $('hint').textContent = text;
  $('hint').title = text; // The line ends with an ellipsis when it is too long.
}
// A short message on the hint line for 5 seconds.
function say(text) {
  notice = text;
  renderHint();
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice = ''; renderHint(); }, 5000);
}

// A menu item that is one choice of a list (aria-checked, a check mark).
function radioItem(menu, label, on, off, why, fn) {
  const b = menuItem(menu, label, '', off, why, fn);
  b.setAttribute('role', 'menuitemradio');
  b.setAttribute('aria-checked', String(on));
  b.lastChild.replaceWith(on ? icon('check') : '');
  return b;
}
// The menu of "Saisie au valiha": the mode, the source (microphone or MIDI keyboard), the keyboard, stop.
function showCaptureMenu(btn) {
  if (disabled(btn)) return;
  if (take) return stopCapture(); // The button stops a take.
  const m = $('capturemenu'), keys = midiState === 'connected', midiSrc = useMidi();
  const none = Boolean(MIC_OFF) && !keys, noneWhy = t("Branchez un clavier MIDI : ce navigateur n'entend pas le micro.");
  m.replaceChildren(
    radioItem(m, t('Pas à pas'), mode === 'step', none, noneWhy, () => startCapture('step')),
    radioItem(m, t('En temps réel'), mode === 'take', none, noneWhy, () => startCapture('take')),
    h('hr'),
    h('p', { className: 'st-menu-label', textContent: t('Source') }),
    radioItem(m, t('Micro'), !midiSrc, Boolean(MIC_OFF), MIC_OFF, () => pickSource(true)),
    radioItem(m, t('Clavier MIDI'), midiSrc, !keys, MIDI_WHY[midiState], () => pickSource(false)),
    menuItem(m, t('Brancher un clavier MIDI'), '', keys || midiState === 'unsupported',
      keys ? t('Clavier MIDI branché : {names}.', { names: midiNames }) : MIDI_WHY.unsupported, connectMidi),
    octaveRow(),
    h('hr'),
    menuItem(m, t('Arrêter la saisie'), t('Échap'), mode === 'off', t('La saisie est arrêtée.'), stopCapture));
  openMenuAt(m, btn);
}
// "Octave du clavier" with - and +: the setting midiOctave of the learner app (-2 to 2). The menu stays open.
function octaveRow() {
  const v = settings.midiOctave ?? 0, row = h('div', { className: 'st-menu-row' });
  const step = (d, id, label, why) => {
    const b = h('button', { type: 'button', onclick: () => {
      if (disabled(b)) return;
      saveSetting({ midiOctave: v + d });
      const next = octaveRow();
      row.replaceWith(next);
      next.querySelector(`[data-d="${d}"]`).focus();
    } }, icon(id));
    b.dataset.d = d;
    b.setAttribute('role', 'menuitem');
    setDisabled(b, Math.abs(v + d) > 2, why, label);
    b.setAttribute('aria-label', b.title);
    return b;
  };
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', t('Octave du clavier'));
  row.append(h('span', { textContent: t('Octave du clavier') }), step(-1, 'minus', t('Une octave plus bas'), t('Octave la plus basse.')),
    h('output', { textContent: v > 0 ? `+${v}` : String(v) }), step(1, 'plus', t('Une octave plus haut'), t('Octave la plus haute.')));
  return row;
}
// The source of the entry. In progress, the entry starts again with it (in the click: the microphone starts in it).
function pickSource(useMic) {
  micPick = useMic;
  if (mode !== 'off' && useMic !== withMic) startCapture(mode);
}

// Call in a user gesture: the microphone starts in it. Source: the MIDI keyboard when one is connected (and the
// teacher did not choose "Micro"), else the microphone.
function startCapture(next) {
  if (!hist || !wide.matches) return;
  const useMic = !useMidi();
  if (useMic && MIC_OFF) return toast(MIC_OFF);
  stop();
  closeArp();
  if (motifEdit !== null) endMotif(); // The entry writes free notes.
  if (take) finishTake();
  mode = next;
  withMic = useMic;
  pending = [];
  keyPending = [];
  steps = [];
  if (!useMic) closeMic();
  if (!useMic || mic) return begin();
  hearWith();
  const run = ++micRun;
  renderCapture();
  openMic({ onSamples: (block, first) => { if (run === micRun && mic) onSamples(block, first); } }).then((m) => {
    if (run !== micRun) return m.close(); // Stopped during the request.
    mic = m;
    hearing = clock = null;
    sounds = [];
    begin();
  }, (e) => {
    if (run !== micRun) return;
    mode = 'off';
    renderCapture();
    toast(e.message);
  });
}
function begin() {
  if (mode === 'take') startTake();
  renderCapture();
}
// The pitches that the microphone listens for (hearingPitches): hear.js starts again with them at the next block.
function hearWith() {
  const { current, list } = loadInstruments();
  pitches = hearingPitches(list.find((x) => x.id === current), tuning);
  clickSet = clickStrings(pitches);
  hearing = null;
}
function closeMic() {
  micRun++;
  mic?.close();
  mic = hearing = clock = null;
  sounds = [];
}

// Stops the entry and the microphone. A take in progress goes in first.
function stopCapture() {
  if (mode === 'off') return;
  if (take) finishTake();
  closeMic();
  mode = 'off';
  pending = [];
  keyPending = [];
  steps = [];
  renderCapture();
}

// One block of the microphone (1024 samples, no gap): gain, level, clock, then the strings heard (as app.js).
function onSamples(block, first) {
  const now = performance.now(), sr = mic.sampleRate;
  let sum = 0;
  for (let j = 0; j < block.length; j++) { block[j] *= settings.micGain; sum += block[j] * block[j]; }
  // performance.now() at audio time 0, from the block that came with the shortest delay (it may rise 0.01 ms per block).
  const off = now - ((first + block.length) / sr) * 1000;
  clock = { audio: 0, perf: clock ? Math.min(off, clock.perf + 0.01) : off };
  if (!reduce) { // Reduced motion: a still dot, and the label says "micro actif".
    const db = 20 * Math.log10(Math.sqrt(sum / block.length) + 1e-9);
    micLevel = Math.max(Math.min(1, Math.max(0, (db + 60) / 45)), micLevel * 0.85);
    $('capturebtn').querySelector('.dot').style.opacity = (0.15 + 0.85 * micLevel).toFixed(2);
  }
  if (!hearing) {
    hearing = createHearing({ sampleRate: sr, pitches });
    hearBase = first; // Times of hear.js count from this sample.
  }
  for (const e of hearing.push(block)) {
    const index = hearBase + Math.round(e.time * sr);
    if (!e.weak && !ignored(sounds, micPerf(index, sr, clock), e.string)) heard(e.string, index);
  }
  if (mode !== 'step') return;
  const { groups, rest } = takeGroups(pending, (first + block.length) / sr);
  pending = rest;
  for (const strings of groups) stepAdd(strings);
}

function heard(string, index) {
  roll.light(string);
  lightRing(string);
  if (mode === 'step') pending.push({ string, time: index / mic.sampleRate });
  else if (take) {
    const beat = attackBeat(index, mic.sampleRate, clock, { perf: take.perf, song: take.beat }, draft().bpm, settings.micLatencyMs);
    if (beat >= take.beat - EARLY) take.notes.push({ string, beat: Math.max(0, beat), length: entryLength() });
  }
}

// Step entry: one command per group, at the playhead. No timing: the tempo does not matter.
function stepAdd(strings) {
  const beat = playhead, id = nextId(draft());
  if (commit(addNotes(strings.map((string) => withLayer({ string, beat, length: entryLength() }, view.layer))))) steps.push({ beat, ids: strings.map((_, k) => id + k) });
  stepTo(beat + entryLength());
}
function stepTo(beat) {
  playhead = snap(Math.max(0, beat), 0);
  roll.reveal(playhead);
}
function stepBack() {
  const g = steps.pop();
  if (!g) return;
  commit(removeNotes(g.ids));
  stepTo(g.beat);
}

// Take: the playhead runs from its position at the bpm of the draft after one bar of count-in. The clicks are
// planned on the audio clock; start.perf is the performance.now() of the start beat.
function startTake() {
  const d = draft(), spb = 60 / d.bpm, at = audio.now + 0.1 + d.beatsPerBar * spb;
  take = { beat: playhead, perf: performance.now() + (at - audio.now) * 1000, audio: at, spb, bar: d.beatsPerBar,
    next: playhead - d.beatsPerBar, clicks: [], notes: [], counting: true };
}
function runTake(ts) {
  const tk = take, timeOf = (b) => tk.audio + (b - tk.beat) * tk.spb;
  // One bar of count-in before the start beat (accent on its first click), then each beat (accent on the bar).
  for (let b = tk.next; timeOf(b) <= audio.now + 0.15; b = tk.next) {
    const count = b < tk.beat - 1e-9;
    const osc = audio.click(count ? b === tk.beat - tk.bar : ((b % tk.bar) + tk.bar) % tk.bar === 0, timeOf(b));
    if (osc) tk.clicks.push(osc);
    tk.next = count && b + 1 >= tk.beat - 1e-9 ? Math.ceil(tk.beat - 1e-9) : b + 1;
  }
  playhead = tk.beat + Math.max(0, ts - tk.perf) / 1000 / tk.spb;
  if (tk.counting && ts >= tk.perf) { tk.counting = false; renderCapture(); }
}
function finishTake() {
  const tk = take, n = tk.notes.length;
  take = null;
  held.clear();
  for (const osc of tk.clicks) osc.disconnect(); // Cancels the clicks planned ahead.
  if (!n) return toast(withMic ? t('Aucune corde entendue pendant la prise.') : t('Aucune touche jouée pendant la prise.'));
  const id = nextId(draft());
  if (!commit(addNotes(tk.notes.map((x) => withLayer(x, view.layer)), tn(n, 'enregistrer {n} note', 'enregistrer {n} notes')))) return;
  lastTake = tk.notes.map((_, k) => id + k);
  roll.select(lastTake);
}

// Every studio sound goes through pluck or click: the microphone must not take it for the valiha (as app.js).
// A pluck: each string heard in the next APP_SOUND ms is ignored, and hear.js forgets its onsets in progress.
// A click: only the strings that look like a click are ignored, so that a string played on the beat still counts.
const { pluck, click } = audio;
audio.pluck = function (...args) {
  if (this.on && mic) { sounds = addSound(sounds, performance.now(), null); hearing?.reset(); }
  return pluck.apply(this, args);
};
audio.click = function (accent = false, when = 0) {
  const osc = click.call(this, accent, when);
  if (osc && mic) sounds = addSound(sounds, performance.now() + Math.max(0, when - this.now) * 1000, clickSet);
  return osc;
};

/* ---------- MIDI keyboard ---------- */
// Each key plays its string as a click on its bridge, at any time (also during playback). During the entry it also
// writes notes, with no detection delay: in step entry a chord (the keys within ONSET_GROUP of the first one) goes in at
// the playhead; in a take each key is a note at its time, and its key-off gives its length (on the grid when snap is
// on). Access: at load when the browser gave it before, else "Brancher un clavier MIDI" in the menu of the entry.
const MIDI_WHY = {
  unsupported: t('Ce navigateur ne prend pas en charge le Web MIDI. Utilisez Chrome ou Edge.'),
  idle: t('Aucun clavier MIDI branché. Choisissez « Brancher un clavier MIDI ».'),
  denied: t('Accès MIDI refusé. Autorisez-le dans les réglages du site, puis réessayez.'),
  none: t('Aucun clavier MIDI détecté. Branchez un clavier, puis réessayez.'),
};
let midi = null, midiState = 'idle', midiNames = '', midiAsked = false, micPick = false, outsideShown = false;
let keyPending = []; // Step entry: the keys not yet grouped, { string, time (s) }.
const held = new Map(); // Take: string -> the note of its key while the key is down.
const useMidi = () => midiState === 'connected' && !micPick; // The source of the next entry.
// A string sounds as a click on its bridge: the pluck, the vibration in the roll, the flash in the preview.
function pluckString(i, velocity = 100) {
  audio.pluck(tuning.strings[i].midi, velocity);
  lightRing(i);
  roll.light(i);
}
function keyOn(i, velocity) {
  unlock(); // A MIDI message is not a user gesture: the sound starts with the first click or key of the page.
  pluckString(i, velocity);
  if (!ready()) return;
  const now = performance.now();
  if (mode === 'step') {
    keyPending.push({ string: i, time: now / 1000 });
    setTimeout(keyGroups, ONSET_GROUP * 1000 + 10); // The group of this key is complete then.
  } else if (take) {
    const beat = keyBeat(now, { perf: take.perf, song: take.beat }, draft().bpm);
    if (beat < take.beat - EARLY) return;
    const note = { string: i, beat: Math.max(0, beat), length: entryLength() };
    take.notes.push(note);
    held.set(i, note);
  }
}
function keyGroups() {
  if (mode !== 'step') return;
  const { groups, rest } = takeGroups(keyPending, performance.now() / 1000, 0);
  keyPending = rest;
  for (const strings of groups) stepAdd(strings);
}
// A key-off in a take: the length of its note. With no key-off, the note keeps the entry length.
function keyOff(i) {
  const note = held.get(i);
  held.delete(i);
  if (!take || !note) return;
  note.length = keyLength(note.beat, keyBeat(performance.now(), { perf: take.perf, song: take.beat }, draft().bpm), view.snap ? view.grid : 0);
}
function connectMidi() {
  midiAsked = true;
  midi.connect();
}
// The state of Web MIDI (input.js): the indicator after "Saisie au valiha", a toast on a change.
function onMidiState(state, names = '') {
  if (state === 'outside') {
    if (!outsideShown) say(t("Touches sans corde : changez l'octave du clavier dans le menu « Saisie au valiha »."));
    outsideShown = true;
    return;
  }
  const was = midiState, on = state === 'connected', label = t('Clavier MIDI : {names}', { names });
  midiState = state;
  midiNames = names;
  $('midiind').hidden = !on;
  $('midiind').title = on ? label : '';
  $('midiind').setAttribute('aria-label', on ? label : t('Aucun clavier MIDI'));
  if (on && was !== 'connected') toast(t('Clavier connecté : {names}.', { names }));
  else if (state === 'none' && was === 'connected') toast(t('Clavier MIDI débranché.'));
  else if ((state === 'none' && midiAsked) || state === 'denied') toast(MIDI_WHY[state]);
  if (!on && mode !== 'off' && !withMic) stopCapture(); // The entry had the keyboard only.
  else renderCapture();
}

// Keys of the entry, before the roll and the page keys: Space, Backspace, Escape.
addEventListener('keydown', (e) => {
  if (mode === 'off' || e.ctrlKey || e.metaKey || e.altKey || isTextField(e.target) || document.querySelector('dialog[open], :popover-open')) return;
  if (e.key === 'Escape' || (e.key === ' ' && mode === 'take')) stopCapture();
  else if (e.key === ' ' && ready()) stepTo(playhead + entryLength());
  else if (e.key === 'Backspace' && mode === 'step') stepBack();
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);

// "Nettoyer": the selection, else the notes of the last take that still exist.
function cleanIds() {
  if (roll.selection.length || motifEdit !== null) return roll.selection;
  const ids = new Set(draft()?.notes.map((n) => n.id));
  return lastTake.filter((id) => ids.has(id));
}
function cleanUp() {
  const ids = cleanIds(), set = new Set(ids), before = cur()?.notes.filter((n) => set.has(n.id));
  if (ids.length && run(cleanNotes(ids, view.snap ? view.grid : 0, tuning))) ghost = { notes: before, until: performance.now() + 4000 };
}
// "Commenter": the range of the selection, else the passage that loops.
const COMMENT_WHY = t('Sélectionnez des notes ou choisissez un passage.');
function commentTarget() {
  const s = draft().sections[section];
  return selRange() ?? (s ? { start: s.startBeat, end: s.endBeat } : null);
}
// The buttons that follow the selection of the roll ("Nettoyer", "Commenter", the motif group): checked at each frame.
const PICK_WHY = t('Sélectionnez des notes ou des blocs.');
const REPEAT_WHY = t('Sélectionnez des notes ou des blocs, ou choisissez un passage.');
let shownTools = '';
function renderTools() {
  const cleanOff = !cleanIds().length, sel = roll.selection.length + roll.blocks.length > 0, comOff = !commentTarget();
  const cleanTxt = cleanOff ? CLEAN_WHY : roll.selection.length ? t('Nettoyer la sélection') : t('Nettoyer la dernière prise');
  const com = comOff ? COMMENT_WHY : sel ? t('Commenter la sélection') : t('Commenter le passage');
  const rep = repeatTarget(), why = motifWhy(), noNotes = !cur().notes.length;
  const key = [cleanTxt, com, rep ? (rep.passage ? 'p' : 's') : '', sel, why, noNotes, arpOpen && `${roll.selection.join()}|${motifEdit}`].join('|');
  if (key === shownTools) return;
  shownTools = key;
  setDisabled($('cleanbtn'), cleanOff, CLEAN_WHY, cleanTxt);
  setDisabled($('commentbtn'), comOff, COMMENT_WHY, com);
  // The name of a labelled button starts with its visible text, also when it is inactive.
  setDisabled($('repeatbtn'), !rep, lead(t('Répéter'), lower(REPEAT_WHY)), rep?.passage ? t('Répéter le passage choisi : copies liées après lui') : t('Répéter la sélection : copies après elle'));
  setDisabled($('shiftup'), !sel, PICK_WHY, t("Décaler vers l'aigu : une corde plus haut, dans la gamme (Alt+↑)"));
  setDisabled($('shiftdown'), !sel, PICK_WHY, t('Décaler vers le grave : une corde plus bas, dans la gamme (Alt+↓)'));
  setDisabled($('motifbtn'), Boolean(why), why && lead(t('Créer un motif'), lower(why)), t('Créer un motif avec les notes choisies : écrit une fois, posé partout'));
  setDisabled($('mcreate'), Boolean(why), why, t('Créer un motif avec les notes choisies : écrit une fois, posé partout'));
  setDisabled($('layerprop'), noNotes, LAYER_EMPTY, LAYER_PROP);
  if (arpOpen) renderArpChords();
}
$('capturebtn').onclick = (e) => showCaptureMenu(e.currentTarget);
$('cleanbtn').onclick = (e) => { if (!disabled(e.currentTarget)) cleanUp(); };
$('commentbtn').onclick = (e) => {
  if (disabled(e.currentTarget)) return;
  const r = commentTarget();
  commentRange(r.start, r.end);
};

/* ---------- Motifs and blocks ---------- */
// A motif is written once and placed many times (blocks). See docs/studio.md, "Motifs and blocks".
const here = () => snap(playhead, view.snap ? view.grid : 0); // Where "Poser" and "Ajouter" put a block.

// "Créer un motif": why it is inactive, or ''.
function motifWhy() {
  if (motifEdit !== null) return t('Terminez la modification du motif pour en créer un autre.');
  if (!roll.selection.length) return t('Sélectionnez les notes du motif.');
  return roll.selection.length > MOTIF_MAX ? t('Un motif garde {n} notes au plus.', { n: MOTIF_MAX }) : '';
}
// The selected free notes become a motif and one block. Start: the first start, down to the grid step.
function createMotif(anchor) {
  if (motifWhy()) return;
  const d = draft(), ids = roll.selection, r = notesRange(d, ids), g = view.grid, start = clean(Math.floor(clean(r.start / g)) * g);
  let n = motifsOf(d).length + 1;
  while (motifsOf(d).some((m) => m.name === t('Motif {n}', { n }))) n++;
  askName(anchor, t('Nom du motif'), t('Motif {n}', { n }), (name) => roll.run(makeMotif(ids, name, start, repeatSpan(start, r.end, g))));
}

// Name popover (#namepop, the component of the comment editor): Enter saves, Escape cancels.
let naming = null; // (name) => void while the popover is open.
function askName(anchor, title, value, done, max = 40) {
  $('namepoptitle').textContent = title;
  $('nametext').maxLength = max;
  $('nametext').value = value;
  naming = done;
  renderName();
  const r = anchor.getBoundingClientRect();
  openMenu($('namepop'), r.left, r.bottom + 4);
  $('nametext').focus();
  $('nametext').select();
}
function renderName() { setDisabled($('namesave'), !$('nametext').value.trim(), t('Écrivez un nom.'), t('Enregistrer')); }
function saveName() {
  const v = $('nametext').value.trim(), done = naming;
  if (!v || !done) return;
  $('namepop').hidePopover();
  done(v);
}
$('nametext').addEventListener('input', renderName);
$('nametext').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveName(); } });
$('namesave').onclick = saveName;
$('namecancel').onclick = () => $('namepop').hidePopover();
$('namepop').addEventListener('toggle', (e) => { if (e.newState !== 'open') naming = null; });
const askRename = (m, anchor) => askName(anchor, t('Renommer le motif'), m.name, (v) => commit(renameMotif(m.id, v)));

// "Répéter": the selection, else the free notes and the blocks that start in the passage that loops.
function repeatTarget() {
  const d = cur();
  if (!d) return null;
  if (roll.selection.length || roll.blocks.length) return { ids: roll.selection, bids: roll.blocks };
  const s = motifEdit === null ? d.sections[section] : null;
  if (!s || !(s.endBeat > s.startBeat)) return null;
  const inside = (b) => b > s.startBeat - 1e-6 && b < s.endBeat - 1e-6;
  const tg = { ids: d.notes.filter((n) => inside(n.beat)).map((n) => n.id), bids: blocksOf(d).filter((b) => inside(b.beat)).map((b) => b.id), passage: s };
  return tg.ids.length || tg.bids.length ? tg : null;
}
// count: occurrences in all (2 = one copy), or 'fill': as many as fit up to the end of the passage of the selection.
// Returns the command, or { why } when it cannot run.
function repeatCmd(count) {
  const tg = repeatTarget(), d = cur();
  if (!tg) return { why: REPEAT_WHY };
  if (tg.passage) {
    if (count === 'fill') return { why: t('Sélectionnez des notes ou des blocs dans un passage.') };
    // Copies L beats apart (L: the passage length): the free notes, and a linked block for each block.
    const L = tg.passage.endBeat - tg.passage.startBeat, c = chain(tg.ids.length && repeatNotes(tg.ids, count, L),
      ...blocksOf(d).filter((b) => tg.bids.includes(b.id)).flatMap((b) => Array.from({ length: count - 1 }, (_, k) => placeMotif(b.motif, b.beat + L * (k + 1), b.shift))));
    return { label: t('répéter le passage « {name} »', { name: tg.passage.name.trim() || t('Passage {n}', { n: section + 1 }) }), apply: c.apply };
  }
  const r = notesRange(d, tg.ids), span = r && repeatSpan(r.start, r.end, view.grid), blocks = blocksOf(d).filter((b) => tg.bids.includes(b.id));
  if (count !== 'fill') return chain(r && repeatNotes(tg.ids, count, span), blocks.length && repeatBlocks(tg.bids, count));
  const first = Math.min(r?.start ?? Infinity, ...blocks.map((b) => b.beat));
  const s = d.sections.find((x) => first > x.startBeat - 1e-6 && first < x.endBeat - 1e-6) ?? d.sections[section];
  if (!s) return { why: t('Sélectionnez des notes ou des blocs dans un passage.') };
  const fits = (from, len) => Math.floor(clean((s.endBeat - from) / len) + 1e-9);
  const c = chain(r && fits(r.start, span) > 1 && repeatNotes(tg.ids, fits(r.start, span), span),
    ...blocks.map((b) => { const len = motifsOf(d).find((m) => m.id === b.motif)?.length; return len && fits(b.beat, len) > 1 && repeatBlocks([b.id], fits(b.beat, len)); }));
  return c.apply(d) === d ? { why: t("Le passage n'a pas la place pour une copie de plus.") } : c;
}
function showRepeatMenu(btn) {
  if (disabled(btn)) return;
  const m = $('repeatmenu'), item = (label, count) => {
    const c = repeatCmd(count);
    return menuItem(m, label, '', Boolean(c.why), c.why, () => roll.run(c, true));
  };
  m.replaceChildren(item('×2', 2), item('×4', 4), item('×8', 8), h('hr'), item(t("Jusqu'à la fin du passage"), 'fill'));
  openMenuAt(m, btn);
}

// Tab "Motifs" of the left column: the motifs of the open draft, with a search from 9 motifs.
let dragMotif = null, drop = null; // drop: { motif, beat } while a motif row is dragged over the roll.
function renderMotifs() {
  const d = draft(), all = motifsOf(d), search = all.length > 8, q = norm($('motifsearch').value.trim());
  const shown = search && q ? all.filter((m) => norm(m.name).includes(q)) : all;
  $('motifsearchbox').hidden = !search;
  $('nomotifs').hidden = shown.length > 0;
  $('nomotifs').textContent = !d ? t('Ouvrez ou créez une leçon pour voir ses motifs.')
    : all.length ? t('Aucun motif ne correspond.') : t('Choisissez des notes, puis « Créer un motif ». Ou ajoutez un arpège.');
  if (!d) return $('motiflist').replaceChildren();
  const bad = new Map(checks.errors.filter((e) => e.field.startsWith('motif-')).map((e) => [e.field, e.text]));
  $('motiflist').replaceChildren(...shown.map((m) => {
    const n = blocksOf(d).filter((b) => b.motif === m.id).length, why = bad.get(`motif-${m.id}`), name = m.name.trim() || t('Sans nom');
    const count = h('small', { textContent: n ? tn(n, '{n} bloc', '{n} blocs') : t('Aucun bloc') });
    if (why) count.prepend(icon('alert'));
    // Name, count and the icon buttons; under them the picture and the two main actions as text.
    const li = h('li', { className: 'st-motif', draggable: true },
      h('div', { className: 'st-mhead', title: why ?? `${name}\n${t('Glissez-le sur la grille pour poser un bloc.')}` }, h('b', { textContent: name }), count,
        h('span', { className: 'st-mbtns' },
          ibtn('bookmark', t('Enregistrer comme modèle pour toutes vos leçons'), () => saveTemplate(m)),
          ibtn('rename', t('Renommer'), (e) => askRename(m, e.currentTarget)),
          ibtn('trash', t('Supprimer le motif et ses blocs'), () => deleteMotif(m)))),
      h('div', { className: 'st-mrow' }, motifThumb(m),
        smallBtn(t('Poser'), t('Poser un bloc à la tête de lecture'), () => placeAt(placeMotif(m.id, here()), itemKey('motif', m.id, d.uid))),
        smallBtn(t('Modifier'), t('Modifier le motif : tous ses blocs suivent'), () => editFromList(m))));
    li.classList.toggle('now', blocksOf(d).some((b) => b.id === motifEdit && b.motif === m.id));
    li.dataset.motif = m.id;
    li.ondragstart = (e) => { dragMotif = m.id; e.dataTransfer.setData('text/plain', m.name); e.dataTransfer.effectAllowed = 'copy'; };
    li.ondragend = () => { dragMotif = drop = null; roll.invalidate(); };
    return li;
  }));
}
$('motifsearch').addEventListener('input', renderMotifs);
// A small text button with a tooltip.
const smallBtn = (text, title, onclick) => h('button', { type: 'button', className: 'btn st-sbtn', textContent: text, title, onclick });
// A block command from the column, the explorer or a drop: back to the lesson first, then the new block is selected.
// key: the motif or the template placed, for the recent items.
function placeAt(cmd, key) {
  if (motifEdit !== null) endMotif();
  if (!roll.run(cmd)) return;
  if (key) {
    store = pushRecent(store, key); // Saved with the draft (changed, scheduleSave).
    renderItems();
  }
  $('roll').focus();
}
// "Modifier": the motif edit mode on its first block; with no block, one at the playhead first.
function editFromList(m) {
  const first = () => blocksOf(draft()).filter((b) => b.motif === m.id).sort((a, b) => a.beat - b.beat)[0];
  if (!first()) placeAt(placeMotif(m.id, here()));
  if (first()) editMotif(first().id);
}
function deleteMotif(m) {
  const gone = blocksOf(draft()).filter((b) => b.motif === m.id);
  if (!commit(removeMotif(m.id))) return;
  toast(gone.length ? tn(gone.length, 'Motif supprimé avec son bloc.', 'Motif supprimé avec ses {n} blocs.') : t('Motif supprimé.'), () => commit({
    label: t('rétablir le motif « {name} »', { name: m.name }),
    apply: (d) => {
      if (motifsOf(d).some((x) => x.id === m.id)) return d;
      let id = blocksOf(d).reduce((a, b) => Math.max(a, b.id), 0);
      return { ...d, motifs: [...motifsOf(d), m], blocks: [...blocksOf(d), ...gone.map((b) => ({ ...b, id: ++id }))] };
    },
  }));
}
function saveTemplate(m) {
  store = addTemplate(store, m);
  const id = store.templates.at(-1).id;
  saveNow();
  renderItems();
  toast(t('Modèle enregistré.'), () => { store = removeTemplate(store, id); saveNow(); renderItems(); });
}
function deleteTemplate(tpl) {
  const i = store.templates.indexOf(tpl);
  store = removeTemplate(store, tpl.id);
  saveNow();
  renderItems();
  toast(t('Modèle supprimé.'), () => {
    store.templates.splice(Math.min(i, store.templates.length), 0, tpl);
    saveNow();
    renderItems();
  });
}
function renameTpl(tpl, anchor) {
  askName(anchor, t('Renommer le modèle'), tpl.name, (name) => {
    const old = store.templates;
    store = renameTemplate(store, tpl.id, name);
    saveNow();
    renderItems();
    toast(t('Modèle renommé.'), () => { store = { ...store, templates: old }; saveNow(); renderItems(); });
  });
}

// Motif edit mode: the roll edits the motif of one block, everything else is dimmed. "Terminer" or Escape ends it.
function editMotif(id) {
  if (!blocksOf(draft()).some((b) => b.id === id) || !wide.matches) return;
  stopCapture();
  motifEdit = id;
  roll.select([]);
  refresh();
  roll.reveal(blocksOf(draft()).find((b) => b.id === id).beat);
  $('roll').focus();
}
function endMotif() {
  const id = motifEdit;
  if (id === null) return;
  motifEdit = null;
  refresh();
  roll.select([], blocksOf(draft()).some((b) => b.id === id) ? [id] : []);
}
function renderBanner() {
  const d = draft(), b = motifEdit !== null && blocksOf(d).find((x) => x.id === motifEdit), m = b && motifsOf(d).find((x) => x.id === b.motif);
  $('motifbanner').hidden = !m;
  if (!m) return;
  const n = blocksOf(d).filter((x) => x.motif === m.id).length;
  $('motifbannertxt').textContent = tn(n, "Motif « {name} » : vos changements s'appliquent à son bloc.", "Motif « {name} » : vos changements s'appliquent à ses {n} blocs.", { name: m.name });
}
$('motifdone').onclick = () => { endMotif(); $('roll').focus(); };

// Floating bars (DOM, in the roll box), placed at each frame when their frame moves: over the selected blocks, else
// over 2 selected notes or more.
let shownBar = '';
function renderBar() {
  const b = roll.blockBox(), r = b ?? roll.noteBox(), chords = !b && r && hasChords(), why = motifWhy(), k = !b && r ? selLayer() : 0;
  const key = r ? `${b ? 'b' : 'n'}|${Math.round(r.x0)}|${Math.round(r.y0)}|${Math.round(r.y1)}|${roll.blocks.join()}|${chords}|${why}|${k}` : '';
  if (key === shownBar) return;
  shownBar = key;
  $('blockbar').hidden = !b;
  $('notebar').hidden = !r || Boolean(b);
  if (b) {
    const d = draft(), n = roll.blocks.length, sel = blocksOf(d).filter((x) => roll.blocks.includes(x.id)), ms = [...new Set(sel.map((x) => x.motif))];
    const m = ms.length === 1 && motifsOf(d).find((x) => x.id === ms[0]), all = m ? blocksOf(d).filter((x) => x.motif === m.id).length : 0;
    $('bb-name').textContent = m ? m.name : tn(n, '{n} bloc', '{n} blocs');
    $('bb-count').textContent = m ? tn(all, '{n} bloc', '{n} blocs liés') : tn(ms.length, '{n} motif', '{n} motifs');
    setDisabled($('bb-edit'), n !== 1, t('Choisissez un seul bloc pour modifier son motif.'), t('Modifier le motif : tous ses blocs suivent (double-clic)'));
    setDisabled($('bb-detach'), false, '', tn(n, 'Détacher : le bloc devient des notes libres', 'Détacher : les {n} blocs deviennent des notes libres'));
    placeBar($('blockbar'), b);
  } else if (r) {
    setDisabled($('nb-motif'), Boolean(why), why, t('Créer un motif avec ces notes : écrit une fois, posé partout'));
    $('nb-arp').hidden = !chords;
    for (const x of $('notebar').querySelectorAll('[data-setlayer]')) x.setAttribute('aria-pressed', String(Number(x.dataset.setlayer) === k));
    placeBar($('notebar'), r);
  }
}
// The layer of all the chosen notes, or 0 when they differ. Kept per selection and draft.
let layerMemo = { d: null, key: '', v: 0 };
function selLayer() {
  const d = cur(), key = roll.selection.join();
  if (layerMemo.d !== d || layerMemo.key !== key) {
    const set = new Set(roll.selection), ks = new Set(d.notes.filter((n) => set.has(n.id)).map((n) => n.layer ?? 1));
    layerMemo = { d, key, v: ks.size === 1 ? [...ks][0] : 0 };
  }
  return layerMemo.v;
}
// Above the frame r, else under it, else at the top of the rows; inside the roll box.
function placeBar(bar, r) {
  const w = bar.offsetWidth, ht = bar.offsetHeight, W = bar.parentElement.clientWidth;
  let top = r.y0 - ht - 6;
  if (top < 0) top = r.y1 + 6;
  if (top + ht > r.height) top = r.top + 4;
  bar.style.left = `${Math.max(4, Math.min(r.x0, W - w - 4))}px`;
  bar.style.top = `${top}px`;
}
// True when the selected notes have a chord (2 notes or more that start together). Kept per selection and draft.
let chordMemo = { d: null, key: '', v: false };
function hasChords() {
  const d = cur(), key = roll.selection.join();
  if (chordMemo.d !== d || chordMemo.key !== key) chordMemo = { d, key, v: chordsToArpeggio(roll.selection, 'up', 0.5, tuning).apply(d) !== d };
  return chordMemo.v;
}
$('nb-motif').onclick = (e) => { if (!disabled(e.currentTarget)) createMotif(e.currentTarget); };
$('nb-repeat').onclick = (e) => showRepeatMenu(e.currentTarget);
$('nb-up').onclick = () => roll.actions.shift(1);
$('nb-down').onclick = () => roll.actions.shift(-1);
$('nb-arp').onclick = () => { if (!arpOpen) openArp(); $('arpchords').focus(); };
$('mcreate').onclick = (e) => { if (!disabled(e.currentTarget)) createMotif(e.currentTarget); };
$('marp').onclick = () => { if (arpOpen) closeArp(); else openArp(); };
$('bb-edit').onclick = (e) => { if (!disabled(e.currentTarget)) editMotif(roll.blocks[0]); };
$('bb-repeat').onclick = (e) => showRepeatMenu(e.currentTarget);
$('bb-up').onclick = () => roll.actions.shift(1);
$('bb-down').onclick = () => roll.actions.shift(-1);
$('bb-detach').onclick = () => {
  const ids = roll.blocks, c = chain(...ids.map((id) => detachBlock(id, tuning)));
  if (roll.run({ label: tn(ids.length, 'détacher le bloc', 'détacher {n} blocs'), apply: c.apply })) $('roll').focus();
};
$('bb-del').onclick = () => { roll.actions.remove(); $('roll').focus(); };

// A motif row dropped on the roll: a block at the beat under the pointer (snapped). The roll shows it before the drop.
$('roll').addEventListener('dragover', (e) => {
  if (!dragMotif || !hist) return;
  const p = roll.at(e.clientX, e.clientY);
  const next = p && { motif: dragMotif, beat: Math.max(0, snap(p.beat, view.snap ? view.grid : 0)) };
  if (next) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  if (next?.beat !== drop?.beat) { drop = next; roll.invalidate(); }
});
$('roll').addEventListener('dragleave', () => { drop = null; roll.invalidate(); });
$('roll').addEventListener('drop', (e) => {
  if (!drop) return;
  e.preventDefault();
  const { motif, beat } = drop;
  dragMotif = drop = null;
  placeAt(placeMotif(motif, beat), itemKey('motif', motif, draft().uid));
});
// Notes drawn as a preview in the roll: the arpeggio of the panel at the playhead, or the motif dragged over the roll.
function phantom() {
  if (arpOpen) return arpNotes().map((n) => ({ ...n, beat: n.beat + here() }));
  const m = drop && motifsOf(draft()).find((x) => x.id === drop.motif);
  return m ? m.notes.map((n) => ({ ...n, beat: n.beat + drop.beat })) : null;
}

/* ---------- Quick access and explorer ---------- */
// The items: the lessons (drafts), the motifs of the open lesson and the templates. Each has a key (studio-model.js,
// itemKey), for the favourites and the recent items of the store. See docs/studio.md, "Quick access and explorer".
const KINDS = { lesson: t('Leçon'), motif: t('Motif'), template: t('Modèle') };
const KIND_ICONS = { lesson: 'form', motif: 'motif', template: 'bookmark' };
function item(kind, obj) {
  const key = kind === 'lesson' ? itemKey(kind, obj.uid) : itemKey(kind, obj.id, draft()?.uid);
  return { key, kind, obj, name: (kind === 'lesson' ? obj.title : obj.name).trim() || (kind === 'lesson' ? t('Sans titre') : t('Sans nom')) };
}
// The item of a key, or null. A motif shows with its open lesson only.
function itemOf(key) {
  const obj = findItem(store, key), { kind, uid } = readKey(key);
  return obj && (kind !== 'motif' || uid === draft()?.uid) ? item(kind, obj) : null;
}
const isOpen = (it) => it.kind === 'lesson' && it.obj.uid === draft()?.uid;
const isFav = (it) => (store.favs ?? []).includes(it.key);
const favItems = () => (store.favs ?? []).map(itemOf).filter(Boolean);
function picture(it) {
  if (it.kind !== 'lesson') return motifThumb(it.obj);
  const notes = notesOf(it.obj);
  return thumb(it.obj, notes, Math.max(4, ...notes.map((n) => n.beat + n.length)));
}
const bars = (beats, perBar) => tn(Math.max(1, Math.ceil(beats / perBar - 1e-9)), '{n} mesure', '{n} mesures');
const notesN = (n) => tn(n, '{n} note', '{n} notes');
// Two short lines of facts, so that a card never cuts them: [length in bars and notes, the date of a lesson or the
// blocks of a motif]. mixed: the kind starts the second line (search, favourites).
function factLines(it, mixed = false) {
  const o = it.obj, perBar = draft()?.beatsPerBar ?? 4, kind = mixed ? [KINDS[it.kind]] : [];
  if (it.kind === 'lesson') {
    const n = notesOf(o).length, date = new Date(o.updated).toLocaleDateString(lang, { day: 'numeric', month: 'short' });
    return [n ? `${bars(songEnd(o), o.beatsPerBar)}, ${notesN(n)}` : t('Aucune note'), [...kind, date].join(', ')];
  }
  const size = `${bars(o.length, perBar)}, ${notesN(o.notes.length)}`;
  if (it.kind === 'template') return [size, kind.join('')];
  const n = blocksOf(draft()).filter((b) => b.motif === o.id).length;
  return [size, [...kind, n ? tn(n, 'liés : {n} bloc', 'liés : {n} blocs') : t('aucun bloc')].join(', ')];
}
const facts = (it) => factLines(it).filter(Boolean).join(', ');
// The main action of an item: "Ouvrir" a lesson, "Poser" a motif or a template at the playhead. The explorer closes.
function mainAction(it) {
  if (it.kind === 'lesson') {
    return { icon: 'edit', text: t('Ouvrir'), label: t('Ouvrir la leçon'), off: isOpen(it), why: t('Cette leçon est déjà ouverte.'),
      run: () => { toggleExplorer(false); openDraft(it.obj.uid); } };
  }
  const off = !hist || !wide.matches, why = it.kind === 'motif' ? '' : t('Ouvrez une leçon pour poser le modèle.');
  return it.kind === 'motif'
    ? { icon: 'stamp', text: t('Poser'), label: t('Poser un bloc à la tête de lecture'), off, why,
      run: () => { toggleExplorer(false); placeAt(placeMotif(it.obj.id, here()), it.key); } }
    : { icon: 'stamp', text: t('Poser'), label: t('Poser le modèle à la tête de lecture : il devient un motif de cette leçon'), off, why,
      run: () => { toggleExplorer(false); placeAt(motifFromTemplate(it.obj, here()), it.key); } };
}
const runMain = (it) => { const a = mainAction(it); if (!a.off) a.run(); };
// The star of an item. The focus stays on the star of the same item after the lists are made again.
function star(it) {
  const on = isFav(it), b = ibtn('star', on ? t('Retirer des favoris') : t('Ajouter aux favoris'), () => {
    const where = b.closest('[id]')?.id;
    store = toggleFav(store, it.key);
    saveStore(store);
    renderItems();
    $(where)?.querySelector(`[data-star="${CSS.escape(it.key)}"]`)?.focus();
  });
  b.classList.add('st-star');
  b.dataset.star = it.key;
  b.setAttribute('aria-pressed', String(on));
  return b;
}
function renderItems() {
  renderQuick();
  renderExplorer();
}

// Tab "Rapide": the favourites (8 at most, then "Tout voir" in the explorer) and the recent items.
const FAV_MAX = 8;
function renderQuick() {
  const favs = favItems(), recents = (store.recents ?? []).map(itemOf).filter(Boolean);
  $('favlist').replaceChildren(...favs.slice(0, FAV_MAX).map(quickRow));
  $('nofavs').hidden = favs.length > 0;
  $('favall').hidden = favs.length <= FAV_MAX;
  $('favall').textContent = t('Tout voir ({n})', { n: favs.length });
  $('recentlist').replaceChildren(...recents.map(quickRow));
  $('norecents').hidden = recents.length > 0;
}
// The picture and the name (2 lines at most); under them the kind icon, the main action and the star.
function quickRow(it) {
  const a = mainAction(it), btn = h('button', { type: 'button', className: 'btn st-sbtn', textContent: a.text, onclick: () => { if (!a.off) a.run(); } });
  setDisabled(btn, a.off, a.why, a.label);
  const kind = isOpen(it) ? t('Leçon ouverte') : KINDS[it.kind], mark = icon(KIND_ICONS[it.kind]);
  mark.classList.add('st-kind');
  mark.setAttribute('aria-hidden', 'true');
  const li = h('li', { className: `st-qrow${isOpen(it) ? ' now' : ''}`, title: `${lead(kind, it.name)}\n${facts(it)}` },
    picture(it), h('b', { textContent: it.name }), mark, btn, star(it));
  li.setAttribute('aria-label', lead(kind, it.name));
  if (isOpen(it)) li.setAttribute('aria-current', 'true');
  return li;
}
$('favall').onclick = () => toggleExplorer(true, 'favs');

// Explorer: over the main area, under the header. Chips (view.chip), search in all the chips ("/"), sort (view.sort),
// a create button for the chip, the grid of cards and the detail pane of the chosen card. Below 900 px it is the list
// of the lessons, to open one read only.
let xOpen = false, xSel = null; // xSel: the key of the chosen card.
function toggleExplorer(on = !xOpen, chip) {
  if (on && chip) {
    $('xsearch').value = '';
    xSel = null;
    setView({ chip });
  }
  if (on === xOpen) return renderExplorer();
  const back = !on && $('explorer').contains(document.activeElement);
  xOpen = on;
  if (on) closeArp();
  renderExplorer();
  if (on) ($('xgrid').querySelector('[tabindex="0"]') ?? $('xsearch')).focus();
  else if (back) $('explorebtn').focus();
}
function explorerItems() {
  const d = draft(), q = norm($('xsearch').value.trim()), chip = wide.matches ? view.chip : 'lessons';
  const lessons = store.drafts.map((x) => item('lesson', x)), motifs = motifsOf(d).map((m) => item('motif', m));
  const templates = (store.templates ?? []).map((x) => item('template', x));
  // The search looks in all the chips (the lessons only below 900 px).
  const list = q ? (wide.matches ? [...lessons, ...motifs, ...templates] : lessons).filter((it) => norm(it.name).includes(q))
    : { lessons, motifs, templates, favs: favItems() }[chip];
  const rank = (it) => { const i = (store.recents ?? []).indexOf(it.key); return i < 0 ? RECENT_MAX : i; };
  const sorted = list.map((it, i) => ({ it, i })).sort(view.sort === 'name' ? (a, b) => a.it.name.localeCompare(b.it.name, lang)
    : (a, b) => rank(a.it) - rank(b.it) || (b.it.obj.updated ?? '').localeCompare(a.it.obj.updated ?? '') || b.i - a.i);
  return { list: sorted.map((x) => x.it), q, chip, mixed: Boolean(q) || chip === 'favs' };
}
function renderExplorer() {
  $('explorer').hidden = !xOpen;
  $('explorebtn').setAttribute('aria-pressed', String(xOpen));
  if (!xOpen && wide.matches) return;
  const { list, q, chip, mixed } = explorerItems();
  for (const b of $('xchips').children) {
    b.setAttribute('aria-checked', String(b.dataset.chip === chip));
    b.tabIndex = b.dataset.chip === chip ? 0 : -1;
  }
  $('xsort').value = view.sort;
  if (!list.some((it) => it.key === xSel)) xSel = null;
  const focus = $('xgrid').contains(document.activeElement) && document.activeElement.dataset.key;
  $('xgrid').replaceChildren(...list.map((it, k) => card(it, it.key === xSel || (!xSel && k === 0), mixed)));
  if (focus) $('xgrid').querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus();
  $('xnone').hidden = list.length > 0;
  $('xnone').textContent = q ? t('Aucun résultat.') : {
    lessons: t('Aucune leçon sur cet appareil.'),
    motifs: draft() ? t("Cette leçon n'a aucun motif. Choisissez des notes, puis « Créer un motif ».") : t('Ouvrez une leçon pour voir ses motifs.'),
    templates: t('Aucun modèle. Enregistrez un motif comme modèle pour le réutiliser dans toutes vos leçons.'),
    favs: t("Aucun favori. Cliquez sur l'étoile d'une carte."),
  }[chip];
  renderCreate(chip);
  renderDetail(xSel && itemOf(xSel));
}
// A card: the picture, the name, one line of facts (with the kind when the list mixes the kinds), the star.
// tab: the card that the Tab key reaches (the chosen card, else the first one); the arrows move between the cards.
// The name and the facts have 2 lines each, reserved (studio.css). "Ouverte" is on the corner of the picture.
function card(it, tab, mixed) {
  const [f1, f2] = factLines(it, mixed);
  const b = h('button', { type: 'button', className: 'st-xopen', title: `${it.name}\n${[f1, f2].filter(Boolean).join(', ')}`,
    onclick: () => (wide.matches ? pick(it.key) : runMain(it)), ondblclick: () => runMain(it) },
  picture(it), h('b', { textContent: it.name }), h('small', { textContent: f1 }), h('small', { textContent: f2 }));
  b.dataset.key = it.key;
  b.tabIndex = tab ? 0 : -1;
  b.setAttribute('aria-pressed', String(it.key === xSel));
  if (isOpen(it)) b.setAttribute('aria-current', 'true');
  const li = h('li', { className: `st-xcard${isOpen(it) ? ' now' : ''}` }, b, star(it));
  if (isOpen(it)) li.append(h('span', { className: 'st-tag', textContent: t('Ouverte') }));
  return li;
}
function pick(key) {
  xSel = key;
  renderExplorer();
  $('xgrid').querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}
// Arrows move in the grid (a row has as many cards as share the top of the first one), Enter does the main action.
$('xgrid').addEventListener('keydown', (e) => {
  const cards = [...$('xgrid').querySelectorAll('.st-xopen')], i = cards.indexOf(e.target);
  if (i < 0) return;
  if (e.key === 'Enter') { e.preventDefault(); runMain(itemOf(cards[i].dataset.key)); return; }
  const top = cards[0].getBoundingClientRect().top, cols = cards.filter((c) => c.getBoundingClientRect().top === top).length;
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols, Home: -cards.length, End: cards.length }[e.key];
  if (!d) return;
  e.preventDefault();
  pick(cards[Math.max(0, Math.min(cards.length - 1, i + d))].dataset.key);
});
// The create button of the chip. Its width is fixed (studio.css): the bar does not move when the chip changes. Below
// 1100 px it shows its icon only: its name and its tooltip start with its text, the same in both.
function renderCreate(chip) {
  const b = $('xcreate'), set = (text, off, why, help) => {
    $('xcreatetxt').textContent = text;
    setDisabled(b, off, lead(text, why), lead(text, help));
    b.setAttribute('aria-label', b.title);
  };
  if (chip === 'motifs') {
    const why = hist ? motifWhy() : t('Ouvrez une leçon pour créer un motif.');
    set(t('Créer un motif'), Boolean(why), lower(why), t('avec les notes choisies, écrit une fois, posé partout'));
  } else if (chip === 'templates') {
    set(t('Nouveau modèle'), !motifsOf(draft()).length, hist ? t("la leçon n'a aucun motif, créez d'abord un motif.") : t('ouvrez une leçon pour enregistrer un de ses motifs.'),
      t('choisissez un motif de la leçon, puis « Enregistrer comme modèle »'));
  } else {
    set(t('Nouvelle leçon'), false, '', t('vide, depuis le parcours ou un fichier MIDI'));
  }
}
$('xcreate').onclick = (e) => {
  const b = e.currentTarget;
  if (disabled(b)) return;
  if (view.chip === 'motifs') return createMotif(b);
  if (view.chip !== 'templates') return openMenuAt($('newmenu'), b);
  // A template comes from a motif: the motifs of the lesson, the first one chosen, its button "Enregistrer comme modèle".
  $('xsearch').value = '';
  setView({ chip: 'motifs' });
  pick(item('motif', motifsOf(draft())[0]).key);
  $('xdetail').querySelector('[data-act="template"]')?.focus();
};
// The detail pane: the chosen card and all its actions, as buttons with a text.
function renderDetail(it) {
  if (!it) return $('xdetail').replaceChildren(h('p', { textContent: t('Choisissez une carte pour voir ses actions. Double-clic ou Entrée : ouvrir ou poser.') }));
  // fn gets the button: the name popover opens under it.
  const o = it.obj, a = mainAction(it), act = (id, text, label, fn) => {
    const b = textBtn(id, text, false, '', label, () => fn(b));
    b.dataset.act = id === 'bookmark' ? 'template' : id;
    return b;
  };
  const acts = [textBtn(a.icon, a.text, a.off, a.why, a.label, a.run)];
  if (it.kind === 'lesson') {
    acts.push(
      act('copy', t('Dupliquer'), t("Dupliquer la leçon : la copie s'ouvre"), () => pick(itemKey('lesson', duplicateDraft(o.uid)))),
      act('rename', t('Renommer'), t('Renommer la leçon'), (b) => askName(b, t('Renommer la leçon'), o.title, (v) => renameDraft(o.uid, v), 120)),
      act('download', t('Exporter'), t('Exporter la leçon : lesson.json et song.mid'), () => { if (!isOpen(it)) openDraft(o.uid); openExport(); }),
      act('trash', t('Supprimer'), t('Supprimer la leçon de cet appareil'), () => askDelete(o.uid)));
  } else if (it.kind === 'motif') {
    acts.push(
      act('edit', t('Modifier'), t('Modifier le motif : tous ses blocs suivent'), () => { toggleExplorer(false); editFromList(o); }),
      act('rename', t('Renommer'), t('Renommer le motif'), (b) => askRename(o, b)),
      act('bookmark', t('Enregistrer comme modèle'), t('Enregistrer comme modèle pour toutes vos leçons'), () => saveTemplate(o)),
      act('trash', t('Supprimer'), t('Supprimer le motif et ses blocs'), () => deleteMotif(o)));
  } else {
    acts.push(
      act('rename', t('Renommer'), t('Renommer le modèle'), (b) => renameTpl(o, b)),
      act('trash', t('Supprimer'), t('Supprimer le modèle'), () => deleteTemplate(o)));
  }
  const on = isFav(it), favTxt = on ? t('Retirer des favoris') : t('Ajouter aux favoris');
  acts.push(act('star', favTxt, favTxt, () => {
    store = toggleFav(store, it.key);
    saveStore(store);
    renderItems();
    $('xdetail').querySelector('[data-act="star"]')?.focus();
  }));
  $('xdetail').replaceChildren(picture(it), h('h3', { textContent: it.name, title: it.name }),
    h('p', { textContent: isOpen(it) ? t('Leçon ouverte') : KINDS[it.kind] }), h('p', { textContent: facts(it), title: facts(it) }), h('div', { className: 'st-xacts' }, ...acts));
}
for (const b of $('xchips').children) b.onclick = () => { setView({ chip: b.dataset.chip }); xSel = null; renderExplorer(); };
arrows($('xchips'), (b) => b.click());
$('xsearch').addEventListener('input', () => { xSel = null; renderExplorer(); });
$('xsort').onchange = (e) => { setView({ sort: e.target.value }); renderExplorer(); };
$('xclose').onclick = () => toggleExplorer(false);
$('explorebtn').onclick = () => toggleExplorer();

/* ---------- Arpeggio panel ---------- */
// A popover over the left column (manual: a click on the roll does not close it), so that the roll shows the result
// at the playhead. The last choices stay in view.arp; the root string in this page only.
let arpOpen = false, arpRoot = -1, listenTimers = [];
const arpOpts = () => ({ root: arpRoot, size: view.arp.size, figure: view.arp.figure, step: view.arp.step, beats: view.arp.bars * draft().beatsPerBar });
const arpNotes = () => arpeggioNotes(arpOpts(), tuning);
function openArp() {
  if (!hist || !wide.matches) return;
  const { rank } = pitchOrder(tuning), low = cur().notes.filter((n) => roll.selection.includes(n.id)).sort((a, b) => rank[a.string] - rank[b.string])[0];
  if (low) arpRoot = low.string;
  arpOpen = true;
  const s = roll.span; // The playhead in view, clear of the panel.
  if (playhead < s.start + (s.end - s.start) * 0.12 || playhead > s.end - 1) roll.scrollTo(playhead - (s.end - s.start) * 0.15);
  const pop = $('arppop'), r = $('roll').getBoundingClientRect();
  pop.showPopover();
  pop.style.left = '8px';
  pop.style.top = `${Math.max(8, Math.min(r.top + 4, innerHeight - pop.offsetHeight - 8))}px`;
  for (const id of ['arpbtn', 'marp']) $(id).setAttribute('aria-expanded', 'true');
  renderArp();
  renderHint();
  $('arproot').focus();
}
function closeArp() {
  if (!arpOpen) return;
  arpOpen = false;
  stopListen();
  $('arppop').hidePopover();
  for (const id of ['arpbtn', 'marp']) $(id).setAttribute('aria-expanded', 'false');
  renderHint();
  roll.invalidate();
}
function renderArp() {
  for (const g of $('arppop').querySelectorAll('[data-key]')) {
    for (const b of g.children) {
      const on = String(view.arp[g.dataset.key]) === b.dataset.v;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
  $('arproot').value = String(arpRoot);
  setDisabled($('arpadd'), false, '', motifEdit === null ? t("Ajouter l'arpège à la tête de lecture, comme un motif") : t("Ajouter l'arpège au motif, à la tête de lecture"));
  renderArpChords();
  roll.invalidate();
}
// "Arpéger les accords choisis": active when the chosen free notes have a chord (2 notes or more that start together).
function renderArpChords() {
  const why = !roll.selection.length ? t('Sélectionnez des accords plaqués : des notes qui commencent ensemble.')
    : !hasChords() ? t("La sélection n'a pas d'accord plaqué : il faut au moins deux notes qui commencent ensemble.") : '';
  setDisabled($('arpchords'), Boolean(why), why, t('Arpéger les accords choisis : chaque accord devient la figure, au rythme choisi'));
}
for (const g of $('arppop').querySelectorAll('[data-key]')) {
  const pick = (b) => {
    const v = g.dataset.key === 'figure' ? b.dataset.v : Number(b.dataset.v);
    setView({ arp: { ...view.arp, [g.dataset.key]: v } });
    renderArp();
  };
  for (const b of g.children) b.onclick = () => pick(b);
  arrows(g, pick);
}
$('arproot').onchange = (e) => { arpRoot = Number(e.target.value); renderArp(); };
// The strings of "Accord sur", in pitch order. Made again when the key changes (fa or fa♯).
function renderRoots() {
  $('arproot').replaceChildren(...pitchOrder(tuning).order.map((i) => {
    return h('option', { value: i, textContent: t('{note}, corde {n}', { note: noteLabel(tuning.strings[i].midi), n: i + 1 }) });
  }));
  $('arproot').value = String(arpRoot);
}
$('arpbtn').onclick = (e) => { if (arpOpen) closeArp(); else if (!disabled(e.currentTarget)) openArp(); };
$('arpclose').onclick = () => { closeArp(); $('arpbtn').focus(); };
$('arppop').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeArp(); $('arpbtn').focus(); } });
function stopListen() { listenTimers.forEach(clearTimeout); listenTimers = []; }
// "Écouter": the arpeggio once, at the bpm of the draft.
$('arplisten').onclick = () => {
  stopListen();
  audio.unlock(tuning.strings.map((s) => s.midi));
  const spb = 60 / draft().bpm;
  listenTimers = arpNotes().map((n) => setTimeout(() => { audio.pluck(tuning.strings[n.string].midi); roll.light(n.string); lightRing(n.string); }, n.beat * spb * 1000));
};
// The arpeggio motif and its block, with the notes in the active layer (addArpeggio adds the motif at the end).
function arpMotif(beat) {
  const c = addArpeggio(arpOpts(), beat, tuning), k = view.layer;
  return k < 2 ? c : { label: c.label, apply: (d) => {
    const x = c.apply(d), m = x.motifs.at(-1);
    return { ...x, motifs: [...x.motifs.slice(0, -1), { ...m, notes: m.notes.map((n) => withLayer(n, k)) }] };
  } };
}
// "Ajouter": a new motif and its block at the playhead, selected. In motif edit mode: the notes go into the motif.
$('arpadd').onclick = () => {
  const beat = here();
  const done = motifEdit === null ? roll.run(arpMotif(beat))
    : roll.run(addNotes(arpNotes().map((n) => withLayer({ string: n.string, beat: n.beat + beat, length: n.length }, view.layer)), t('ajouter un arpège')));
  if (!done) return;
  closeArp();
  $('roll').focus();
};
$('arpchords').onclick = (e) => {
  if (disabled(e.currentTarget) || !roll.run(chordsToArpeggio(roll.selection, view.arp.figure, view.arp.step, tuning))) return;
  closeArp();
  $('roll').focus();
};

/* ---------- Motif toolbar group ---------- */
$('repeatbtn').onclick = (e) => showRepeatMenu(e.currentTarget);
$('shiftup').onclick = (e) => { if (!disabled(e.currentTarget)) roll.actions.shift(1); };
$('shiftdown').onclick = (e) => { if (!disabled(e.currentTarget)) roll.actions.shift(-1); };
$('motifbtn').onclick = (e) => { if (!disabled(e.currentTarget)) createMotif(e.currentTarget); };

/* ---------- Layers ---------- */
// See docs/studio.md, "Layers". The commands go through run: in motif edit mode they change the motif.
const LAYER_EMPTY = t('Aucune note libre. Ajoutez des notes ou modifiez un motif.');
const LAYER_PROP = t('Proposer les paliers (sélection, sinon tout)');
// The layer k for the chosen notes ("Palier" of the note bar, Shift+1 to Shift+3).
function putLayer(k) {
  if (run(setLayer(roll.selection, k))) toast(`${hist.undoLabel[0].toUpperCase()}${hist.undoLabel.slice(1)}.`, undo);
}
// Shift+1 to Shift+3 in the roll: the layer of the chosen notes, else the active layer.
function layerKey(k) {
  if (roll.selection.length) putLayer(k);
  else setView({ layer: k });
}
// "Proposer les paliers": applyLayers on the chosen notes, else on all the free notes (in motif edit mode: the notes
// of the motif).
function suggestLayers() {
  const ids = roll.selection;
  if (!run(applyLayers(ids, tuning))) return toast(t('Rien à changer : les paliers proposés sont déjà en place.'));
  const set = new Set(ids), notes = cur().notes.filter((n) => !ids.length || set.has(n.id));
  const count = (k) => notes.filter((n) => n.layer === k).length;
  toast(t('Paliers proposés : {two} au palier 2, {three} au palier 3.', { two: count(2), three: count(3) }), undo);
}
$('layerprop').onclick = (e) => { if (!disabled(e.currentTarget)) suggestLayers(); };
for (const b of $('notebar').querySelectorAll('[data-setlayer]')) b.onclick = () => putLayer(Number(b.dataset.setlayer));
// Narrow toolbar: one button with the active layer; its menu has the three layers and "Proposer les paliers".
$('layerbtn').onclick = (e) => {
  const m = $('layermenu'), names = [t('Palier 1 : notes de base, version Simple'), t('Palier 2 : notes ajoutées, version Enrichie'), t('Palier 3 : notes ajoutées, version Complète')];
  m.replaceChildren(...names.map((name, i) => {
    const on = view.layer === i + 1, b = menuItem(m, name, '', false, '', () => setView({ layer: i + 1 }));
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(on));
    b.lastChild.replaceWith(on ? icon('check') : '');
    return b;
  }), h('hr'), menuItem(m, t('Proposer les paliers'), '', !cur()?.notes.length, LAYER_EMPTY, suggestLayers));
  openMenuAt(m, e.currentTarget);
};

/* ---------- Menus ---------- */
function openMenu(menu, x, y) {
  menu.showPopover();
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  menu.querySelector('button:not([aria-disabled="true"])')?.focus();
}
function openMenuAt(menu, btn) {
  const r = btn.getBoundingClientRect();
  openMenu(menu, r.left, r.bottom + 4);
}
for (const m of document.querySelectorAll('.st-menu')) {
  m.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...m.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  });
}
function menuItem(menu, label, key, off, why, fn) {
  const b = h('button', { type: 'button', onclick: () => {
    if (off) return;
    menu.hidePopover();
    $('roll').focus();
    fn();
  } }, h('span', { textContent: label }), h('kbd', { textContent: key }));
  b.setAttribute('role', 'menuitem');
  if (off) { b.setAttribute('aria-disabled', 'true'); b.title = why; }
  return b;
}
const strumItems = (m) => {
  const off = roll.selection.length < 2, why = t('Sélectionnez au moins deux notes.');
  return [
    menuItem(m, t("Gratter vers l'aigu"), 'S', off, why, () => roll.actions.strum('up')),
    menuItem(m, t('Gratter vers le grave'), t('Maj+S'), off, why, () => roll.actions.strum('down')),
  ];
};
// at.section: the section under a right click in the section band, else -1 (then the section that loops, if any).
function showRollMenu(x, y, at = { section: -1 }) {
  const m = $('ctxmenu'), notes = !roll.selection.length, none = notes && !roll.blocks.length, A = roll.actions, pick = t('Sélectionnez des notes.');
  const d = draft(), k = at.section >= 0 ? at.section : section, s = d.sections[k], r = selRange(), why = motifWhy();
  m.replaceChildren(
    menuItem(m, t('Couper'), 'Ctrl+X', none, PICK_WHY, A.cut),
    menuItem(m, t('Copier'), 'Ctrl+C', none, PICK_WHY, A.copy),
    menuItem(m, t('Coller'), 'Ctrl+V', !roll.hasClip, t('Copiez des notes avant de coller.'), A.paste),
    menuItem(m, t('Dupliquer'), 'Ctrl+D', none, PICK_WHY, A.duplicate),
    menuItem(m, t('Supprimer'), t('Suppr'), none, PICK_WHY, A.remove),
    h('hr'),
    menuItem(m, t('Aligner sur la grille'), 'Q', notes, pick, A.quantize),
    menuItem(m, t('Nettoyer'), 'N', !cleanIds().length, CLEAN_WHY, cleanUp),
    ...strumItems(m),
    menuItem(m, t('Créer un motif'), '', Boolean(why), why, () => createMotif($('motifbtn'))),
    menuItem(m, t('Modifier le motif'), '', roll.blocks.length !== 1, t('Faites un clic droit sur un bloc.'), () => editMotif(roll.blocks[0])),
    h('hr'),
    menuItem(m, t('Commenter le passage'), '', !s, t('Faites un clic droit sur un passage de la bande pour le commenter.'), () => commentRange(s.startBeat, s.endBeat)),
    menuItem(m, t('Commenter la sélection'), '', none, PICK_WHY, () => commentRange(r.start, r.end)),
    menuItem(m, t('Reprendre le passage'), '', !s || !(s.endBeat > s.startBeat) || motifEdit !== null,
      motifEdit !== null ? t('Terminez la modification du motif.') : t('Faites un clic droit sur un passage de la bande pour le reprendre.'), () => reprise(k)),
    h('hr'),
    menuItem(m, t('Annuler|défaire'), 'Ctrl+Z', !hist.canUndo, t('Rien à annuler'), undo),
    menuItem(m, t('Rétablir'), 'Ctrl+Y', !hist.canRedo, t('Rien à rétablir'), redo),
  );
  openMenu(m, x, y);
}
// Strum commands and the spread between two strings (also used by the strum tool).
function showStrumMenu(btn) {
  const m = $('strummenu');
  const group = h('div', { role: 'group' }, h('p', { className: 'st-menu-label', textContent: t('Écart entre deux cordes') }), ...STRUM_MS.map((ms) => {
    const on = view.strumMs === ms, b = menuItem(m, `${ms} ms`, '', false, '', () => setView({ strumMs: ms }));
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(on));
    b.lastChild.replaceWith(on ? icon('check') : '');
    return b;
  }));
  group.setAttribute('aria-label', t('Écart entre deux cordes'));
  group.firstChild.setAttribute('aria-hidden', 'true');
  m.replaceChildren(...strumItems(m), h('hr'), group);
  openMenuAt(m, btn);
}
$('importbtn').onclick = (e) => openMenuAt($('importmenu'), e.currentTarget);
$('newbtn').onclick = (e) => openMenuAt($('newmenu'), e.currentTarget);
$('m-importmidi').onclick = () => { $('importmenu').hidePopover(); openMidiDialog(); };
$('m-importfolder').onclick = () => { $('importmenu').hidePopover(); $('folderfiles').click(); };
$('m-new').onclick = () => { $('newmenu').hidePopover(); newLesson(); };
$('m-path').onclick = () => { $('newmenu').hidePopover(); openPathDialog(); };
$('m-newmidi').onclick = () => { $('newmenu').hidePopover(); openMidiDialog(); };
$('emptymidi').onclick = () => openMidiDialog();
$('emptypath').onclick = () => openPathDialog();
$('emptynew').onclick = newLesson;

/* ---------- MIDI import ---------- */
let imp = null; // { title, data, tracks: Set, key, keySet, shift, shiftSet, grid, fixes, result }. key: a tuning id of KEYS.
const impTuning = () => tuningOf(imp.key);

function openMidiDialog(file) {
  setErr($('midierror'), '');
  if (!$('dlg-midi').open) $('dlg-midi').showModal();
  if (file) loadMidiFile(file);
}

// A bad file shows an error and keeps the file read before.
async function loadMidiFile(file) {
  let data = null;
  try { data = readMidi(new Uint8Array(await file.arrayBuffer())); } catch { /* not a MIDI file */ }
  if (!data || !data.notes.length) {
    setErr($('midierror'), data ? t('Ce fichier ne contient aucune note.') : t("Ce fichier n'est pas un fichier MIDI valide."));
    return;
  }
  setErr($('midierror'), '');
  imp = { title: file.name.replace(/\.[^.]+$/, ''), data, tracks: new Set(data.tracks.filter((x) => !x.drum).map((x) => x.index)),
    key: 'valiha-16', keySet: false, shift: 0, shiftSet: false, grid: Number($('midigrid').value), fixes: {} };
  $('miditracks').replaceChildren(...data.tracks.map((x) => {
    const box = h('input', { type: 'checkbox', checked: imp.tracks.has(x.index), onchange: (e) => {
      if (e.target.checked) imp.tracks.add(x.index); else imp.tracks.delete(x.index);
      renderImport();
    } });
    return h('label', {}, box, `${x.name} (${notesN(x.count)})`);
  }));
  $('midiopts').hidden = false;
  renderImport();
}

// The key that fits the notes best (bestKey: a tune with fa♯ and no fa goes in Sol), until the teacher chooses one.
function renderImport() {
  const notes = imp.data.notes.filter((n) => imp.tracks.has(n.track)), midis = notes.map((n) => n.midi);
  if (!imp.keySet) imp.key = bestKey(midis, KEYS.map((k) => tunings[k.tuning]));
  checkRadios($('midikey'), (b) => b.dataset.tuning === imp.key);
  if (!imp.shiftSet) imp.shift = bestShift(midis, impTuning());
  $('midishift').value = imp.shift;
  const fit = fitCount(midis, impTuning(), imp.shift);
  $('midifit').textContent = tn(fit, '{n} note sur {all} trouve une corde.', '{n} notes sur {all} trouvent une corde.', { all: notes.length });
  imp.notes = notes;
  imp.result = mapNotes(notes, impTuning(), imp.shift, imp.grid, imp.fixes);
  const missing = imp.result.unplayable;
  $('midimissing').replaceChildren(missing.length ? h('div', { className: 'st-missing' }, ...missing.flatMap((u) => {
    const near = impTuning().strings[u.nearest];
    const select = h('select', { onchange: (e) => {
      imp.fixes[u.midi] = e.target.value === 'drop' ? 'drop' : Number(e.target.value);
      renderImportResult();
    } }, h('option', { value: 'drop', textContent: t('Supprimer') }), h('option', { value: u.nearest, textContent: t('Remplacer par {note}', { note: noteLabel(near.midi) }) }));
    select.value = String(imp.fixes[u.midi] ?? 'drop');
    select.setAttribute('aria-label', t('Notes {note}', { note: u.name }));
    return [h('span', { textContent: lead(u.name, notesN(u.count)) }), select];
  })) : h('p', { className: 'st-note', textContent: t('Toutes les notes trouvent une corde.') }));
  renderImportResult();
}

function renderImportResult() {
  imp.result = mapNotes(imp.notes, impTuning(), imp.shift, imp.grid, imp.fixes);
  const warn = [];
  if (imp.data.tempoCount > 1) warn.push(t('Le fichier change de tempo. La leçon garde un tempo fixe : {bpm} bpm.', { bpm: imp.data.bpm }));
  if (imp.result.merged) warn.push(tn(imp.result.merged, '{n} note en double sur la même corde a été fusionnée.', '{n} notes en double sur la même corde ont été fusionnées.'));
  $('midiwarn').replaceChildren(...warn.map((x) => h('li', {}, icon('alert'), h('span', { textContent: x }))));
  setDisabled($('midigo'), !imp.result.notes.length, t('Choisissez au moins une piste avec des notes à importer.'), tn(imp.result.notes.length, 'Importer {n} note', 'Importer {n} notes'));
}

$('midishift').append(...Array.from({ length: 49 }, (_, k) => {
  const s = k - 24;
  return h('option', { value: s, textContent: s > 0 ? `+${s}` : String(s) });
}));
$('midishift').onchange = (e) => { if (imp) { imp.shift = Number(e.target.value); imp.shiftSet = true; renderImport(); } };
for (const b of $('midikey').children) b.onclick = () => { if (imp) { imp.key = b.dataset.tuning; imp.keySet = true; imp.fixes = {}; renderImport(); } };
arrows($('midikey'), (b) => b.click());
$('midigrid').onchange = (e) => { if (imp) { imp.grid = Number(e.target.value); renderImportResult(); } };
$('midifile').onchange = (e) => { if (e.target.files[0]) loadMidiFile(e.target.files[0]); };
$('midigo').onclick = (e) => { if (!imp || disabled(e.currentTarget)) e.preventDefault(); };
$('dlg-midi').addEventListener('close', () => {
  const go = $('dlg-midi').returnValue === 'import' && imp?.result.notes.length;
  if (go) {
    const notes = imp.result.notes.map((n, k) => ({ id: k + 1, ...n }));
    addDraft({ ...newDraft(stamp()), author: latest()?.author ?? '', title: imp.title, id: slugify(imp.title), tuning: imp.key,
      bpm: imp.data.bpm, beatsPerBar: imp.data.beatsPerBar, notes }, tn(notes.length, 'Fichier importé : {n} note.', 'Fichier importé : {n} notes.'));
  }
  imp = null;
  $('midifile').value = '';
  $('midiopts').hidden = true;
  $('dlg-midi').returnValue = '';
});

/* ---------- Lesson folder import ---------- */
async function importFolder(files) {
  const json = files.find((f) => /\.json$/i.test(f.name)), mid = files.find((f) => /\.midi?$/i.test(f.name));
  if (!json || !mid) return toast(t('Choisissez les deux fichiers du dossier : lesson.json et song.mid.'));
  try {
    const meta = JSON.parse(await json.text());
    const { draft: d, dropped } = lessonToDraft(meta, new Uint8Array(await mid.arrayBuffer()), tuningOf(meta.tuning), globalThis.Midi, stamp());
    addDraft(d, dropped ? tn(dropped, 'Leçon importée. {n} note sans corde a été retirée.', 'Leçon importée. {n} notes sans corde ont été retirées.') : t('Leçon importée.'));
  } catch {
    toast(t('Ces fichiers ne forment pas une leçon valide. Vérifiez lesson.json et song.mid.'));
  }
}
$('folderfiles').onchange = (e) => { importFolder([...e.target.files]); e.target.value = ''; };

/* ---------- Lessons of the path ---------- */
let pathItems = [];
async function openPathDialog() {
  setErr($('patherror'), '');
  $('pathsearch').value = '';
  $('pathlist').replaceChildren();
  $('dlg-path').showModal();
  try {
    const ids = await loadPath(BASE);
    pathItems = await Promise.all(ids.map((id) => fetch(`${BASE}/lessons/${id}/lesson.json`)
      .then((r) => r.json()).catch(() => ({ id, title: id }))));
    renderPath();
  } catch {
    setErr($('patherror'), t('Impossible de charger les leçons. Vérifiez la connexion.'), t('Impossible de charger les leçons du parcours. Vérifiez la connexion, puis réessayez.'));
  }
}
function renderPath() {
  $('pathsearchbox').hidden = pathItems.length <= 8;
  const q = norm($('pathsearch').value.trim());
  $('pathlist').replaceChildren(...pathItems.map((m, k) => ({ m, k })).filter(({ m }) => !q || norm(m.title ?? '').includes(q))
    .map(({ m, k }) => h('li', {}, h('button', { type: 'button', onclick: () => fromPath(m) },
      h('span', { textContent: String(k + 1) }), h('b', { textContent: m.title ?? m.id })))));
}
$('pathsearch').addEventListener('input', renderPath);
async function fromPath(meta) {
  try {
    const res = await fetch(`${BASE}/lessons/${meta.id}/song.mid`);
    if (!res.ok) throw new Error(res.status);
    const { draft: d } = lessonToDraft(meta, new Uint8Array(await res.arrayBuffer()), tuningOf(meta.tuning), globalThis.Midi, stamp());
    $('dlg-path').close();
    addDraft(d, t('Copie de « {title} » créée.', { title: meta.title }));
  } catch {
    setErr($('patherror'), t('Impossible de charger cette leçon. Vérifiez la connexion.'), t('Impossible de charger cette leçon. Vérifiez la connexion, puis réessayez.'));
  }
}

/* ---------- Export and learner preview ---------- */
function goTo(item) {
  $('dlg-export').close();
  toggleExplorer(false);
  if (item.ids) {
    playhead = item.beat;
    selectFound(item);
    roll.reveal(item.beat);
    $('roll').focus();
    $('hint').textContent = item.text;
    return;
  }
  const k = item.field;
  if (k === 'notes') return $('roll').focus();
  if (k.startsWith('block-')) {
    const b = blocksOf(draft()).find((x) => x.id === Number(k.slice(6)));
    if (motifEdit !== null) endMotif();
    if (b) { playhead = b.beat; roll.select([], [b.id]); roll.reveal(b.beat); }
    return $('roll').focus();
  }
  if (k.startsWith('motif-')) {
    showTab($('tab-motifs'));
    $('motifsearch').value = '';
    renderMotifs();
    const m = motifsOf(draft()).find((x) => x.id === k.slice(6)), row = $('motiflist').querySelector(`[data-motif="${CSS.escape(k.slice(6))}"]`);
    return m && askRename(m, row ?? $('motiflist'));
  }
  if (k.startsWith('comment-')) {
    selectTab('comments');
    return editComment(Number(k.slice(8)));
  }
  if (k.startsWith('lyric-')) {
    selectTab('lyrics');
    return editLyric(Number(k.slice(6)));
  }
  if (k === 'sections' || k.startsWith('section-')) {
    selectTab('sections');
    const rows = $('seclist').querySelectorAll('li.st-sec:not(.head) [name="name"]');
    return (rows[Number(k.split('-')[1]) || 0] ?? $('addsection')).focus();
  }
  selectTab(SONG.includes(k) ? 'lyrics' : 'lesson');
  touched.add(k);
  renderErrors();
  field(k).focus();
}

function openExport() {
  const d = draft();
  if (!d) return;
  checks = validate(d, tuning);
  const bad = checks.errors.length > 0, items = bad ? checks.errors : checks.warnings, canGo = wide.matches;
  $('exporttitle').textContent = bad ? t("La leçon n'est pas prête") : t('Exporter la leçon');
  $('exportnote').textContent = bad ? t('Corrigez ces points pour exporter la leçon.')
    : items.length ? tn(items.length, "Le dossier {id} contient lesson.json et song.mid. {n} point à vérifier, sans bloquer l'export :",
      "Le dossier {id} contient lesson.json et song.mid. {n} points à vérifier, sans bloquer l'export :", { id: d.id })
      : t('Le dossier {id} contient lesson.json et song.mid.', { id: d.id });
  $('exportlist').replaceChildren(...items.map((it) => {
    const body = [icon('alert'), h('span', { textContent: it.text })];
    return h('li', { className: bad ? 'bad' : '' }, canGo ? h('button', { type: 'button', onclick: () => goTo(it) }, ...body) : h('span', {}, ...body));
  }));
  $('exportbtns').hidden = bad;
  const n = full().notes.length;
  setDisabled($('x-share'), !n, t('Ajoutez au moins une note pour partager la leçon.'), t('Copier le lien de partage'));
  // Made now: navigator.share needs the click, and the link takes a moment.
  shareLink = n ? Promise.resolve().then(() => { const f = previewFiles(d); return shareUrl(f.meta, f.midi, new URL('index.html', location.href)); }) : null;
  shareLink?.catch(() => {});
  $('dlg-export').showModal();
}
let shareLink = null; // Promise of the share link of the draft (disks.js), made when the export dialog opens.
// A link to the learner app with the whole draft in it. The share sheet of the system when it exists, else the clipboard.
$('x-share').onclick = async (e) => {
  if (disabled(e.currentTarget)) return;
  let url;
  try { url = await shareLink; } catch { return toast(t("Le lien de partage n'a pas pu être créé.")); }
  if (navigator.share) {
    try { await navigator.share({ title: draft().title.trim() || t('Sans titre'), url }); return $('dlg-export').close(); } catch (err) { if (err.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    exported(t('Lien copié.'));
  } catch {
    toast(t("Le lien n'a pas pu être copié. Autorisez le presse-papiers, puis réessayez."));
  }
};
const exportFiles = (d) => ({ json: new TextEncoder().encode(lessonJson(d)), mid: draftToMidi(d, tuning) });
function exported(text) { $('dlg-export').close(); toast(text); }
$('exportbtn').onclick = (e) => { if (!disabled(e.currentTarget)) openExport(); };
$('x-zip').onclick = () => {
  const d = draft(), f = exportFiles(d);
  download(`${d.id}.zip`, zipStore([{ name: `${d.id}/lesson.json`, data: f.json }, { name: `${d.id}/song.mid`, data: f.mid }]), 'application/zip');
  exported(t('Leçon exportée : {id}', { id: d.id }));
};
$('x-json').onclick = () => { download('lesson.json', exportFiles(draft()).json, 'application/json'); exported(t('Fichier exporté : {name}', { name: 'lesson.json' })); };
$('x-mid').onclick = () => { download('song.mid', exportFiles(draft()).mid, 'audio/midi'); exported(t('Fichier exporté : {name}', { name: 'song.mid' })); };

// lesson.json object and song.mid bytes of the preview and of the share link: id "apercu" and title "Sans titre"
// when empty, sections with start before end only.
function previewFiles(d) {
  const meta = lessonMeta(d);
  meta.id ||= 'apercu';
  meta.title ||= t('Sans titre');
  meta.sections = meta.sections.filter((s) => s.startBeat < s.endBeat);
  return { meta, midi: draftToMidi(d, tuning) };
}
// The learner app reads this key with ?preview, plays the draft with scoring and saves no progress.
$('trybtn').onclick = (e) => {
  if (disabled(e.currentTarget)) return;
  const { meta, midi } = previewFiles(draft());
  try {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify({ meta, midi: toBase64(midi) }));
  } catch {
    return toast(t("L'aperçu n'a pas pu être préparé : l'espace de stockage est plein ou bloqué."));
  }
  if (!window.open('index.html?preview', '_blank')) toast(t("Autorisez l'ouverture d'un nouvel onglet pour essayer la leçon."));
};

/* ---------- Drop zone ---------- */
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => {
  if (!hasFiles(e) || !wide.matches) return;
  e.preventDefault();
  dragDepth++;
  $('drop').hidden = false;
});
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('drop').hidden = true;
  const files = [...e.dataTransfer.files];
  if (!wide.matches || !tuning || !files.length) return;
  if (files.some((f) => /\.json$/i.test(f.name))) importFolder(files);
  else openMidiDialog(files[0]);
});

/* ---------- Global keys and sound ---------- */
// Keys of the page, also when the roll has the focus: E (explorer), "/" (its search), P (big preview), Escape (closes
// the explorer, then the big preview). Not in a text field, a dialog or a popover (the arpeggio panel aside).
function viewKey(e) {
  if (!wide.matches || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], :popover-open:not(#arppop)')) return false;
  const text = isTextField(e.target), k = e.key.toLowerCase();
  if (e.key === 'Escape' && xOpen) {
    if (e.target === $('xsearch') && e.target.value) return false; // The search field clears first.
    toggleExplorer(false);
  } else if (text) return false;
  else if (e.key === '/' && xOpen) { $('xsearch').focus(); $('xsearch').select(); }
  else if (k === 'e' && !e.shiftKey) toggleExplorer();
  else if (k === 'p' && !e.shiftKey && hist) setZoom(!zoomed());
  else if (e.key === 'Escape' && zoomed()) setZoom(false);
  else return false;
  return true;
}
addEventListener('keydown', (e) => {
  if (arpOpen && e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.preventDefault(); closeArp(); return; }
  if (viewKey(e)) { e.preventDefault(); return; }
  if (!hist || !wide.matches || e.target === $('roll') || isTextField(e.target) || document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && k === 'y') { e.preventDefault(); redo(); }
  else if (e.key === ' ' && !e.target.closest('button, a, [role="tab"]')) { e.preventDefault(); togglePlay(); }
});
// The first user gesture starts the sound (browsers block audio before it).
const unlock = () => { if (tuning) audio.unlock(tuning.strings.map((s) => s.midi)); };
addEventListener('pointerdown', unlock, true);
addEventListener('keydown', unlock, true);
wide.addEventListener('change', () => { stopCapture(); stop(); refresh(); });

/* ---------- Start ---------- */
async function start() {
  await applyTheme();
  try {
    for (const k of KEYS) tunings[k.tuning] = await loadTuning(BASE, k.tuning);
  } catch {
    $('doctitle').textContent = t("Impossible de charger l'accord. Vérifiez la connexion, puis rechargez la page.");
    return;
  }
  tuning = structuredClone(tunings['valiha-16']); // Its strings change in place with the key of the open draft (useTuning).
  arpRoot = tuning.strings.findIndex((st) => st.midi === 60);
  if (arpRoot < 0) arpRoot = pitchOrder(tuning).order[0];
  renderRoots();
  roll = createRoll($('roll'), {
    tuning, C,
    draft: () => cur() ?? EMPTY,
    base: () => hist?.draft ?? EMPTY,
    editing: () => motifEdit,
    editMotif,
    endMotif: () => { endMotif(); $('roll').focus(); },
    phantom,
    run,
    grid: () => view.grid,
    snap: () => view.snap,
    tool: () => view.tool,
    strumBeats: () => (view.strumMs / 1000) * ((hist?.draft.bpm ?? 72) / 60),
    setView,
    playhead: () => playhead,
    playing: () => playing || Boolean(take),
    seek: (b) => { playhead = b; },
    section: () => section,
    selectSection,
    loopRange,
    warnIds: () => warnIds,
    pluck: (i) => pluckString(i),
    hint: (x) => { rollHint = x; renderHint(); },
    menu: showRollMenu,
    undo, redo,
    play: togglePlay,
    view: renderZoom,
    preview: () => (take?.notes.length ? addNotes(take.notes.map((n) => withLayer(n, view.layer))).apply(draft()) : null),
    layer: () => view.layer,
    layerKey,
    cursor: () => (mode === 'step' && ready() ? { beat: playhead, length: entryLength() } : null),
    ghost: () => ghost?.notes ?? null,
    clean: cleanUp,
    editComment,
    commentRange: () => (editing ? { start: editing.startBeat, end: editing.endBeat } : null),
    lyrics: () => (view.lyrics && draft()?.lyrics.length ? lesson() : null),
  });
  overview = createOverview($('ovmap'), tuning, O);
  ring = createRing($('ring'), tuning, { name: [$('hudname')], hand: [$('hudhand')] });
  radial = createRadial($('radial'), $('ring'), tuning, C, reduce);
  lanes = createLanes($('lanes'), tuning, C, reduce);
  renderArrival();
  renderView();
  midi = createMidi(tuning, keyOn, onMidiState, { octave: () => settings.midiOctave ?? 0, onOff: keyOff });
  // No prompt at load: the access starts only when the browser gave it before.
  navigator.permissions?.query({ name: 'midi' }).then((p) => { if (p.state === 'granted') midi.connect(); }, () => {});
  renderCapture();
  $('metro').hidden = typeof audio.click !== 'function';
  const asked = new URLSearchParams(location.search).get('draft'); // The learner app links to a draft.
  openDraft((store.drafts.find((d) => d.uid === asked) ?? store.drafts.find((d) => d.uid === store.open) ?? latest())?.uid);
  requestAnimationFrame(frame);
}

start();
