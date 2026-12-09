// Teacher studio page: drafts, overview, editor, playback, learner preview, import, export, autosave.
import { loadTuning, loadPath, COMMENT_MAX } from './lesson.js';
import { stringForMidi } from './tuning.js';
import { createAudio } from './audio.js';
import { createOverview, createLanes } from './lanes.js';
import { createRing } from './ring.js';
import { createRadial } from './radial.js';
import { firstGroup, CHORD } from './score.js';
import { isTextField } from './input.js';
import { createRoll } from './studio-roll.js';
import {
  STORE_KEY, PREVIEW_KEY, BPM_MIN, BPM_MAX, INSTRUCTION_MAX, newDraft, slugify, createHistory, setMeta, setSections,
  sectionsOverlap, songEnd, notesRange, validate, draftToLesson, loadStore, saveStore, STRUM_MS,
  addNotes, removeNotes, cleanNotes, nextId, snap, setComments, fmtRange, barBeat, pitchOrder, ARRIVALS,
} from './studio-model.js';
import { openMic, micProblem, micPerf } from './mic.js';
import { createHearing } from './hear.js';
import { loadInstruments } from './instruments.js';
import {
  takeGroups, attackBeat, addSound, ignored, clickStrings, hearingPitches, EARLY,
} from './studio-capture.js';
import {
  readMidi, bestShift, mapNotes, pitchLabel, draftToMidi, lessonJson, lessonMeta, lessonToDraft, zipStore, toBase64,
} from './studio-midi.js';
import { shareUrl } from './disks.js';
import { getTake, putTake, deleteTake } from './takes.js';

const BASE = '.';
const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = matchMedia('(min-width: 900px)'); // Below: read only, with export.
const big = matchMedia('(min-width: 1280px)'); // From here the right column is a column; below, it opens over the roll.
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const BPM_ERROR = `Le tempo de base est un nombre entier de ${BPM_MIN} à ${BPM_MAX} bpm.`;

/* ---------- State ---------- */
let tuning = null, roll = null, overview = null, ring = null, radial = null, lanes = null, hist = null, lessonMemo = null;
let store = loadStore();
const view = store.view; // { tool, grid, snap, strumMs, preview, panel }, kept in the store.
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

/* ---------- Theme and canvas colours ---------- */
// C: the page tokens (roll, radial notes of the preview). O: the paper tokens of the overview strip (studio.css).
const C = {}, O = {};
const NOTES = ['do', 'sol', 're', 'la', 'mi', 'si', 'fa'].map((n) => `note-${n}`);
function readTokens() {
  const cs = getComputedStyle(document.documentElement), os = getComputedStyle($('ovstrip'));
  for (const k of ['bg', 'surface', 'surface-2', 'line', 'fg', 'muted', 'bamboo', 'left', 'right', 'tube', 'on-accent', 'glow', 'blade', 'lane',
    ...NOTES]) C[k] = cs.getPropertyValue(`--${k}`).trim();
  for (const k of ['fg', 'bamboo', ...NOTES]) O[k] = os.getPropertyValue(`--${k}`).trim();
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
  readTokens();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTokens);
addEventListener('storage', (e) => { if (e.key === 'valiha.settings.v1') applyTheme(); });

/* ---------- Small view helpers ---------- */
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}
function icon(id) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i"><use href="#i-${id}"/></svg>`;
  return t.content.firstChild;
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
    $('savestate').textContent = `Enregistré sur cet appareil à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    return;
  }
  $('savestate').textContent = 'Non enregistré';
  if (!saveFailed) toast("Le brouillon n'a pas pu être enregistré : l'espace de stockage est plein ou bloqué. Exportez la leçon.");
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
  if (editing) $('notepop').hidePopover();
  lastTake = [];
  ghost = null;
  hist = d ? createHistory(d) : null;
  store.open = d?.uid ?? null;
  playhead = 0;
  section = -1;
  touched.clear();
  $('savestate').textContent = '';
  roll?.reset();
  loadTakeSound(store.open);
  refresh();
  if (store.open !== prev) scheduleSave();
}

function addDraft(d, message) {
  store.drafts.push(d);
  openDraft(d.uid);
  saveNow();
  if (message) toast(message);
}

function newLesson() {
  addDraft({ ...newDraft(stamp()), author: latest()?.author ?? '' });
  selectTab('lesson');
  $('f-title').focus();
}

function duplicateDraft(uid) {
  const d = store.drafts.find((x) => x.uid === uid);
  addDraft({
    ...structuredClone(d), uid: `d-${stamp()}`,
    title: d.title ? `${d.title} (copie)` : '', id: d.id ? `${d.id}-copie`.slice(0, 40) : '',
  }, 'Brouillon dupliqué');
}

function askDelete(uid) {
  const d = store.drafts.find((x) => x.uid === uid), dlg = $('dlg-delete');
  $('deltext').textContent = `« ${d.title.trim() || 'Sans titre'} » sera retiré de cet appareil.`;
  dlg.returnValue = '';
  dlg.onclose = () => { if (dlg.returnValue === 'delete') removeDraft(uid); };
  dlg.showModal();
}

// The take of the draft goes too; "Annuler" puts it back.
function removeDraft(uid) {
  const i = store.drafts.findIndex((x) => x.uid === uid);
  const [d] = store.drafts.splice(i, 1);
  const sound = getTake(uid).then(async (t) => { if (t) await deleteTake(uid); return t; }).catch(() => null);
  if (draft()?.uid === uid) openDraft(latest()?.uid);
  else refresh();
  saveNow();
  toast('Brouillon supprimé', async () => {
    store.drafts.splice(Math.min(i, store.drafts.length), 0, d);
    saveNow();
    const t = await sound;
    if (t) await putTake(uid, t).catch(() => {});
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
function changed() {
  ghost = null;
  if (editing) $('notepop').hidePopover(); // Its comment index may change.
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
  checks = d ? validate(d, tuning) : { errors: [], warnings: [] };
  warnIds = new Set(checks.warnings.flatMap((w) => w.ids));
  if (d && section >= d.sections.length) section = -1;
  renderList();
  renderHeader();
  renderNarrow();
  if (!d) return;
  renderForm();
  renderSections();
  renderComments();
  renderOverview();
  renderToolbar();
  roll.invalidate();
}

function renderHeader() {
  const d = draft(), n = checks.warnings.length;
  const title = d ? d.title.trim() || 'Sans titre' : '';
  $('doctitle').textContent = title;
  $('doctitle').title = title;
  document.title = d ? `${title}, studio Valiha` : 'Studio Valiha';
  $('checks').hidden = !n;
  $('checksn').textContent = n;
  $('checkstxt').textContent = n === 1 ? '1 point à vérifier' : `${n} points à vérifier`;
  $('checks').title = 'Aller au point suivant';
  setDisabled($('exportbtn'), !d, "Ouvrez ou créez une leçon pour l'exporter.", 'Exporter la leçon');
  setDisabled($('previewbtn'), !d, "Ouvrez ou créez une leçon pour voir l'aperçu élève.", 'Aperçu élève');
  setDisabled($('panelbtn'), !d, 'Ouvrez ou créez une leçon pour la régler.', 'Réglages de la leçon');
  setDisabled($('trybtn'), !d?.notes.length, d ? 'Ajoutez au moins une note pour essayer la leçon.' : "Ouvrez ou créez une leçon pour l'essayer.", "Essayer dans l'appli élève");
}

function renderList() {
  const all = [...store.drafts].sort((a, b) => b.updated.localeCompare(a.updated));
  const search = all.length > 8, q = norm($('draftsearch').value.trim());
  $('draftsearchbox').hidden = !search;
  const list = search && q ? all.filter((d) => norm(d.title || 'Sans titre').includes(q)) : all;
  $('nodrafts').hidden = list.length > 0;
  $('nodrafts').textContent = all.length ? 'Aucun brouillon ne correspond.' : 'Aucun brouillon sur cet appareil.';
  const open = draft()?.uid;
  $('draftlist').replaceChildren(...list.map((d) => {
    const date = new Date(d.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const title = d.title.trim() || 'Sans titre', meta = `${plural(d.notes.length, 'note')}, ${date}`;
    const btn = h('button', { type: 'button', className: 'st-open', title: `${title}\n${meta}`, onclick: () => { if (d.uid !== open) openDraft(d.uid); } },
      thumb(d), h('b', { textContent: title }), h('small', { textContent: meta }));
    if (d.uid === open) btn.setAttribute('aria-current', 'true');
    return h('li', { className: `st-item${d.uid === open ? ' now' : ''}` }, btn, h('span', { className: 'st-itembtns' },
      ibtn('copy', 'Dupliquer le brouillon', () => duplicateDraft(d.uid)),
      ibtn('trash', 'Supprimer le brouillon', () => askDelete(d.uid))));
  }));
}
// A small picture of the notes of a draft: one line per note, high strings at the top, in the colour of its hand.
// Kept per draft object: a saved change gives a new object.
const thumbs = new WeakMap();
function thumb(d) {
  if (!thumbs.has(d)) {
    const end = Math.max(4, ...d.notes.map((n) => n.beat + n.length)), S = tuning?.strings ?? [], { rank } = pitchOrder({ strings: S });
    const x = (b) => (2 + (b / end) * 36).toFixed(1), top = Math.max(1, S.length - 1);
    const t = document.createElement('template');
    t.innerHTML = `<svg class="st-thumb" viewBox="0 0 40 28" aria-hidden="true">${d.notes.filter((n) => S[n.string]).map((n) =>
      `<rect class="${S[n.string].hand}" x="${x(n.beat)}" y="${(2.5 + ((top - rank[n.string]) / top) * 22).toFixed(1)}" width="${Math.max(1, (n.length / end) * 36).toFixed(1)}" height="1.6" rx=".8"/>`).join('')}</svg>`;
    if (!tuning) return t.content.firstChild; // The strings are not loaded yet: an empty picture, not kept.
    thumbs.set(d, t.content.firstChild);
  }
  return thumbs.get(d).cloneNode(true);
}
$('draftsearch').addEventListener('input', renderList);

function renderNarrow() {
  const d = draft();
  $('narrowdraft').hidden = !d;
  if (!d) return;
  $('nd-title').textContent = d.title.trim() || 'Sans titre';
  $('nd-meta').textContent = `${plural(d.notes.length, 'note')}, ${plural(d.sections.length, 'passage')}, ${d.bpm} bpm`;
  $('nd-instruction').textContent = d.instruction;
}

function renderToolbar() {
  setDisabled($('undo'), !hist.canUndo, 'Rien à annuler', `Annuler : ${hist.undoLabel}`);
  setDisabled($('redo'), !hist.canRedo, 'Rien à rétablir', `Rétablir : ${hist.redoLabel}`);
  renderPlay();
  renderZoom();
}
function renderPlay() {
  if (!hist) return;
  setIcon($('play'), playing ? 'pause' : 'play');
  setDisabled($('play'), !draft().notes.length || mode !== 'off',
    mode !== 'off' ? 'Arrêtez la saisie au valiha pour écouter.' : 'Ajoutez des notes pour écouter la leçon.', playing ? 'Pause' : 'Écouter');
}
function renderZoom() {
  setDisabled($('zoomin'), !roll.canZoom(2), 'Zoom maximum atteint', 'Zoom avant');
  setDisabled($('zoomout'), !roll.canZoom(0.5), 'Zoom minimum atteint', 'Zoom arrière');
}

/* ---------- Lesson form ---------- */
const FORM = ['title', 'id', 'instruction', 'bpm', 'beatsPerBar', 'author', 'source'];
const field = (k) => $(k === 'beatsPerBar' ? 'f-bar' : `f-${k}`);
const bpmText = () => {
  const v = Number(field('bpm').value);
  return Number.isInteger(v) && v >= BPM_MIN && v <= BPM_MAX ? '' : BPM_ERROR;
};

function renderForm() {
  const d = draft();
  for (const k of FORM) if (field(k) !== document.activeElement) field(k).value = d[k];
  renderCount();
  renderErrors();
}
function renderCount() {
  const n = field('instruction').value.length;
  $('instrcount').textContent = `${n} / ${INSTRUCTION_MAX}`;
  $('instrcount').classList.toggle('over', n > INSTRUCTION_MAX);
}
function renderErrors() {
  for (const k of ['title', 'id', 'bpm', 'instruction', 'author', 'source']) {
    const text = !touched.has(k) ? '' : k === 'bpm' ? bpmText() : checks.errors.find((e) => e.field === k)?.text ?? '';
    $(`e-${k}`).textContent = text;
    field(k).setAttribute('aria-invalid', String(Boolean(text)));
  }
}
$('panel-lesson').addEventListener('submit', (e) => e.preventDefault());
$('panel-lesson').addEventListener('change', (e) => {
  const k = e.target.name;
  if (!FORM.includes(k) || !hist) return;
  touched.add(k);
  let v = e.target.value;
  if (k === 'bpm') {
    if (bpmText()) return renderErrors();
    v = Number(v);
  }
  if (k === 'beatsPerBar') v = Number(v);
  if (k === 'id') v = v.trim();
  if (!commit(setMeta(k, v))) renderErrors();
});
$('panel-lesson').addEventListener('focusout', (e) => {
  if (!FORM.includes(e.target.name) || !hist) return;
  touched.add(e.target.name);
  renderErrors();
});
field('instruction').addEventListener('input', renderCount);

/* ---------- Tabs ---------- */
const TABS = ['lesson', 'sections', 'comments'];
function selectTab(name) {
  if (!sideOn('panel')) toggleSide('panel', true); // The tabs are in the lesson panel.
  for (const t of TABS) {
    const on = t === name, tab = $(`tab-${t}`);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
}
for (const t of TABS) $(`tab-${t}`).onclick = () => selectTab(t);
document.querySelector('.st-tabs').addEventListener('keydown', (e) => {
  const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const i = TABS.findIndex((t) => $(`tab-${t}`).getAttribute('aria-selected') === 'true');
  const next = TABS[(i + d + TABS.length) % TABS.length];
  selectTab(next);
  $(`tab-${next}`).focus();
});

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
  const head = h('li', { className: 'st-sec head' }, h('span', { textContent: 'Nom' }), h('span', { textContent: 'Début' }), h('span', { textContent: 'Fin' }));
  head.setAttribute('aria-hidden', 'true');
  list.replaceChildren(...(d.sections.length ? [head] : []),
  ...d.sections.map((s, k) => {
    const name = h('input', { name: 'name', value: s.name, autocomplete: 'off' });
    name.setAttribute('aria-label', `Nom du passage ${k + 1}`);
    const on = section === k;
    const loopBtn = ibtn('loop', on ? 'Arrêter la boucle sur ce passage' : 'Lire ce passage en boucle', () => selectSection(on ? -1 : k));
    loopBtn.setAttribute('aria-pressed', String(on));
    const li = h('li', { className: `st-sec${on ? ' now' : ''}` }, name,
      num('startBeat', s.startBeat, `Début du passage ${k + 1}, en temps`), num('endBeat', s.endBeat, `Fin du passage ${k + 1}, en temps`),
      loopBtn, ibtn('trash', 'Supprimer le passage', () => {
        section = section === k ? -1 : section > k ? section - 1 : section;
        commit(setSections(d.sections.filter((_, j) => j !== k)));
      }));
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
  const bad = next.some((s) => !Number.isFinite(s.startBeat) || !Number.isFinite(s.endBeat) || s.startBeat < 0)
    ? 'Les débuts et fins sont des nombres de temps, à partir de 0.'
    : next.some((s) => s.startBeat >= s.endBeat) ? 'La fin d\'un passage doit venir après son début.'
      : sectionsOverlap(next) ? 'Les passages ne doivent pas se chevaucher.' : '';
  $('e-sections').textContent = bad;
  if (bad) {
    e.target.setAttribute('aria-invalid', 'true');
    return;
  }
  commit(setSections(next));
});

$('addsection').onclick = () => {
  const d = draft(), start = Math.max(0, ...d.sections.map((s) => s.endBeat));
  if (commit(setSections([...d.sections, { name: `Passage ${d.sections.length + 1}`, startBeat: start, endBeat: start + 2 * d.beatsPerBar }]))) {
    $('e-sections').textContent = '';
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
  setDisabled($('notesave'), !$('notetext').value.trim(), 'Écrivez un commentaire.', 'Enregistrer');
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
  if (k >= 0 && commit(setComments(old.filter((_, j) => j !== k)))) toast('Commentaire supprimé', () => commit(setComments(old)));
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

/* ---------- Playback ---------- */
// The range that plays: the chosen section, else the chosen notes when the loop is on, else the whole lesson.
function playRange() {
  const d = draft(), s = d.sections[section];
  if (s) return { start: s.startBeat, end: s.endBeat };
  const r = loop && roll.selection.length ? notesRange(d, roll.selection) : null;
  return r ?? { start: 0, end: songEnd(d) + d.bpm / 60 };
}
const loopRange = () => (section >= 0 || (loop && roll.selection.length) ? playRange() : null);

function togglePlay() {
  const d = draft();
  if (!d?.notes.length || mode !== 'off') return;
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
  for (const n of d.notes) {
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
    roll.draw(ts);
    const l = lesson(), t = (playhead * 60) / draft().bpm;
    overview.draw(t, l, l.sections[section] ?? null, () => null);
    renderFrame(l);
    if (sideOn('preview')) drawPreview(l, t, ts / 1000);
    const clock = `${mmss(t)} / ${mmss(l.notes.length ? l.duration : 0)}`;
    if (clock !== shownClock) $('clock').textContent = shownClock = clock;
    renderPos();
  }
  requestAnimationFrame(frame);
}

/* ---------- Learner preview ---------- */
// The notes as the learner sees them, at the playhead, in the arrival of the switch over the preview (view.arrival;
// null: the arrival of the learner settings). "fall": the lanes of the learner sheet. "out", "in": the ring of the
// learner app with its radial notes; the centre names the next string and its hand. While the studio plays, the
// notes that the playhead passes are shown as hits (as the listen mode of the app).
const arrival = () => view.arrival ?? (ARRIVALS.includes(settings.arrival) ? settings.arrival : 'out');
function renderArrival() {
  const a = arrival();
  $('preview').dataset.arrival = a;
  for (const b of $('pvarrival').children) {
    b.setAttribute('aria-checked', String(b.dataset.arrival === a));
    b.tabIndex = b.dataset.arrival === a ? 0 : -1;
  }
}
for (const b of $('pvarrival').children) b.onclick = () => { setView({ arrival: b.dataset.arrival }); renderArrival(); };
$('pvarrival').onkeydown = (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const next = ARRIVALS[(ARRIVALS.indexOf(arrival()) + d + ARRIVALS.length) % ARRIVALS.length];
  setView({ arrival: next });
  renderArrival();
  $('pvarrival').querySelector(`[data-arrival="${next}"]`).focus();
};
function drawPreview(l, t, now) {
  const pending = l.notes.filter((n) => n.time >= t - 1e-6), group = firstGroup(pending), targets = {};
  for (const hand of ['left', 'right']) {
    const own = group.filter((n) => n.hand === hand), mine = pending.filter((n) => n.hand === hand);
    targets[hand] = (own.length ? own : mine.slice(0, 3).filter((n) => n.time - mine[0].time <= CHORD)).map((n) => n.string);
  }
  ring.guide(group.map((n) => n.string), targets, group.length > 1 && group.at(-1).time - group[0].time > CHORD, settings.fingering);
  const heard = (id) => (playing && l.notes[id].beat >= playFrom - 1e-6 && l.notes[id].time <= t ? 'perfect' : null);
  const a = arrival();
  if (a === 'fall') lanes.draw(t, l.notes, heard, now, { grid: { beat: l.beat, perBar: l.beatsPerBar }, labels: settings.labels, effects: settings.effects });
  else radial.draw(t, l.notes, heard, now, { mode: a, beat: l.beat, effects: settings.effects });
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
function toggleSide(k, on = !sideOn(k)) {
  if (big.matches) setView({ [k]: on });
  else { over[k] = on; renderSide(); }
}
function renderSide() {
  for (const [k, cls, btn] of [['preview', 'pv-on', 'previewbtn'], ['panel', 'ls-on', 'panelbtn']]) {
    $('app').classList.toggle(cls, sideOn(k));
    $(btn).setAttribute('aria-pressed', String(sideOn(k)));
  }
}
big.addEventListener('change', () => { over.preview = over.panel = false; renderSide(); });
$('previewbtn').onclick = (e) => { if (!disabled(e.currentTarget)) toggleSide('preview'); };
$('panelbtn').onclick = (e) => { if (!disabled(e.currentTarget)) toggleSide('panel'); };
$('previewclose').onclick = () => { toggleSide('preview', false); $('previewbtn').focus(); };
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
    const on = section === k, b = h('button', { type: 'button', textContent: s.name, onclick: () => selectSection(on ? -1 : k) });
    b.title = on ? `Arrêter la boucle sur ce passage : ${s.name}` : `Lire ce passage en boucle : ${s.name}`;
    b.setAttribute('aria-pressed', String(on));
    Object.assign(b.style, place(at(s.startBeat), at(s.endBeat)));
    return b;
  }));
  $('ovmarks').replaceChildren($('ovview'), ...d.comments.map((c) => {
    const i = h('i', { className: 'st-ovc' });
    Object.assign(i.style, place(at(c.startBeat), at(c.endBeat)));
    return i;
  }));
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
  const d = draft(), at = pointer && roll.at?.(pointer.x, pointer.y), n = roll.selection.length;
  let text = n === 1 ? '1 note sélectionnée' : n ? `${n} notes sélectionnées` : '';
  if (at) {
    const s = tuning.strings[at.string], g = view.snap ? view.grid : 1 / 16, b = barBeat(Math.floor(at.beat / g + 1e-9) * g, d.beatsPerBar);
    text = `Corde ${at.string + 1} (${s.name} ${s.octave}), ${b}`;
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
  getTake(uid).then((t) => {
    if (run !== takeRun || !t?.wav) return;
    const audio = new Audio(URL.createObjectURL(t.wav));
    audio.preservesPitch = true;
    takeSound = { audio, startBeat: t.startBeat, bpm: t.bpm };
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
  $('grid').value = String(view.grid);
  $('snap').setAttribute('aria-pressed', String(view.snap));
  for (const el of $('seclist').querySelectorAll('input[type="number"]')) el.step = view.grid;
  renderSide();
  roll.refreshHint();
  roll.invalidate();
}
$('undo').onclick = (e) => { if (!disabled(e.currentTarget)) undo(); };
$('redo').onclick = (e) => { if (!disabled(e.currentTarget)) redo(); };
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setView({ tool: b.dataset.tool });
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
  playhead = w.beat;
  roll.select(w.ids);
  roll.reveal(w.beat);
  $('roll').focus();
  $('hint').textContent = w.text;
};

/* ---------- Entry by the valiha (microphone) ---------- */
// The teacher plays the real valiha and hear.js finds the strings. "Pas à pas": each onset group becomes notes at
// the playhead, then the playhead moves on by one entry length. "En temps réel": a take at the bpm of the draft,
// after one bar of count-in; the take goes in as one command when it stops. The studio never takes its own sounds
// for the valiha: see the wraps of audio.pluck and audio.click below.
const MIC_OFF = micProblem(true); // Why this browser cannot hear the valiha, or ''.
const CLEAN_WHY = 'Sélectionnez des notes ou enregistrez une prise en temps réel.';
const CAPTURE_HINTS = {
  wait: 'Le micro démarre. Autorisez-le si le navigateur le demande.',
  step: 'Pas à pas : jouez une corde ou un accord. Espace ajoute un silence, Retour arrière reprend la dernière saisie, Échap arrête.',
  count: "Décompte d'une mesure, puis jouez au tempo. Espace ou Échap arrête la prise.",
  take: 'Prise en cours : jouez au tempo. Espace ou Échap arrête la prise.',
};
let mode = 'off'; // 'off', 'step' or 'take'. The microphone is open (mic), or opening, while mode is not 'off'.
let mic = null, micRun = 0, hearing = null, hearBase = 0, clock = null, micLevel = 0, pitches = [], clickSet = new Set();
let sounds = []; // Studio sounds: { at: performance.now() of the start, strings: Set, or null for all } (studio-capture.js).
let pending = [], steps = []; // Step entry: strings heard and not yet grouped, entered groups { beat, ids } for Backspace.
let take = null, lastTake = [], ghost = null, rollHint = '';
const entryLength = () => (view.snap ? view.grid : 0.5);

function renderCapture() {
  const b = $('capturebtn'), on = mode !== 'off', dot = b.querySelector('.dot');
  const state = !mic ? 'démarrage du micro' : mode === 'step' ? 'pas à pas, micro actif' : 'en temps réel, micro actif';
  const label = MIC_OFF || (on ? `Saisie au valiha : ${state}` : 'Saisie au valiha');
  if (MIC_OFF) b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-pressed', String(on));
  b.title = label;
  b.setAttribute('aria-label', label);
  dot.hidden = !mic;
  if (!mic) { micLevel = 0; dot.style.opacity = ''; }
  $('hint').textContent = !on ? rollHint : CAPTURE_HINTS[!mic ? 'wait' : mode === 'step' ? 'step' : take?.counting ? 'count' : 'take'];
  if (hist) { renderPlay(); roll.invalidate(); }
}

function showCaptureMenu(btn) {
  if (disabled(btn)) return;
  if (take) return stopCapture(); // The button stops a take.
  const m = $('capturemenu');
  const item = (label, value) => {
    const b = menuItem(m, label, '', false, '', () => startCapture(value));
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(mode === value));
    b.lastChild.replaceWith(mode === value ? icon('check') : '');
    return b;
  };
  m.replaceChildren(item('Pas à pas', 'step'), item('En temps réel', 'take'), h('hr'),
    menuItem(m, 'Arrêter le micro', 'Échap', mode === 'off', 'Le micro est arrêté.', stopCapture));
  openMenuAt(m, btn);
}

// Call in a user gesture: the microphone starts in it.
function startCapture(next) {
  if (!hist || !wide.matches) return;
  if (MIC_OFF) return toast(MIC_OFF);
  stop();
  if (take) finishTake();
  mode = next;
  pending = [];
  steps = [];
  if (mic) return begin();
  const { current, list } = loadInstruments();
  pitches = hearingPitches(list.find((x) => x.id === current), tuning);
  clickSet = clickStrings(pitches);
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

// Stops the entry and the microphone. A take in progress goes in first.
function stopCapture() {
  if (mode === 'off') return;
  if (take) finishTake();
  micRun++;
  mic?.close();
  mic = hearing = clock = null;
  mode = 'off';
  pending = [];
  steps = [];
  sounds = [];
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
  if (commit(addNotes(strings.map((string) => ({ string, beat, length: entryLength() }))))) steps.push({ beat, ids: strings.map((_, k) => id + k) });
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
  const t = take, timeOf = (b) => t.audio + (b - t.beat) * t.spb;
  // One bar of count-in before the start beat (accent on its first click), then each beat (accent on the bar).
  for (let b = t.next; timeOf(b) <= audio.now + 0.15; b = t.next) {
    const count = b < t.beat - 1e-9;
    const osc = audio.click(count ? b === t.beat - t.bar : ((b % t.bar) + t.bar) % t.bar === 0, timeOf(b));
    if (osc) t.clicks.push(osc);
    t.next = count && b + 1 >= t.beat - 1e-9 ? Math.ceil(t.beat - 1e-9) : b + 1;
  }
  playhead = t.beat + Math.max(0, ts - t.perf) / 1000 / t.spb;
  if (t.counting && ts >= t.perf) { t.counting = false; renderCapture(); }
}
function finishTake() {
  const t = take, n = t.notes.length;
  take = null;
  for (const osc of t.clicks) osc.disconnect(); // Cancels the clicks planned ahead.
  if (!n) return toast('Aucune corde entendue pendant la prise.');
  const id = nextId(draft());
  if (!commit(addNotes(t.notes, `enregistrer ${n === 1 ? 'une note' : `${n} notes`}`))) return;
  lastTake = t.notes.map((_, k) => id + k);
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

// Keys of the entry, before the roll and the page keys: Space, Backspace, Escape.
addEventListener('keydown', (e) => {
  if (mode === 'off' || e.ctrlKey || e.metaKey || e.altKey || isTextField(e.target) || document.querySelector('dialog[open], :popover-open')) return;
  if (e.key === 'Escape' || (e.key === ' ' && mode === 'take')) stopCapture();
  else if (e.key === ' ' && mic) stepTo(playhead + entryLength());
  else if (e.key === 'Backspace' && mode === 'step') stepBack();
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);

// "Nettoyer": the selection, else the notes of the last take that still exist.
function cleanIds() {
  if (roll.selection.length) return roll.selection;
  const ids = new Set(draft()?.notes.map((n) => n.id));
  return lastTake.filter((id) => ids.has(id));
}
function cleanUp() {
  const ids = cleanIds(), set = new Set(ids), before = draft()?.notes.filter((n) => set.has(n.id));
  if (ids.length && commit(cleanNotes(ids, view.snap ? view.grid : 0, tuning))) ghost = { notes: before, until: performance.now() + 4000 };
}
// "Commenter": the range of the selection, else the passage that loops.
const COMMENT_WHY = 'Sélectionnez des notes ou choisissez un passage.';
function commentTarget() {
  const d = draft(), s = d.sections[section];
  return notesRange(d, roll.selection) ?? (s ? { start: s.startBeat, end: s.endBeat } : null);
}
// "Nettoyer" and "Commenter" follow the selection of the roll: checked at each frame.
let shownTools = '';
function renderTools() {
  const cleanOff = !cleanIds().length, sel = roll.selection.length > 0, comOff = !commentTarget();
  const clean = cleanOff ? CLEAN_WHY : sel ? 'Nettoyer la sélection' : 'Nettoyer la dernière prise';
  const com = comOff ? COMMENT_WHY : sel ? 'Commenter la sélection' : 'Commenter le passage';
  if (`${clean}|${com}` === shownTools) return;
  shownTools = `${clean}|${com}`;
  setDisabled($('cleanbtn'), cleanOff, CLEAN_WHY, clean);
  setDisabled($('commentbtn'), comOff, COMMENT_WHY, com);
}
$('capturebtn').onclick = (e) => showCaptureMenu(e.currentTarget);
$('cleanbtn').onclick = (e) => { if (!disabled(e.currentTarget)) cleanUp(); };
$('commentbtn').onclick = (e) => {
  if (disabled(e.currentTarget)) return;
  const r = commentTarget();
  commentRange(r.start, r.end);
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
  const off = roll.selection.length < 2, why = 'Sélectionnez au moins deux notes.';
  return [
    menuItem(m, "Gratter vers l'aigu", 'S', off, why, () => roll.actions.strum('up')),
    menuItem(m, 'Gratter vers le grave', 'Maj+S', off, why, () => roll.actions.strum('down')),
  ];
};
// at.section: the section under a right click in the section band, else -1 (then the section that loops, if any).
function showRollMenu(x, y, at = { section: -1 }) {
  const m = $('ctxmenu'), none = !roll.selection.length, A = roll.actions, pick = 'Sélectionnez des notes.';
  const d = draft(), s = d.sections[at.section >= 0 ? at.section : section], r = notesRange(d, roll.selection);
  m.replaceChildren(
    menuItem(m, 'Couper', 'Ctrl+X', none, pick, A.cut),
    menuItem(m, 'Copier', 'Ctrl+C', none, pick, A.copy),
    menuItem(m, 'Coller', 'Ctrl+V', !roll.hasClip, 'Copiez des notes avant de coller.', A.paste),
    menuItem(m, 'Dupliquer', 'Ctrl+D', none, pick, A.duplicate),
    menuItem(m, 'Supprimer', 'Suppr', none, pick, A.remove),
    h('hr'),
    menuItem(m, 'Aligner sur la grille', 'Q', none, pick, A.quantize),
    menuItem(m, 'Nettoyer', 'N', !cleanIds().length, CLEAN_WHY, cleanUp),
    ...strumItems(m),
    h('hr'),
    menuItem(m, 'Commenter le passage', '', !s, 'Faites un clic droit sur un passage de la bande pour le commenter.', () => commentRange(s.startBeat, s.endBeat)),
    menuItem(m, 'Commenter la sélection', '', none, pick, () => commentRange(r.start, r.end)),
    h('hr'),
    menuItem(m, 'Annuler', 'Ctrl+Z', !hist.canUndo, 'Rien à annuler', undo),
    menuItem(m, 'Rétablir', 'Ctrl+Y', !hist.canRedo, 'Rien à rétablir', redo),
  );
  openMenu(m, x, y);
}
// Strum commands and the spread between two strings (also used by the strum tool).
function showStrumMenu(btn) {
  const m = $('strummenu');
  const group = h('div', { role: 'group' }, h('p', { className: 'st-menu-label', textContent: 'Écart entre deux cordes' }), ...STRUM_MS.map((ms) => {
    const on = view.strumMs === ms, b = menuItem(m, `${ms} ms`, '', false, '', () => setView({ strumMs: ms }));
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(on));
    b.lastChild.replaceWith(on ? icon('check') : '');
    return b;
  }));
  group.setAttribute('aria-label', 'Écart entre deux cordes');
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
let imp = null; // { title, data, tracks: Set, shift, shiftSet, grid, fixes, result }

function openMidiDialog(file) {
  $('midierror').textContent = '';
  if (!$('dlg-midi').open) $('dlg-midi').showModal();
  if (file) loadMidiFile(file);
}

// A bad file shows an error and keeps the file read before.
async function loadMidiFile(file) {
  let data = null;
  try { data = readMidi(new Uint8Array(await file.arrayBuffer())); } catch { /* not a MIDI file */ }
  if (!data || !data.notes.length) {
    $('midierror').textContent = data ? 'Ce fichier ne contient aucune note.' : "Ce fichier n'est pas un fichier MIDI valide.";
    return;
  }
  $('midierror').textContent = '';
  imp = { title: file.name.replace(/\.[^.]+$/, ''), data, tracks: new Set(data.tracks.filter((t) => !t.drum).map((t) => t.index)), shift: 0, shiftSet: false, grid: Number($('midigrid').value), fixes: {} };
  $('miditracks').replaceChildren(...data.tracks.map((t) => {
    const box = h('input', { type: 'checkbox', checked: imp.tracks.has(t.index), onchange: (e) => {
      if (e.target.checked) imp.tracks.add(t.index); else imp.tracks.delete(t.index);
      renderImport();
    } });
    return h('label', {}, box, `${t.name} (${plural(t.count, 'note')})`);
  }));
  $('midiopts').hidden = false;
  renderImport();
}

function renderImport() {
  const notes = imp.data.notes.filter((n) => imp.tracks.has(n.track));
  if (!imp.shiftSet) imp.shift = bestShift(notes.map((n) => n.midi), tuning);
  $('midishift').value = imp.shift;
  const fit = notes.filter((n) => stringForMidi(tuning, n.midi + imp.shift) >= 0).length;
  $('midifit').textContent = `${fit} ${fit > 1 ? 'notes' : 'note'} sur ${notes.length} ${fit > 1 ? 'trouvent' : 'trouve'} une corde.`;
  imp.notes = notes;
  imp.result = mapNotes(notes, tuning, imp.shift, imp.grid, imp.fixes);
  const missing = imp.result.unplayable;
  $('midimissing').replaceChildren(missing.length ? h('div', { className: 'st-missing' }, ...missing.flatMap((u) => {
    const near = tuning.strings[u.nearest];
    const select = h('select', { onchange: (e) => {
      imp.fixes[u.midi] = e.target.value === 'drop' ? 'drop' : Number(e.target.value);
      renderImportResult();
    } }, h('option', { value: 'drop', textContent: 'Supprimer' }), h('option', { value: u.nearest, textContent: `Remplacer par ${near.name} ${near.octave}` }));
    select.value = String(imp.fixes[u.midi] ?? 'drop');
    select.setAttribute('aria-label', `Notes ${u.name}`);
    return [h('span', { textContent: `${u.name} : ${plural(u.count, 'note')}` }), select];
  })) : h('p', { className: 'st-note', textContent: 'Toutes les notes trouvent une corde.' }));
  renderImportResult();
}

function renderImportResult() {
  imp.result = mapNotes(imp.notes, tuning, imp.shift, imp.grid, imp.fixes);
  const warn = [];
  if (imp.data.tempoCount > 1) warn.push(`Le fichier change de tempo. La leçon garde un tempo fixe : ${imp.data.bpm} bpm.`);
  if (imp.result.merged) warn.push(`${plural(imp.result.merged, 'note')} en double sur la même corde ${imp.result.merged > 1 ? 'ont été fusionnées' : 'a été fusionnée'}.`);
  $('midiwarn').replaceChildren(...warn.map((t) => h('li', {}, icon('alert'), h('span', { textContent: t }))));
  setDisabled($('midigo'), !imp.result.notes.length, 'Choisissez au moins une piste avec des notes à importer.', `Importer ${plural(imp.result.notes.length, 'note')}`);
}

$('midishift').append(...Array.from({ length: 49 }, (_, k) => {
  const s = k - 24;
  return h('option', { value: s, textContent: s > 0 ? `+${s}` : String(s) });
}));
$('midishift').onchange = (e) => { if (imp) { imp.shift = Number(e.target.value); imp.shiftSet = true; renderImport(); } };
$('midigrid').onchange = (e) => { if (imp) { imp.grid = Number(e.target.value); renderImportResult(); } };
$('midifile').onchange = (e) => { if (e.target.files[0]) loadMidiFile(e.target.files[0]); };
$('midigo').onclick = (e) => { if (!imp || disabled(e.currentTarget)) e.preventDefault(); };
$('dlg-midi').addEventListener('close', () => {
  const go = $('dlg-midi').returnValue === 'import' && imp?.result.notes.length;
  if (go) {
    const notes = imp.result.notes.map((n, k) => ({ id: k + 1, ...n }));
    addDraft({ ...newDraft(stamp()), author: latest()?.author ?? '', title: imp.title, id: slugify(imp.title),
      bpm: imp.data.bpm, beatsPerBar: imp.data.beatsPerBar, notes }, `Fichier importé : ${plural(notes.length, 'note')}.`);
  }
  imp = null;
  $('midifile').value = '';
  $('midiopts').hidden = true;
  $('dlg-midi').returnValue = '';
});

/* ---------- Lesson folder import ---------- */
async function importFolder(files) {
  const json = files.find((f) => /\.json$/i.test(f.name)), mid = files.find((f) => /\.midi?$/i.test(f.name));
  if (!json || !mid) return toast('Choisissez les deux fichiers du dossier : lesson.json et song.mid.');
  try {
    const meta = JSON.parse(await json.text());
    const { draft: d, dropped } = lessonToDraft(meta, new Uint8Array(await mid.arrayBuffer()), tuning, globalThis.Midi, stamp());
    addDraft(d, dropped ? `Leçon importée. ${plural(dropped, 'note')} sans corde ${dropped > 1 ? 'ont été retirées' : 'a été retirée'}.` : 'Leçon importée.');
  } catch {
    toast('Ces fichiers ne forment pas une leçon valide. Vérifiez lesson.json et song.mid.');
  }
}
$('folderfiles').onchange = (e) => { importFolder([...e.target.files]); e.target.value = ''; };

/* ---------- Lessons of the path ---------- */
let pathItems = [];
async function openPathDialog() {
  $('patherror').textContent = '';
  $('pathsearch').value = '';
  $('pathlist').replaceChildren();
  $('dlg-path').showModal();
  try {
    const ids = await loadPath(BASE);
    pathItems = await Promise.all(ids.map((id) => fetch(`${BASE}/lessons/${id}/lesson.json`)
      .then((r) => r.json()).catch(() => ({ id, title: id }))));
    renderPath();
  } catch {
    $('patherror').textContent = 'Impossible de charger les leçons du parcours. Vérifiez la connexion, puis réessayez.';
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
    const { draft: d } = lessonToDraft(meta, new Uint8Array(await res.arrayBuffer()), tuning, globalThis.Midi, stamp());
    $('dlg-path').close();
    addDraft(d, `Copie de « ${meta.title} » créée.`);
  } catch {
    $('patherror').textContent = "Impossible de charger cette leçon. Vérifiez la connexion, puis réessayez.";
  }
}

/* ---------- Export and learner preview ---------- */
function goTo(item) {
  $('dlg-export').close();
  if (item.ids) {
    playhead = item.beat;
    roll.select(item.ids);
    roll.reveal(item.beat);
    $('roll').focus();
    $('hint').textContent = item.text;
    return;
  }
  const k = item.field;
  if (k === 'notes') return $('roll').focus();
  if (k.startsWith('comment-')) {
    selectTab('comments');
    return editComment(Number(k.slice(8)));
  }
  if (k === 'sections' || k.startsWith('section-')) {
    selectTab('sections');
    const rows = $('seclist').querySelectorAll('li.st-sec:not(.head) [name="name"]');
    return (rows[Number(k.split('-')[1]) || 0] ?? $('addsection')).focus();
  }
  selectTab('lesson');
  touched.add(k);
  renderErrors();
  field(k).focus();
}

function openExport() {
  const d = draft();
  if (!d) return;
  checks = validate(d, tuning);
  const bad = checks.errors.length > 0, items = bad ? checks.errors : checks.warnings, canGo = wide.matches;
  $('exporttitle').textContent = bad ? "La leçon n'est pas prête" : 'Exporter la leçon';
  $('exportnote').textContent = bad
    ? 'Corrigez ces points pour exporter la leçon.'
    : `Le dossier ${d.id} contient lesson.json et song.mid.${items.length ? ` ${plural(items.length, 'point')} à vérifier, sans bloquer l'export :` : ''}`;
  $('exportlist').replaceChildren(...items.map((it) => {
    const body = [icon('alert'), h('span', { textContent: it.text })];
    return h('li', { className: bad ? 'bad' : '' }, canGo ? h('button', { type: 'button', onclick: () => goTo(it) }, ...body) : h('span', {}, ...body));
  }));
  $('exportbtns').hidden = bad;
  const n = d.notes.length;
  setDisabled($('x-share'), !n, 'Ajoutez au moins une note pour partager la leçon.', 'Copier le lien de partage');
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
  try { url = await shareLink; } catch { return toast("Le lien de partage n'a pas pu être créé."); }
  if (navigator.share) {
    try { await navigator.share({ title: draft().title.trim() || 'Sans titre', url }); return $('dlg-export').close(); } catch (err) { if (err.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    exported('Lien copié.');
  } catch {
    toast("Le lien n'a pas pu être copié. Autorisez le presse-papiers, puis réessayez.");
  }
};
const exportFiles = (d) => ({ json: new TextEncoder().encode(lessonJson(d)), mid: draftToMidi(d, tuning) });
function exported(text) { $('dlg-export').close(); toast(text); }
$('exportbtn').onclick = (e) => { if (!disabled(e.currentTarget)) openExport(); };
$('x-zip').onclick = () => {
  const d = draft(), f = exportFiles(d);
  download(`${d.id}.zip`, zipStore([{ name: `${d.id}/lesson.json`, data: f.json }, { name: `${d.id}/song.mid`, data: f.mid }]), 'application/zip');
  exported(`Leçon exportée : ${d.id}`);
};
$('x-json').onclick = () => { download('lesson.json', exportFiles(draft()).json, 'application/json'); exported('Fichier exporté : lesson.json'); };
$('x-mid').onclick = () => { download('song.mid', exportFiles(draft()).mid, 'audio/midi'); exported('Fichier exporté : song.mid'); };

// lesson.json object and song.mid bytes of the preview and of the share link: id "apercu" and title "Sans titre"
// when empty, sections with start before end only.
function previewFiles(d) {
  const meta = lessonMeta(d);
  meta.id ||= 'apercu';
  meta.title ||= 'Sans titre';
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
    return toast("L'aperçu n'a pas pu être préparé : l'espace de stockage est plein ou bloqué.");
  }
  if (!window.open('index.html?preview', '_blank')) toast("Autorisez l'ouverture d'un nouvel onglet pour essayer la leçon.");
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
addEventListener('keydown', (e) => {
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
    tuning = await loadTuning(BASE, 'valiha-16');
  } catch {
    $('doctitle').textContent = "Impossible de charger l'accord. Vérifiez la connexion, puis rechargez la page.";
    return;
  }
  $('f-tuning').textContent = tuning.name;
  roll = createRoll($('roll'), {
    tuning, C,
    draft: () => hist?.draft ?? EMPTY,
    run: commit,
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
    pluck: (i) => { audio.pluck(tuning.strings[i].midi); lightRing(i); roll.light(i); },
    hint: (t) => { rollHint = t; if (mode === 'off') $('hint').textContent = t; },
    menu: showRollMenu,
    undo, redo,
    play: togglePlay,
    view: renderZoom,
    preview: () => (take?.notes.length ? addNotes(take.notes).apply(draft()) : null),
    cursor: () => (mode === 'step' && mic ? { beat: playhead, length: entryLength() } : null),
    ghost: () => ghost?.notes ?? null,
    clean: cleanUp,
    editComment,
    commentRange: () => (editing ? { start: editing.startBeat, end: editing.endBeat } : null),
  });
  overview = createOverview($('ovmap'), tuning, O);
  ring = createRing($('ring'), tuning, { name: [$('hudname')], hand: [$('hudhand')] });
  radial = createRadial($('radial'), $('ring'), tuning, C, reduce);
  lanes = createLanes($('lanes'), tuning, C, reduce);
  renderArrival();
  renderView();
  renderCapture();
  $('metro').hidden = typeof audio.click !== 'function';
  const asked = new URLSearchParams(location.search).get('draft'); // The learner app links to a draft.
  openDraft((store.drafts.find((d) => d.uid === asked) ?? store.drafts.find((d) => d.uid === store.open) ?? latest())?.uid);
  requestAnimationFrame(frame);
}

start();
