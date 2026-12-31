// Runs before first paint: saved preferences, and the pinned stage when the browser can draw it.
(() => {
  const root = document.documentElement;
  root.classList.add('can-switch');
  let theme, motion;
  try {
    theme = localStorage.getItem('ben-theme');
    motion = localStorage.getItem('ben-motion');
  } catch {
    /* Preferences stay usable when storage is unavailable. */
  }
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  if (motion === 'paused' || motion === 'playing') root.dataset.motion = motion;
  if (window.WebGL2RenderingContext && CSS.supports('overflow', 'clip') && !matchMedia('(forced-colors: active)').matches)
    root.classList.add('staged');
  // Coming back, or arriving at a link: the opening words may not be what belongs on screen.
  if (location.hash.length > 1 || performance.getEntriesByType('navigation')[0]?.type !== 'navigate')
    root.classList.add('is-elsewhere');
})();
