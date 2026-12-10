// Latency calibration: the learner taps (or plucks a string on the microphone) on each metronome click.
// The median delay is the latency offset.
import { t } from './i18n.js';

const WINDOW = 0.3; // A press further than this from every click is not counted (seconds).
const MIN = 6; // Fewer matched presses give no result.
const BEAT = 60 / 90, LEAD = 4, COUNT = 8; // 4 lead clicks, then 8 measured clicks at 90 bpm.

// clickTimes, pressTimes: seconds on the same clock. Returns the offset in ms, rounded to 10, or null.
export function medianOffset(clickTimes, pressTimes) {
  const d = [];
  for (const p of pressTimes) {
    let best = Infinity;
    for (const c of clickTimes) if (Math.abs(p - c) < Math.abs(best)) best = p - c;
    if (Math.abs(best) <= WINDOW) d.push(best);
  }
  if (d.length < MIN) return null;
  d.sort((a, b) => a - b);
  const m = d.length >> 1, median = d.length % 2 ? d[m] : (d[m - 1] + d[m]) / 2;
  return Math.round(median * 100) * 10 || 0; // || 0 turns -0 into 0.
}

// Time of a past event, in performance.now() ms, on the audio clock (seconds). An event in the future counts as now.
export const audioTime = (audioNow, perfNow, perfMs) => audioNow - Math.max(0, perfNow - perfMs) / 1000;

const signed = (ms) => `${ms > 0 ? '+' : ''}${ms} ms`;

// Opens the calibration dialog. Resolves with the offset in ms when the learner applies it, else null.
// listen: optional. With it, the presses are the strings heard on the microphone, not taps. listen(onAttack) starts
// the microphone and returns a promise of a stop function; it rejects with an Error whose message is for the learner.
// onAttack(perfMs) gets the performance.now() of the attack of each string heard.
export function runCalibration(audio, listen = null) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'calib';
    d.setAttribute('aria-labelledby', 'calib-title');
    d.innerHTML = `<h2 id="calib-title">${listen ? t('Calibrer le micro') : t('Calibrer la latence')}</h2>
<p>${listen ? t('Pincez une corde du valiha à chaque clic.') : t('Touchez la zone ci-dessous ou appuyez sur Espace à chaque clic.')}</p>
<button type="button" class="calib-pad"${listen ? ' hidden' : ''}>${t('Toucher')}</button>
<p class="calib-status" role="status"></p>
<div class="actions">
  <button type="button" class="btn" data-act="cancel">${t('Annuler')}</button>
  <button type="button" class="btn" data-act="again" hidden>${t('Recommencer')}</button>
  <button type="button" class="btn primary" data-act="apply" hidden>${t('Appliquer')}</button>
</div>`;
    const $ = (s) => d.querySelector(s), pad = $('.calib-pad'), status = $('.calib-status');
    let clicks = [], presses = [], timers = [], oscs = [], result = null, unlisten = null;

    const stop = () => {
      timers.forEach(clearTimeout);
      for (const o of oscs) o?.disconnect(); // Planned clicks stay silent after a cancel.
      timers = [];
      oscs = [];
    };
    const at = (when, fn) => timers.push(setTimeout(fn, Math.max(0, (when - audio.now) * 1000)));
    const pressAt = (perfMs) => presses.push(audioTime(audio.now, performance.now(), perfMs));
    const press = (e) => pressAt(e.timeStamp);

    function finish() {
      result = medianOffset(clicks, presses);
      $('[data-act="again"]').hidden = false;
      if (result === null) {
        status.textContent = t('Pas assez de frappes. Recommencez.');
        return;
      }
      status.textContent = t('Décalage mesuré : {ms}', { ms: signed(result) });
      $('[data-act="apply"]').hidden = false;
      $('[data-act="apply"]').focus();
    }

    function run() {
      stop();
      presses = [];
      clicks = [];
      result = null;
      $('[data-act="again"]').hidden = $('[data-act="apply"]').hidden = true;
      audio.unlock();
      const volume = audio.metronomeVolume;
      audio.metronomeVolume = volume || 0.6; // The clicks must sound, even with the metronome volume at 0.
      const t0 = audio.now + 1;
      for (let k = 0; k < LEAD + COUNT; k++) {
        oscs.push(audio.click(k % 4 === 0, t0 + k * BEAT));
        if (k >= LEAD) clicks.push(t0 + k * BEAT);
      }
      audio.metronomeVolume = volume;
      if (!oscs[0]) {
        status.textContent = t('Le son ne peut pas démarrer dans ce navigateur.');
        return;
      }
      status.textContent = t('Écoutez le tempo.');
      at(clicks[0] - BEAT / 2, () => { status.textContent = listen ? t('Pincez à chaque clic.') : t('Touchez à chaque clic.'); });
      at(clicks.at(-1) + 0.5, finish);
      if (!listen) pad.focus();
    }

    pad.addEventListener('pointerdown', press);
    // Keys stay in the dialog: Space must not start the lesson behind it.
    d.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (!e.repeat && !listen) press(e);
    });
    d.addEventListener('keyup', (e) => {
      e.stopPropagation();
      if (e.code === 'Space') e.preventDefault();
    });
    d.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'again') run();
      else if (act === 'apply') d.close('apply');
      else if (act === 'cancel') d.close();
    });
    d.addEventListener('close', () => {
      stop();
      unlisten?.();
      d.remove();
      resolve(d.returnValue === 'apply' ? result : null);
    });
    document.body.append(d);
    d.showModal();
    if (!listen) { run(); return; }
    status.textContent = t('Démarrage du micro.');
    // The clicks start when the microphone hears: the browser can ask for it first.
    listen(pressAt).then((off) => {
      if (!d.open) off();
      else { unlisten = off; run(); }
    }, (e) => { status.textContent = e.message; });
  });
}
