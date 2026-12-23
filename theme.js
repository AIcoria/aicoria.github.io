// Light or dark, before anything shows: what was chosen here before, or else what the PC says.
const dark = matchMedia('(prefers-color-scheme: dark)');
function setTheme() {
  let chosen = null;
  try { chosen = localStorage.getItem('theme'); } catch { /* this browser keeps nothing */ }
  document.documentElement.dataset.theme = ['light', 'dark'].includes(chosen) ? chosen : dark.matches ? 'dark' : 'light';
}
setTheme();
dark.addEventListener('change', setTheme);
