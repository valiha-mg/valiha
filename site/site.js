// Landing page valiha.mg, "Le poste de radio": language, theme, stations on the dial, the sound of the knob, the lines
// of the promises, the videos and the "Ça m'intéresse" report. Texts: content.js.
import { TEXTS, interestReport } from './content.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const langBtns = $$('.lang button'), themeBtn = $('#theme'), topLogo = $('.top .logo'), knob = $('.knob'), radio = $('.radio');
const mq = matchMedia('(prefers-color-scheme: dark)'), phone = matchMedia('(max-width: 960px) and (orientation: portrait)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
// Same rule as app/src/i18n.js: the first browser language in fr, en, else English.
let lang = (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2).toLowerCase()).find((l) => l in TEXTS) ?? 'en';

/* ---------- Theme and language ---------- */
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : mq.matches;
function syncTheme() {
  const dark = isDark(), label = TEXTS[lang][dark ? 'light' : 'dark'];
  themeBtn.setAttribute('aria-label', label);
  themeBtn.title = label;
  themeBtn.querySelector('.sun').toggleAttribute('hidden', !dark);
  themeBtn.querySelector('.oil').toggleAttribute('hidden', dark);
  topLogo.src = dark ? 'brand/horizontal-dark.svg' : 'brand/horizontal.svg'; // On the wall, not on the mat.
  syncClips();
}
// aria-label and title (if the element has one) of an element, from the key of TEXTS.
function label(n, key) {
  n.dataset.i18nLabel = key;
  n.setAttribute('aria-label', TEXTS[lang][key]);
  if (n.title) n.title = TEXTS[lang][key];
}
function setLang(l) {
  lang = l;
  root.lang = l;
  const dict = TEXTS[l];
  $$('[data-i18n]').forEach((n) => { n.textContent = dict[n.dataset.i18n]; });
  $$('[data-i18n-label]').forEach((n) => label(n, n.dataset.i18nLabel));
  langBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
  syncTheme();
}
langBtns.forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
themeBtn.addEventListener('click', () => { root.dataset.theme = isDark() ? 'light' : 'dark'; syncTheme(); });
mq.addEventListener('change', syncTheme);

// The night light of tokens.css is centred on --lx, --ly: on the flame, or on the dial when the lamp is hidden (phone).
const flame = $('.flame'), dial = $('.dial');
function placeLight() {
  const r = (flame.offsetParent ? flame : dial).getBoundingClientRect();
  root.style.setProperty('--lx', ((r.left + r.width / 2) / innerWidth * 100).toFixed(1) + '%');
  root.style.setProperty('--ly', ((r.top + r.height / 2) / innerHeight * 100).toFixed(1) + '%');
}
addEventListener('resize', placeLight);
document.fonts.ready.then(placeLight);

/* ---------- Stations: tabs on the dial. Hover, focus or tap tunes in; the needle slides, the programme changes. ---------- */
const tabs = $$('[role="tab"]'), panels = $$('[role="tabpanel"]'), POS = ['16.667%', '50%', '83.333%'];
let cur = 0, litTimer = 0, touchAt = 0;
function select(i, focus) {
  if (i !== cur) {
    radio.classList.add('lit');
    clearTimeout(litTimer);
    litTimer = setTimeout(() => radio.classList.remove('lit'), 1400);
  }
  cur = i;
  tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
  panels.forEach((p, k) => p.classList.toggle('on', k === i));
  radio.style.setProperty('--nx', POS[i]);
  if (focus) tabs[i].focus();
  syncVideo();
}
// A tap also sends mouseenter and focus before the click: after a touch, only the click counts.
const byMouse = () => Date.now() - touchAt > 1000;
tabs.forEach((t, k) => {
  t.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchAt = Date.now(); });
  t.addEventListener('click', () => select(k));
  t.addEventListener('mouseenter', () => { if (byMouse()) select(k); });
  t.addEventListener('focus', () => { if (byMouse()) select(k); });
  t.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); select((cur + d + 3) % 3, true); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); select(e.key === 'Home' ? 0 : 2, true); }
  });
});

/* ---------- Promises: the support lines hide behind the titles. The active promise (hover, focus or tap on its title)
   shows its line at a fixed place, and its video. ---------- */
function show(li) {
  li.parentElement.querySelectorAll('li').forEach((x) => {
    x.classList.toggle('show', x === li);
    x.querySelector('.ft').setAttribute('aria-expanded', String(x === li));
  });
  syncVideo();
}
$$('.ft').forEach((b) => ['click', 'mouseenter', 'focus'].forEach((e) => b.addEventListener(e, () => show(b.closest('li')))));
phone.addEventListener('change', () => { syncVideo(); placeLight(); });

/* ---------- Videos. data-video names the clip of a promise (li) or of a whole station (section). Computer: one video on
   the phone of the sheet. Phone layout: a "Voir la vidéo" button on the active title opens one video in a dialog. A new
   clip or theme changes src. preload="none": only the video on screen loads. ---------- */
const deskPhone = $('.phone'), deskVid = $('.phone video'), dlg = $('.vdlg'), dlgVid = $('.vdlg video');
const clipOf = (n) => n?.closest('[data-video]')?.dataset.video;
const run = (v) => v.play().catch(() => {}); // A new src or a pause stops a play() in progress: not an error.
let held = still.matches; // No autoplay: reduced motion, or the visitor paused the video.
function load(v, clip) {
  const f = `videos/${clip}-${isDark() ? 'dark' : 'light'}`;
  if (v.getAttribute('src') !== `${f}.mp4`) { v.poster = `${f}.jpg`; v.src = `${f}.mp4`; }
}
function syncVideo() {
  const clip = !phone.matches && clipOf(panels[cur].querySelector('.feats li.show'));
  deskPhone.hidden = !clip;
  if (!clip) { deskVid.pause(); return; }
  load(deskVid, clip);
  if (!held) run(deskVid);
}
function syncClips() {
  syncVideo();
  if (!dlg.open) return;
  const on = !dlgVid.paused;
  load(dlgVid, dlg.dataset.video);
  if (on) run(dlgVid);
}
// The play button shows the state of its video: "Lire la vidéo" when it is paused, "Mettre en pause" when it plays.
[[deskVid, $('.phone .vplay')], [dlgVid, $('.vdlg .vplay')]].forEach(([v, b]) => {
  const sync = () => {
    label(b, v.paused ? 'play' : 'pause');
    b.querySelector('.play').toggleAttribute('hidden', !v.paused);
    b.querySelector('.pause').toggleAttribute('hidden', v.paused);
  };
  v.addEventListener('play', sync);
  v.addEventListener('pause', sync);
  b.addEventListener('click', () => {
    if (v === deskVid) held = !v.paused;
    if (v.paused) run(v); else v.pause();
  });
});
const watchTpl = $('#watch-tpl');
$$('.feats li').forEach((li) => { if (clipOf(li)) li.querySelector('.ft').after(watchTpl.content.cloneNode(true)); });
$$('.watch').forEach((b) => b.addEventListener('click', () => {
  dlg.dataset.video = clipOf(b);
  load(dlgVid, dlg.dataset.video);
  dlg.showModal();
  run(dlgVid); // A tap opened it: it plays, also with reduced motion.
}));
$('.vclose').addEventListener('click', () => dlg.close());
dlg.addEventListener('close', () => dlgVid.pause()); // Also on Escape.

/* ---------- Online classes: the visitor tells us, by api/feedback (the endpoint of the app's feedback). ---------- */
const askBtn = $('.ask-btn'), askForm = $('.ask-form'), askEmail = $('#ask-email'), askHp = $('.hp');
const askSend = askForm.querySelector('[type="submit"]'), askDone = $('[data-i18n="askDone"]'), askErr = $('[data-i18n="askErr"]');
askBtn.addEventListener('click', () => {
  askBtn.hidden = true;
  askForm.hidden = false;
  askEmail.focus();
});
askForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  askSend.disabled = true;
  askErr.hidden = true;
  // ms: since the page load, so that a quick click on "Envoyer" is not taken for a bot.
  const body = JSON.stringify(interestReport({ email: askEmail.value, hp: askHp.value, ms: performance.now(), lang }));
  let sent = false;
  try {
    sent = (await fetch('api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })).status === 204;
  } catch {
    // Network error: the form stays, with the message.
  }
  askSend.disabled = false;
  askForm.hidden = sent;
  askDone.hidden = !sent;
  askErr.hidden = sent;
});

/* ---------- Sound: a plucked string by Karplus-Strong, and a short hiss between stations ---------- */
let ctx = null, out = null, noise = null;
const bufs = new Map();
function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 800; body.Q.value = 1; body.gain.value = 4;
    out = ctx.createGain();
    out.gain.value = .5;
    out.connect(body).connect(ctx.destination);
  }
  ctx.resume();
}
function pluck(midi, vel) {
  if (!bufs.has(midi)) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.8), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const N = Math.round(sr / (440 * 2 ** ((midi - 69) / 12)));
    let p = 0;
    for (let k = 0; k < N; k++) { p = .6 * p + .4 * (Math.random() * 2 - 1); d[k] = p; }
    d[N] = d[0];
    for (let k = N + 1; k < len; k++) d[k] = .4975 * (d[k - N] + d[k - N - 1]);
    bufs.set(midi, b);
  }
  const src = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime;
  src.buffer = bufs.get(midi);
  g.gain.value = vel;
  g.gain.setTargetAtTime(0, now + 1.4, .1); // No click at the end of the buffer.
  src.connect(g).connect(out);
  src.start(now);
}
// The search between two stations: noise through a band-pass that sweeps. It ends before the phrase starts.
function hiss(dur) {
  const sr = ctx.sampleRate, now = ctx.currentTime;
  if (!noise) {
    noise = ctx.createBuffer(1, Math.floor(sr * .6), sr);
    const d = noise.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise;
  bp.type = 'bandpass'; bp.Q.value = 3;
  bp.frequency.setValueAtTime(600, now);
  bp.frequency.exponentialRampToValueAtTime(2400, now + dur * .6);
  bp.frequency.exponentialRampToValueAtTime(1000, now + dur);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(.22, now + .05);
  g.gain.setTargetAtTime(0, now + dur - .1, .03);
  src.connect(bp).connect(g).connect(out);
  src.start(now); src.stop(now + dur + .1);
}

/* ---------- The big knob plays the phrase of the station (tuning "Valiha en Do"). The arrows change the station. ---------- */
const PHRASE = [
  [67, 69, 72, 69, 67, 64, [60, 64]],
  [60, 62, 64, 67, 69, 67, [64, 67]],
  [72, 71, 69, 67, 64, 62, [55, 59]],
];
let turns = 0, timers = [];
const later = (ms, f) => timers.push(setTimeout(f, ms));
const eye = $('.eye i');
function play(delay) {
  PHRASE[cur].forEach((n, k) => later(delay + k * 210, () => {
    [].concat(n).forEach((m) => pluck(m, Array.isArray(n) ? .5 : .75));
    if (!still.matches) { eye.style.setProperty('--eye', '3deg'); later(140, () => eye.style.removeProperty('--eye')); }
  }));
  later(delay, () => { radio.classList.remove('search'); radio.classList.add('on'); });
  later(delay + PHRASE[cur].length * 210 + 1300, () => radio.classList.remove('on'));
}
function start(d) {
  timers.forEach(clearTimeout);
  timers = [];
  audio();
  turns += d || 1;
  knob.style.setProperty('--turn', turns * 40 + 'deg');
  radio.classList.remove('on');
  if (!d) { play(0); return; }
  // Arrow: a short search, then the new station plays.
  radio.classList.add('search');
  select((cur + d + 3) % 3);
  hiss(.35);
  play(400);
}
knob.addEventListener('click', () => start(0));
knob.addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (d) { e.preventDefault(); start(d); }
});

setLang(lang);
$$('.feats li.show').forEach(show);
placeLight();
