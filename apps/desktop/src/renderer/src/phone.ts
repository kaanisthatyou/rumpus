// Imported before everything else: modules decide once, while they load, whether they run on a paired phone. Without
// the preload script's bridge the page is not in the app's own window.
if (!window.rumpus) document.documentElement.dataset.phone = '1';
