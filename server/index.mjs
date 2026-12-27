// Quran Reels local server (single process, 127.0.0.1): editor UI, render page, project API,
// media files and the render queue. `--dev` serves the UI through Vite with hot reload.
import './env.mjs';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, normalize, sep } from 'node:path';
import { AUDIO_BEDS, checkReel, DEFAULT_RECITER, FONTS, GRADES, HIGHLIGHT_STYLES, LOOKS, MOTIONS } from '../shared/reel.js';
import { agentStatus, cancelTaskOf, failTask, finishTask, nextTask, reportProgress } from './agent.mjs';
import { planClips } from './lib.mjs';
import { contactSheet, getPhoto, LIBRARY_DIR, libraryFor, libraryStats, markUsed, photoPath, photoSummary, resolvePhotos, reviewPhotos, searchPhotos, suggestMoods } from './library.mjs';
import { estimateDurations, fetchMushafFont, mushafFontPath, mushafIndex, mushafPage, passage } from './mushaf.mjs';
import { APP_DIR, RECITER_NAMES } from './pipeline.mjs';
import { closeBrowser, renderReel, renderStills } from './render.mjs';
import { addBackgrounds, createReel, importMedia, listProjects, loadReelRevision, patchReel, projectDir, reelRevision, updateReel } from './reels.mjs';
import { startReel } from './start.mjs';

const PORT = Number(process.env.QR_PORT ?? 5177);
const HOST = '127.0.0.1';
const DEV = process.argv.includes('--dev');
const OPEN = !process.argv.includes('--no-open') && process.env.QR_NO_OPEN !== '1';
const BASE_URL = `http://${HOST}:${PORT}`;

const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.txt': 'text/plain; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.ttf': 'font/ttf',
	'.woff2': 'font/woff2',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.wav': 'audio/wav',
	'.mp3': 'audio/mpeg',
	'.ogg': 'audio/ogg',
	'.mp4': 'video/mp4'
};

// ───────────── jobs (agent first cuts and exports run one at a time) ─────────────

/** @type {Map<string, Record<string, any>>} */
const jobs = new Map();
let queue = Promise.resolve();
let jobCounter = 0;

/**
 * Queues a job and returns it immediately.
 * @param {string} type Job type.
 * @param {string | null} project Project id.
 * @param {(job: Record<string, any>, signal: AbortSignal) => Promise<unknown>} work Work.
 */
function enqueue(type, project, work) {
	const controller = new AbortController();
	const job = { id: `job-${Date.now().toString(36)}-${++jobCounter}`, type, project, status: 'queued', progress: null, result: null, error: null, created: Date.now() };
	jobs.set(job.id, job);
	Object.defineProperty(job, 'controller', { value: controller, enumerable: false });
	queue = queue.then(async () => {
		if (controller.signal.aborted) return void (job.status = 'cancelled');
		job.status = 'running';
		/** @param {unknown} error */
		const fail = (error) => {
			job.status = controller.signal.aborted ? 'cancelled' : 'failed';
			job.error = String(/** @type {Error} */ (error).message ?? error);
			job.finished = Date.now();
		};
		try {
			const result = /** @type {any} */ (await work(job, controller.signal));
			// A job can go on outside the queue (the agent finishing a Start), so exports and the
			// agent's own preview renders are not blocked behind it.
			const more = result?.continueWith;
			if (more) {
				delete result.continueWith;
				job.result = result;
				more().then((extra) => {
					job.result = { ...job.result, ...extra };
					job.status = 'done';
					job.finished = Date.now();
				}, fail);
				return;
			}
			job.result = result;
			job.status = 'done';
			job.finished = Date.now();
		} catch (error) {
			fail(error);
		}
	});
	return job;
}

// ───────────── HTTP helpers ─────────────

/** @param {import('node:http').ServerResponse} res @param {number} status @param {unknown} body */
function json(res, status, body) {
	res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' });
	res.end(JSON.stringify(body));
}

/** @param {import('node:http').IncomingMessage} req @param {number} [limit] */
async function readBody(req, limit = 64 * 1024 * 1024) {
	/** @type {Buffer[]} */
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > limit) throw Object.assign(new Error('Body too large'), { status: 413 });
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/** @param {import('node:http').IncomingMessage} req */
async function readJsonBody(req) {
	const body = await readBody(req, 16 * 1024 * 1024);
	return body.length ? JSON.parse(body.toString('utf8')) : {};
}

/**
 * Serves a file under `root` with Range support (audio seeking needs it).
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} root Allowed folder.
 * @param {string} rel Path relative to root.
 * @param {string} [cache] Cache-Control value.
 * @returns {boolean} Whether a file was served.
 */
function serveFile(req, res, root, rel, cache = 'no-cache') {
	const path = normalize(join(root, decodeURIComponent(rel)));
	if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile()) return false;
	const size = statSync(path).size;
	const type = TYPES[/** @type {keyof typeof TYPES} */ (extname(path).toLowerCase())] ?? 'application/octet-stream';
	const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cache };
	const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
	if (range) {
		const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
		const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
		if (start >= size || start > end) {
			res.writeHead(416, { 'content-range': `bytes */${size}` });
			res.end();
			return true;
		}
		res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
		createReadStream(path, { start, end }).pipe(res);
	} else {
		res.writeHead(200, { ...headers, 'content-length': size });
		createReadStream(path).pipe(res);
	}
	return true;
}

// ───────────── routes ─────────────

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
async function api(req, res) {
	const url = new URL(req.url ?? '/', BASE_URL);
	const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
	const method = req.method ?? 'GET';

	if (parts[0] === 'meta' && method === 'GET') {
		return json(res, 200, {
			fonts: FONTS,
			looks: Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.label])),
			highlightStyles: HIGHLIGHT_STYLES,
			motions: MOTIONS,
			grades: GRADES,
			audioBeds: AUDIO_BEDS,
			reciters: RECITER_NAMES
		});
	}
	if (parts[0] === 'mushaf' && method === 'GET') {
		if (parts.length === 1) return json(res, 200, mushafIndex());
		if (parts[1] === 'page') return json(res, 200, mushafPage(Number(parts[2])));
	}
	const range = () => ({ surah: Number(url.searchParams.get('surah')), from: Number(url.searchParams.get('from')), to: Number(url.searchParams.get('to')) });
	if (parts[0] === 'passage' && method === 'GET') {
		const result = passage(range());
		return json(res, 200, { ...result, moods: suggestMoods(result.ayahs.map((a) => a.translation).join(' ')) });
	}
	if (parts[0] === 'estimate' && method === 'GET') {
		const reciter = String(url.searchParams.get('reciter') ?? DEFAULT_RECITER);
		const estimate = await estimateDurations({ ...range(), reciter });
		const maxMs = 30000;
		const clips = estimate.totalMs > maxMs ? planClips(estimate.ayahs.map((a) => a.ms), maxMs - 300) : [];
		return json(res, 200, {
			...estimate,
			clips: clips.map((c) => ({ from: estimate.ayahs[c.first].ayah, to: estimate.ayahs[c.last].ayah, ms: c.durationMs }))
		});
	}
	if (parts[0] === 'start' && method === 'POST') {
		const args = await readJsonBody(req);
		const job = enqueue('start', null, (j) => startReel(args, j));
		return json(res, 202, { job });
	}
	if (parts[0] === 'agent') {
		if (parts[1] === 'status' && method === 'GET') return json(res, 200, agentStatus());
		if (parts[1] === 'next' && method === 'GET') {
			const gone = new AbortController();
			res.on('close', () => gone.abort());
			const task = await nextTask(Math.min(Math.max(Number(url.searchParams.get('wait') ?? 50), 1), 110), gone.signal);
			if (!task) return json(res, 200, { task: null });
			const { job, resolve, reject, ...fields } = task;
			return json(res, 200, { task: { ...fields, editor_url: `${BASE_URL}/?project=${task.project}` } });
		}
		if (parts[1] === 'tasks' && parts[2] && method === 'POST') {
			const body = await readJsonBody(req);
			if (parts[3] === 'progress') return json(res, 200, reportProgress(parts[2], body.message));
			if (parts[3] === 'done') return json(res, 200, await finishTask(parts[2], body.summary));
			if (parts[3] === 'fail') return json(res, 200, failTask(parts[2], body.reason));
		}
	}
	// ───── photo library (see server/library.mjs) ─────
	if (parts[0] === 'photos') {
		const withSheet = url.searchParams.get('sheet') === '1';
		if (parts[1] === 'search' && method === 'POST') {
			const result = await searchPhotos(await readJsonBody(req));
			const sheet = withSheet && result.items.length ? (await contactSheet(result.items.map((i) => i.preview_path), result.items.map((i) => String(i.number)))).toString('base64') : null;
			return json(res, 200, { ...result, items: result.items.map(({ preview_path, dhash, ...i }) => i), sheet });
		}
		if (parts[1] === 'library' && method === 'GET') {
			const moods = String(url.searchParams.get('moods') ?? '').split(',').filter(Boolean);
			const photos = libraryFor(moods, Math.min(Number(url.searchParams.get('limit') ?? 12), 24));
			const sheet = withSheet && photos.length ? (await contactSheet(photos.map(photoPath), photos.map((_, i) => `L${i + 1}`))).toString('base64') : null;
			return json(res, 200, { photos: photos.map((p, i) => ({ label: `L${i + 1}`, ...photoSummary(p), url: `/library/${p.file}` })), stats: libraryStats(), sheet });
		}
		if (parts[1] === 'review' && method === 'POST') {
			const { photos, by } = await readJsonBody(req);
			return json(res, 200, { results: await reviewPhotos(photos ?? [], { by: by === 'user' ? 'user' : 'agent' }) });
		}
	}
	if (parts[0] === 'projects' && parts.length === 1) {
		if (method === 'GET') return json(res, 200, { projects: listProjects() });
		if (method === 'POST') {
			const args = await readJsonBody(req);
			const job = enqueue('create', args.id ?? null, async (j) => {
				const result = await createReel(args);
				j.project = result.id;
				return { id: result.id, check: result.check, timing_providers: result.timing_providers };
			});
			return json(res, 202, { job });
		}
	}
	if (parts[0] === 'projects' && parts[1]) {
		const id = parts[1];
		projectDir(id); // validates the id
		if (parts.length === 2 && method === 'GET') {
			// ?rev=1: only the revision (the editor asks often, to pick up the agent's changes).
			if (url.searchParams.get('rev') === '1') return json(res, 200, { id, rev: await reelRevision(id) });
			const { reel, rev } = await loadReelRevision(id);
			return json(res, 200, { id, reel, rev, check: checkReel(reel) });
		}
		if (parts.length === 2 && method === 'PUT') {
			const body = await readJsonBody(req);
			// base_rev: the revision this version was edited from. If the reel changed since, the
			// answer is 409 with the current reel, and the client merges (shared/reel.js mergeReel).
			return json(res, 200, { id, ...(await updateReel(id, () => body.reel ?? body, { baseRev: body.base_rev })) });
		}
		if (parts.length === 2 && method === 'PATCH') {
			const { look, patch } = await readJsonBody(req);
			return json(res, 200, { id, ...(await patchReel(id, { look, patch })) });
		}
		if (parts[2] === 'look' && method === 'POST') {
			const { look } = await readJsonBody(req);
			return json(res, 200, { id, ...(await patchReel(id, { look })) });
		}
		if (parts[2] === 'media' && method === 'POST') {
			const name = String(url.searchParams.get('name') ?? 'upload.png');
			const ext = extname(name).toLowerCase();
			if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return json(res, 400, { error: 'Only jpg, png and webp images' });
			const safe = name.slice(0, -ext.length).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'image';
			const file = `${safe}-${Date.now().toString(36)}${ext}`;
			await mkdir(join(projectDir(id), 'media'), { recursive: true });
			await writeFile(join(projectDir(id), 'media', file), await readBody(req));
			return json(res, 200, { src: `media/${file}` });
		}
		if (parts[2] === 'backgrounds' && method === 'POST') {
			const { sources, replace } = await readJsonBody(req);
			return json(res, 200, { id, ...(await addBackgrounds(id, (sources ?? []).map(String), { replace: Boolean(replace) })) });
		}
		if (parts[2] === 'photos' && method === 'POST') {
			// Library photos (ids, or refs of reviewed search results) into the reel, named after them.
			const { photos, replace } = await readJsonBody(req);
			const chosen = resolvePhotos((photos ?? []).map(String));
			const result = await addBackgrounds(id, chosen.map((p) => ({ path: /** @type {string} */ (photoPath(p)), name: p.slug })), { replace: Boolean(replace) });
			await markUsed(id, chosen.map((p) => p.id), result.reel.source?.moods ?? []);
			return json(res, 200, { id, ...result, photos: chosen.map((p) => photoSummary(/** @type {any} */ (getPhoto(p.id)))) });
		}
		if (parts[2] === 'import' && method === 'POST') {
			const { source, name } = await readJsonBody(req);
			return json(res, 200, { src: await importMedia(id, source, String(name ?? `import-${Date.now().toString(36)}`).replace(/[^a-z0-9-]/gi, '-')) });
		}
		if (parts[2] === 'render' && method === 'POST') {
			const job = enqueue('render', id, (j, signal) =>
				renderReel(BASE_URL, id, { signal, onProgress: (p) => (j.progress = p) })
			);
			return json(res, 202, { job });
		}
		if (parts[2] === 'stills' && method === 'POST') {
			const { times } = await readJsonBody(req);
			return json(res, 200, { paths: await renderStills(BASE_URL, id, (times ?? [0]).map(Number)) });
		}
	}
	if (parts[0] === 'jobs' && parts[1]) {
		const job = jobs.get(parts[1]);
		if (!job) return json(res, 404, { error: 'No such job' });
		if (parts[2] === 'cancel' && method === 'POST') {
			job.controller.abort();
			cancelTaskOf(job);
			return json(res, 200, { job });
		}
		const wait = Math.min(Number(url.searchParams.get('wait') ?? 0), 120);
		const until = Date.now() + wait * 1000;
		while (wait && ['queued', 'running'].includes(job.status) && Date.now() < until) await new Promise((r) => setTimeout(r, 500));
		return json(res, 200, { job });
	}
	if (parts[0] === 'jobs' && method === 'GET') return json(res, 200, { jobs: [...jobs.values()].slice(-20) });
	return json(res, 404, { error: `No route ${method} ${url.pathname}` });
}

/** @type {import('vite').ViteDevServer | null} */
let vite = null;
const DIST = join(APP_DIR, 'dist');
if (DEV) {
	const { createServer: createVite } = await import('vite');
	vite = await createVite({ configFile: join(APP_DIR, 'vite.config.js'), server: { middlewareMode: true }, appType: 'mpa' });
} else if (await alreadyRunning()) {
	// `npm start` twice (or the agent's "run the app" while it runs): just show it.
	console.log(`Quran Reels is already running on ${BASE_URL}`);
	if (OPEN) openBrowser(BASE_URL);
	process.exit(0);
} else {
	await ensureBuild();
}

/** @returns {Promise<boolean>} Whether a Quran Reels server already answers on the port. */
async function alreadyRunning() {
	try {
		return (await fetch(`${BASE_URL}/api/meta`, { signal: AbortSignal.timeout(1500) })).ok;
	} catch {
		return false;
	}
}

/** Builds the editor (dist/) when it is missing or older than its sources. */
async function ensureBuild() {
	const newest = (/** @type {string} */ dir) => {
		let max = 0;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			max = Math.max(max, entry.isDirectory() ? newest(path) : statSync(path).mtimeMs);
		}
		return max;
	};
	const built = existsSync(join(DIST, 'index.html')) ? statSync(join(DIST, 'index.html')).mtimeMs : 0;
	const sources = Math.max(newest(join(APP_DIR, 'ui')), newest(join(APP_DIR, 'shared')), statSync(join(APP_DIR, 'vite.config.js')).mtimeMs);
	if (built >= sources) return;
	console.log(built ? 'The editor changed: rebuilding it…' : 'Building the editor (first run)…');
	const { build } = await import('vite');
	await build({ configFile: join(APP_DIR, 'vite.config.js'), logLevel: 'warn' });
}

/** Opens the app in the default browser (best effort). @param {string} url */
function openBrowser(url) {
	const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
	try {
		spawn(command, [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
	} catch {
		/* no browser: the URL is printed */
	}
}

const server = createServer(async (req, res) => {
	try {
		// Local tool: refuse cross-site requests (a web page cannot drive the API).
		const origin = req.headers.origin;
		if (origin && origin !== BASE_URL && origin !== `http://localhost:${PORT}`) return json(res, 403, { error: 'Cross-origin request refused' });
		const path = (req.url ?? '/').split('?')[0];
		if (path.startsWith('/api/')) return await api(req, res);
		if (path.startsWith('/assets/fonts/') && serveFile(req, res, join(APP_DIR, 'assets', 'fonts'), path.slice('/assets/fonts/'.length))) return;
		if (path.startsWith('/assets/ambience/') && serveFile(req, res, join(APP_DIR, 'assets', 'ambience'), path.slice('/assets/ambience/'.length))) return;
		if (path.startsWith('/library/backgrounds/') && serveFile(req, res, LIBRARY_DIR, path.slice('/library/'.length))) return;
		if (path.startsWith('/mushaf/fonts/')) {
			const name = path.slice('/mushaf/fonts/'.length);
			// Missing page fonts are fetched from quran.com once and kept (npm run setup gets all 604).
			const font = mushafFontPath(name) ?? (await fetchMushafFont(name).catch(() => null));
			if (font && serveFile(req, res, dirname(font), basename(font), 'public, max-age=31536000, immutable')) return;
			return json(res, 404, { error: 'Mushaf font missing and quran.com could not be reached. Run npm run setup when online.' });
		}
		if (path.startsWith('/projects/')) {
			const [, , id, ...rest] = path.split('/');
			if (serveFile(req, res, projectDir(id), rest.join('/'))) return;
			return json(res, 404, { error: 'Not found' });
		}
		if (vite) return vite.middlewares(req, res, () => json(res, 404, { error: 'Not found' }));
		const file = path === '/' ? 'index.html' : path === '/design' ? 'design.html' : path.slice(1);
		if (serveFile(req, res, DIST, file)) return;
		return json(res, 404, { error: 'Not found' });
	} catch (error) {
		const status = /** @type {any} */ (error).status ?? (/No project|Invalid project/.test(String(error)) ? 404 : 500);
		if (!res.headersSent) json(res, status, { error: String(/** @type {Error} */ (error).message ?? error), .../** @type {any} */ (error).body });
		else res.end();
	}
});

server.listen(PORT, HOST, () => {
	console.log(`Quran Reels on ${BASE_URL}${DEV ? ' (dev)' : ''}`);
	if (OPEN) openBrowser(BASE_URL);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, async () => {
		await closeBrowser();
		await vite?.close();
		process.exit(0);
	});
}
