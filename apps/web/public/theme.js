// Runs before the first paint, as a file because the content policy blocks inline scripts.
// src/theme/theme.ts takes over once the app has loaded, and uses the same key.
(() => {
	let preference = null;
	try {
		preference = localStorage.getItem('chart.theme');
	} catch {}
	const dark =
		preference === 'dark' ||
		(preference !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
	document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
