// First-run guided tour: a welcome card, then one card next to each main control.
import { t } from './i18n.js';

export const TOUR_KEY = 'valiha.tour.v2';
const MARGIN = 8, GAP = 12; // px: card to window edge, card to target.
const CLOSE_ICON = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

const STOPS = [
  {
    sel: '.tube', side: 'right', title: t('Les cordes'), text: t('Chaque point est une corde. Touchez-le pour jouer. Posez plusieurs doigts pour un accord, glissez pour gratter. La couleur indique la main.'),
    // Touch screens: the pair zones and the slides, with the demo of the ring (setTourDemo).
    touch: {
      title: t('Jouer au toucher'), demo: true,
      text: t("Touchez un point pour jouer sa corde. Touchez la zone claire entre deux points, ou glissez vers l'extérieur entre eux, pour jouer les deux cordes. Plusieurs doigts font un accord, un glissé le long du cercle gratte."),
    },
  },
  {
    sel: '.sheet', side: 'left', title: t('Les notes tombent sur la feuille du pupitre'), text: t('Jouez la corde quand sa note touche le chevalet. Sous les colonnes, la feuille nomme la prochaine corde, la main et le doigt.'),
    // The arrival modes "out" and "in" (root data-arrival): the notes come on the ring.
    radial: { sel: '.tube', side: 'left', title: t('Les notes arrivent sur le cercle'), text: t('Chaque note avance vers sa corde. Un cercle se referme sur la corde : jouez quand il la touche. Le centre du cercle montre la note à jouer, les suivantes, le jugement et les notes réussies d\'affilée.') },
  },
  { sel: '#arrival', side: 'top', title: t('Arrivée des notes'), text: t('Choisissez ici d\'où arrivent les notes : elles tombent sur la feuille, ou elles arrivent sur le cercle de l\'extérieur ou de l\'intérieur.') },
  { sel: '#wait', side: 'top', title: t('Mode attente'), text: t('Le morceau attend la bonne corde. Coupez ce mode pour jouer en mesure.') },
  { sel: '#play', side: 'top', title: t('Jouer'), text: t('Lancez la leçon ici ou avec la touche Espace. Réglez le tempo avec moins et plus.') },
  { sel: '.path', phoneSel: '#pathbtn', side: 'right', title: t('Votre séance du jour'), text: t('Reprenez la leçon en cours, rejouez une leçon ancienne ou passez à la suivante. « Tout le répertoire » (touche /) montre toutes les leçons et Mes disques. Votre progrès reste sur cet appareil.') },
];

let seen = false; // Memory copy, for a browser that blocks storage.
let running = null;
let demo = null; // demo(): starts the demo of a stop with `demo`, returns the function that stops it.

export function setTourDemo(fn) {
  demo = fn;
}

export function tourSeen(storage) {
  if (seen) return true;
  try {
    return (storage ?? globalThis.localStorage).getItem(TOUR_KEY) === 'done';
  } catch {
    return false;
  }
}

function markSeen(storage) {
  seen = true;
  try {
    (storage ?? globalThis.localStorage).setItem(TOUR_KEY, 'done');
  } catch {
    // No storage: the tour is seen for this page only.
  }
}

// Keys stay in the card: Space and the string keys must not play the lesson behind it.
function keepKeys(el) {
  for (const type of ['keydown', 'keyup']) el.addEventListener(type, (e) => e.stopPropagation());
}

// Card position: preferred side; if no room, the opposite side; else the side with most room.
// Then clamp the card inside the window.
function place(card, target, side) {
  const r = target.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  const vw = document.documentElement.clientWidth, vh = innerHeight;
  const room = { top: r.top, bottom: vh - r.bottom, left: r.left, right: vw - r.right };
  const need = (s) => (s === 'top' || s === 'bottom' ? h : w) + GAP + MARGIN;
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[side];
  const s = [side, opposite].find((k) => room[k] >= need(k))
    ?? Object.keys(room).reduce((a, b) => (room[b] > room[a] ? b : a));
  let x = r.left + r.width / 2 - w / 2, y = r.top + r.height / 2 - h / 2;
  if (s === 'top') y = r.top - GAP - h;
  if (s === 'bottom') y = r.bottom + GAP;
  if (s === 'left') x = r.left - GAP - w;
  if (s === 'right') x = r.right + GAP;
  card.style.left = `${Math.max(MARGIN, Math.min(x, vw - w - MARGIN))}px`;
  card.style.top = `${Math.max(MARGIN, Math.min(y, vh - h - MARGIN))}px`;
}

// Resolves true on "Commencer", false on "Passer" or Escape.
function welcome() {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'tour-welcome';
    d.setAttribute('aria-labelledby', 'tour-welcome-title');
    d.innerHTML = `<h2 id="tour-welcome-title">${t('Bienvenue')}</h2>
<p>${t('Apprenez la valiha corde par corde, au toucher, au clavier ou avec un clavier MIDI.')}</p>
<div class="actions">
  <button type="button" class="btn" value="skip">${t('Passer')}</button>
  <button type="button" class="btn primary" value="start" autofocus>${t('Commencer')}</button>
</div>`;
    keepKeys(d);
    d.addEventListener('click', (e) => {
      const v = e.target.closest('button')?.value;
      if (v) d.close(v);
    });
    d.addEventListener('close', () => {
      d.remove();
      resolve(d.returnValue === 'start');
    });
    document.body.append(d);
    d.showModal();
  });
}

// Resolves true on "Terminer", false on "Passer la visite" or Escape.
function steps(stops) {
  if (!stops.length) return Promise.resolve(true);
  return new Promise((resolve) => {
    const card = document.createElement('div');
    card.className = 'tour-card';
    card.popover = 'manual';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'tour-title');
    card.innerHTML = `<header><span class="tour-count"></span>
  <button type="button" class="ibtn" data-act="skip" aria-label="${t('Passer la visite')}" title="${t('Passer la visite')}">${CLOSE_ICON}</button></header>
<h2 id="tour-title"></h2>
<p></p>
<div class="actions">
  <button type="button" class="btn" data-act="prev">${t('Précédent')}</button>
  <button type="button" class="btn primary" data-act="next"></button>
</div>`;
    const $ = (s) => card.querySelector(s), next = $('[data-act="next"]');
    let k = 0, stop = stops[0], stopDemo = null;
    const reposition = () => place(card, stop.el, stop.side);

    function show() {
      stop.el.classList.remove('tour-target');
      stop = stops[k];
      stop.el.classList.add('tour-target');
      stopDemo?.();
      stopDemo = stop.demo && demo ? demo() : null;
      stop.el.scrollIntoView({ block: 'nearest' });
      $('.tour-count').textContent = t('{k} sur {n}', { k: k + 1, n: stops.length });
      $('h2').textContent = stop.title;
      $('p').textContent = stop.text;
      $('[data-act="prev"]').hidden = k === 0;
      next.textContent = k === stops.length - 1 ? t('Terminer') : t('Suivant');
      reposition();
      next.focus();
    }

    function end(done) {
      stop.el.classList.remove('tour-target');
      stopDemo?.();
      removeEventListener('resize', reposition);
      removeEventListener('scroll', reposition, true);
      removeEventListener('keydown', onEscape, true);
      card.hidePopover();
      card.remove();
      resolve(done);
    }

    // Capture phase on the window: Escape ends the tour before any other shortcut sees it.
    function onEscape(e) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end(false);
    }

    keepKeys(card);
    card.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'skip') end(false);
      else if (act === 'prev') { k--; show(); }
      else if (act === 'next') {
        if (k === stops.length - 1) end(true);
        else { k++; show(); }
      }
    });
    addEventListener('resize', reposition);
    addEventListener('scroll', reposition, true);
    addEventListener('keydown', onEscape, true);
    document.body.append(card);
    card.showPopover();
    show();
  });
}

// A target counts only when it is on screen (the phone layout hides some of them).
const visible = (sel) => {
  const el = sel && document.querySelector(sel);
  return el?.getClientRects().length ? el : null;
};

// Resolves true when the learner ends the last card, false when the tour is skipped.
// The tour is saved as seen in both cases.
export function startTour({ phone = false } = {}, storage) {
  running ??= (async () => {
    const back = document.activeElement;
    try {
      if (!(await welcome())) return false;
      const radial = Boolean(document.documentElement.dataset.arrival), touch = matchMedia('(pointer: coarse)').matches;
      const stops = STOPS
        .map((s) => ({ ...s, ...(radial && s.radial), ...(touch && s.touch) }))
        .map((s) => ({ ...s, el: (phone && visible(s.phoneSel)) || visible(s.sel) }))
        .filter((s) => s.el);
      return await steps(stops);
    } finally {
      markSeen(storage);
      running = null;
      back?.focus?.({ preventScroll: true });
    }
  })();
  return running;
}
