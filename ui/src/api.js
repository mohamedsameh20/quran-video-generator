// Thin client of the local server API.

/** @param {string} path @param {RequestInit} [init] */
async function call(path, init) {
	const response = await fetch(path, init);
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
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
	/** @param {string} id @param {unknown} reel */
	save: (id, reel) => call(`/api/projects/${id}`, jsonInit('PUT', { reel })),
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
	cancel: (jobId) => call(`/api/jobs/${jobId}/cancel`, { method: 'POST' })
};

/** @param {string} id @param {string} src Project-relative media path. */
export const mediaUrl = (id, src) => `/projects/${encodeURIComponent(id)}/${src}`;
