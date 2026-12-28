// If the app doesn't start, say so and offer a way out, rather than leaving an empty screen.
// A plain script, not a module, so it runs even when the app's own files don't.
(() => {
  const stuck = () => {
    const boot = document.getElementById('boot');
    if (!boot) return;                              // the app started
    boot.classList.add('stuck');
    document.getElementById('boot-text').textContent = 'Momentum didn’t open. Your tasks are safe.';
    document.getElementById('boot-again').hidden = false;
  };
  // A file that didn't load or doesn't fit the others shows up here. So does sheer slowness.
  addEventListener('error', () => setTimeout(stuck, 4000), true);
  setTimeout(stuck, 10000);

  // Throw away the saved copy of the app, not the tasks, and fetch it again.
  addEventListener('click', async (event) => {
    if (event.target.id !== 'boot-again') return;
    try {
      if (navigator.onLine) {
        for (const worker of await navigator.serviceWorker?.getRegistrations() ?? []) await worker.unregister();
        for (const name of await caches.keys()) if (name.startsWith('momentum-')) await caches.delete(name);
      }
    } catch { /* nothing saved to clear */ }
    location.reload();
  });
})();
