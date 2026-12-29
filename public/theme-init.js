// Applies a saved light theme before the first paint without inline script tags.
try {
    if (localStorage.getItem('dar3a_theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch { /* Storage is optional. */ }
