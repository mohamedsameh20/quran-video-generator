// Thin client of the local server API.

/** @param {string} path @param {RequestInit} [init] */
async function call(path, init) {
	const response = await fetch(path, init);
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw Object.assign(new Error(body.error ?? `HTTP ${response.status}`), { status: response.status, body });
	return body;
}

const jsonInit = (/** @type {string} */ method, /** @type {unknown} */ body) => ({
	method,
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify(body)
});

export const api = {
	meta: () => call('/api/meta'),
	projects: () => call('/api/projects'),
	/** @param {string} id */
	project: (id) => call(`/api/projects/${id}`),
	/** @param {string} id */
	revision: (id) => call(`/api/projects/${id}?rev=1`),
	/**
	 * Fails with status 409 and body { reel, rev } when the reel changed since `baseRev`.
	 * @param {string} id @param {unknown} reel @param {string} baseRev
	 */
	save: (id, reel, baseRev) => call(`/api/projects/${id}`, jsonInit('PUT', { reel, base_rev: baseRev })),
	/** @param {Record<string, unknown>} args */
	create: (args) => call('/api/projects', jsonInit('POST', args)),
	/** @param {string} id @param {File} file */
	upload: (id, file) =>
		call(`/api/projects/${id}/media?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file }),
	/** @param {string} id */
	render: (id) => call(`/api/projects/${id}/render`, { method: 'POST' }),
	/** @param {string} jobId @param {number} [wait] */
	job: (jobId, wait = 0) => call(`/api/jobs/${jobId}?wait=${wait}`),
	/** @param {string} jobId */
	cancel: (jobId) => call(`/api/jobs/${jobId}/cancel`, { method: 'POST' }),
	mushaf: () => call('/api/mushaf'),
	/** @param {{ surah: number; from: number; to: number }} r */
	passage: (r) => call(`/api/passage?surah=${r.surah}&from=${r.from}&to=${r.to}`),
	/** @param {{ surah: number; from: number; to: number }} r @param {string} reciter */
	estimate: (r, reciter) => call(`/api/estimate?surah=${r.surah}&from=${r.from}&to=${r.to}&reciter=${encodeURIComponent(reciter)}`),
	/** @param {Record<string, unknown>} args */
	start: (args) => call('/api/start', jsonInit('POST', args)),
	/** @param {string} query */
	searchPhotos: (query) => call('/api/photos/search', jsonInit('POST', { query, per_page: 12 })),
	/** @param {string[]} moods */
	library: (moods) => call(`/api/photos/library?limit=9&moods=${encodeURIComponent(moods.join(','))}`),
	/** @param {Array<Record<string, unknown>>} photos */
	review: (photos) => call('/api/photos/review', jsonInit('POST', { photos, by: 'user' })),
	/** @param {string} id @param {string[]} photos Library ids or reviewed search refs. */
	usePhotos: (id, photos) => call(`/api/projects/${id}/photos`, jsonInit('POST', { photos })),
	/** @param {string} id @param {string[]} sources */
	addBackgrounds: (id, sources) => call(`/api/projects/${id}/backgrounds`, jsonInit('POST', { sources }))
};

/** @param {string} id @param {string} src Project-relative media path. */
export const mediaUrl = (id, src) => `/projects/${encodeURIComponent(id)}/${src}`;
