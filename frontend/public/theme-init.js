// Apply the saved/system theme before first paint (no flash). Loaded as a file — not inline —
// so the Content-Security-Policy can forbid inline scripts.
(function () {
  var pref = 'system';
  try { pref = localStorage.getItem('skillforge_theme') || 'system'; } catch (e) {}
  var light = pref === 'light' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.documentElement.dataset.themePref = pref;
})();
