// Reports: a problem or an idea that a user sends from the tab "Signaler" of the help (learner app and studio).
// The report goes to POST api/feedback on the same origin. When the network or the server fails, it waits in a
// queue on the device (QUEUE_KEY) and leaves at the next load or when the device is online again.
import { t, lang } from './i18n.js';
import { loadSettings } from './settings.js';

export const QUEUE_KEY = 'valiha.feedback.v1';
export const ENDPOINT = 'api/feedback';
export const TEXT_MIN = 10, TEXT_MAX = 4000, EMAIL_MAX = 200, QUEUE_MAX = 5;
// ponytail: 8000, not 8192: the server limit "8 KB" can be either, the smaller one is safe for both.
export const BODY_MAX = 8000;
const ERRORS_MAX = 5, ERROR_LEN = 300;

const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

// The body of POST api/feedback from the form values. error: 'short' or 'long' (text, after trim) or 'email'.
// A body over BODY_MAX loses context.settings, then context.errors.
export function makeReport({ id = crypto.randomUUID(), kind = 'bug', text = '', email = '', page, lang: l = lang, context = null, hp = '', ms = 0 }) {
  text = text.trim();
  email = email.trim();
  if (text.length < TEXT_MIN) return { ok: false, error: 'short' };
  if (text.length > TEXT_MAX) return { ok: false, error: 'long' };
  if (email.length > EMAIL_MAX) return { ok: false, error: 'email' };
  const report = { id, kind, text, email, page, lang: l, context: context && { ...context }, hp, ms: Math.round(ms) };
  for (const k of ['settings', 'errors']) if (report.context && bytes(report) > BODY_MAX) delete report.context[k];
  return { ok: true, report };
}

// HTTP status (0: network error) to the fate of the report.
export const outcome = (status) => (status === 204 ? 'sent' : [400, 403, 413].includes(status) ? 'dropped' : 'kept');

// The queue: QUEUE_MAX reports at most, the oldest goes first. Bad JSON or no storage: an empty queue.
export function loadQueue(storage) {
  try {
    const q = JSON.parse(storage.getItem(QUEUE_KEY));
    return Array.isArray(q) ? q : [];
  } catch {
    return [];
  }
}
function saveQueue(storage, q) {
  try {
    storage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-QUEUE_MAX)));
  } catch {
    // Storage full or blocked: the queue stays as it was.
  }
}
export const pushQueue = (storage, report) => saveQueue(storage, [...loadQueue(storage), report]);

// Sends the queued reports in order. A sent or dropped report leaves the queue; the first kept one stops the loop.
// Returns [{ id, outcome }] of each report that it tried.
export async function flush(storage, fetchFn) {
  const out = [];
  for (const report of loadQueue(storage)) {
    let status = 0;
    try {
      status = (await fetchFn(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report) })).status;
    } catch {
      // Network error: status 0, the report stays.
    }
    out.push({ id: report.id, outcome: outcome(status) });
    if (outcome(status) === 'kept') break;
    saveQueue(storage, loadQueue(storage).filter((r) => r.id !== report.id));
  }
  return out;
}

/* ---------- DOM ---------- */

// localStorage, else a store for this page only (storage blocked): the report can still leave at once.
function deviceStorage() {
  try {
    localStorage.getItem(QUEUE_KEY);
    return localStorage;
  } catch {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  }
}
async function cacheName() {
  try {
    return (await caches.keys()).find((k) => k.startsWith('valiha-')) ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

// Mounts the report form into box (a tab panel of the help). page: 'app' or 'studio'. lessonId(): the id of the
// current lesson or disc, or null. Call it once per page.
export function mountFeedback(box, page, lessonId = () => null) {
  const storage = deviceStorage();
  let busy = Promise.resolve();
  const send = () => (busy = busy.then(() => flush(storage, fetch)));
  send();
  addEventListener('online', send);

  const errors = [];
  const note = (m) => { errors.push(String(m).slice(0, ERROR_LEN)); if (errors.length > ERRORS_MAX) errors.shift(); };
  addEventListener('error', (e) => note(e.message));
  addEventListener('unhandledrejection', (e) => note(e.reason?.message ?? e.reason));

  box.innerHTML = `<form class="report">
    <p>${t("Un problème, une idée ? Le message arrive directement chez l'auteur de l'appli.")}</p>
    <div class="set-choices" role="radiogroup" aria-label="${t('Type')}">
      <label><input type="radio" name="kind" value="bug" checked>${t('Un problème')}</label>
      <label><input type="radio" name="kind" value="idea">${t('Une idée')}</label>
    </div>
    <div class="set-field">
      <div class="notehead"><label for="fb-text">${t('Votre message')}</label><span class="notecount" id="fb-count">0 / ${TEXT_MAX}</span></div>
      <textarea id="fb-text" name="text" rows="4" maxlength="${TEXT_MAX}" aria-describedby="fb-count"></textarea>
    </div>
    <div class="set-field report-half"><label for="fb-email">${t('Votre courriel (facultatif, pour une réponse)')}</label>
      <input type="email" id="fb-email" name="email" autocomplete="email" maxlength="${EMAIL_MAX}"></div>
    <div class="set-field report-half"><label class="set-check"><input type="checkbox" name="tech" checked aria-describedby="fb-tech">${t('Joindre les infos techniques')}</label>
      <p class="set-help" id="fb-tech">${t('Version, page, leçon en cours, réglages, navigateur, écran et dernières erreurs.')}</p></div>
    <div class="report-hp" aria-hidden="true"><input type="text" name="site" tabindex="-1" autocomplete="off" aria-hidden="true"></div>
    <div class="notebtns"><p class="report-state" role="status"></p><button class="btn primary" type="submit">${t('Envoyer')}</button></div>
  </form>`;
  const form = box.firstElementChild, f = form.elements, btn = form.querySelector('[type="submit"]'), state = form.querySelector('[role="status"]');

  // ms: time from the first display of the form (popover open and tab shown) to the click on Send.
  let shown = null;
  const seen = () => { if (shown === null && (box.checkVisibility?.({ visibilityProperty: true }) ?? true)) shown = performance.now(); };
  new IntersectionObserver((list) => { if (list.some((x) => x.isIntersecting)) seen(); }).observe(box);
  new MutationObserver(seen).observe(box, { attributes: true, attributeFilter: ['hidden'] });

  const count = form.querySelector('#fb-count');
  const render = () => {
    const off = f.text.value.trim().length < TEXT_MIN;
    count.textContent = `${f.text.value.length} / ${TEXT_MAX}`;
    if (off) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
    btn.title = off ? t('Écrivez au moins {n} caractères.', { n: TEXT_MIN }) : '';
  };
  f.text.addEventListener('input', () => { state.textContent = ''; render(); });
  render();

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending || btn.hasAttribute('aria-disabled')) return;
    sending = true;
    const { ok, report } = makeReport({
      kind: f.kind.value, text: f.text.value, email: f.email.value, page, hp: f.site.value,
      ms: performance.now() - (shown ?? performance.now()),
      context: f.tech.checked ? {
        version: await cacheName(),
        url: location.pathname + location.search, // Never the hash: it can hold a whole disc.
        lesson: lessonId(),
        ua: navigator.userAgent,
        screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
        settings: loadSettings(),
        errors: [...errors],
      } : null,
    });
    if (!ok) { sending = false; return; } // The button and the maxlength of the fields stop a bad report before.
    pushQueue(storage, report);
    const fate = (await send()).find((x) => x.id === report.id)?.outcome ?? 'kept';
    sending = false;
    state.textContent = { sent: t('Message envoyé.'), kept: t('Envoi impossible pour le moment : le message partira plus tard.'), dropped: t('Message refusé.') }[fate];
    if (fate === 'sent') { f.text.value = ''; render(); }
  });
}
