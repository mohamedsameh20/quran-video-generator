// Render page: the export opens this in headless Chromium and calls window.__renderAt(t) per frame.
import { createRenderer } from '../shared/renderer.js';

const w = /** @type {any} */ (window);

try {
	const id = new URLSearchParams(location.search).get('project');
	const response = await fetch(`/api/projects/${encodeURIComponent(id ?? '')}`);
	if (!response.ok) throw new Error(`project ${id}: HTTP ${response.status}`);
	const { reel } = await response.json();
	const renderer = createRenderer(/** @type {HTMLElement} */ (document.getElementById('stage')), {
		mediaUrl: (src) => `/projects/${encodeURIComponent(id ?? '')}/${src}`,
		fontBase: '/assets/fonts/'
	});
	await renderer.setReel(reel);
	w.__renderAt = (/** @type {number} */ t) => renderer.renderAt(t);
	renderer.renderAt(0);
	w.__ready = true;
} catch (error) {
	w.__error = String(error);
}
