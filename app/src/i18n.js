// Interface language: French (the source text) or English. The French text is the key: the key 'Accorder' gives
// 'Tune' in English. A key with no English text gives the French text. A change of language reloads the page.
import EN from './en.js';

export const LANGS = ['fr', 'en'];

// The setting lang of valiha.settings.v1 ('fr' or 'en'), else the first browser language in LANGS, else English.
// Node (tests): French, the source text.
function detect() {
  if (typeof document === 'undefined') return 'fr';
  try {
    const v = JSON.parse(localStorage.getItem('valiha.settings.v1'))?.lang;
    if (LANGS.includes(v)) return v;
  } catch {
    // No storage: the browser language.
  }
  return (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2).toLowerCase()).find((l) => LANGS.includes(l)) ?? 'en';
}

export const lang = detect();
const table = (l) => (l === 'en' ? EN : {});
const dict = table(lang);
const norm = (s) => s.trim().replace(/\s+/g, ' ');

// {name} in the text takes vars.name.
export const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);
// A key can end with |context when one French text has two English texts: t('Annuler|défaire') gives
// 'Annuler' in French and the English text of the whole key. l: a language other than the interface language (the
// video of a take).
export const t = (key, vars, l = lang) => fill(table(l)[key] ?? key.split('|')[0], vars);
// Plural: the text one or other for the count n (French: 0 and 1 take one; English: only 1). {n} is the count.
const plural = new Intl.PluralRules(lang);
export const tn = (n, one, other, vars) => t(plural.select(n) === 'one' ? one : other, { n, ...vars });

// Translates the static text of the page: each text node and each attribute of ATTRS whose text is a key
// (spaces made single). An element with data-i18n-html has its whole inner HTML as one key: use it for a
// sentence with inline tags whose word order changes. An element with data-i18n="key" takes t(key) as its
// text: use it for a key with a |context.
const ATTRS = ['aria-label', 'title', 'placeholder'];
export function translatePage(root = document.body) {
  document.documentElement.lang = lang;
  if (lang === 'fr') return;
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(norm(el.innerHTML));
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('script, style, [data-i18n-html], [data-i18n]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const k = norm(n.nodeValue);
    if (k && dict[k]) n.nodeValue = n.nodeValue.replace(n.nodeValue.trim(), dict[k]);
  }
  for (const a of ATTRS) for (const el of root.querySelectorAll(`[${a}]`)) el.setAttribute(a, t(norm(el.getAttribute(a))));
  document.title = t(document.title);
}
