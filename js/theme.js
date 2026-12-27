// Sets light or dark before anything is drawn, so the screen never flashes.
// A plain script (not a module) on purpose: it has to run first.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  window.applyTheme = () => {
    let choice = 'system';
    try { choice = JSON.parse(localStorage.getItem('momentum.theme')) || 'system'; } catch { /* use the phone's */ }
    const theme = choice === 'system' ? (dark.matches ? 'dark' : 'light') : choice;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#1F262E' : '#E8EDF4';
  };
  dark.addEventListener('change', window.applyTheme);
  window.applyTheme();
})();
