// Theme and hand colours before the first paint, from the saved settings. No flash.
// A file, not an inline script: the Content-Security-Policy allows only 'self' scripts.
try {
  const s = JSON.parse(localStorage.getItem('valiha.settings.v1')) || {}, r = document.documentElement;
  if (s.theme === 'light' || s.theme === 'dark') r.dataset.theme = s.theme;
  if (s.hands && s.hands !== 'default') r.dataset.hands = s.hands;
  if (s.arrival === 'out' || s.arrival === 'in') r.dataset.arrival = s.arrival;
  if (s.focus === true || s.focus === 'full') r.dataset.focus = s.focus === 'full' ? 'full' : '';
} catch { /* No storage: the defaults apply. */ }

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
