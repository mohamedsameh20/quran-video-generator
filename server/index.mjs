// Quran Reels local server (single process, 127.0.0.1): editor UI, render page, project API,
// media files and the render queue. `--dev` serves the UI through Vite with hot reload.
import './env.mjs';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { AUDIO_BEDS, checkReel, FONTS, GRADES, HIGHLIGHT_STYLES, LOOKS, MOTIONS, applyLook } from '../shared/reel.js';
import { APP_DIR, RECITER_NAMES, searchBackgrounds } from './pipeline.mjs';
import { closeBrowser, renderReel, renderStills } from './render.mjs';
import { createReel, importMedia, listProjects, loadReel, projectDir, saveReel } from './reels.mjs';

const PORT = Number(process.env.QR_PORT ?? 5177);
const HOST = '127.0.0.1';
const DEV = process.argv.includes('--dev');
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
		try {
			job.result = await work(job, controller.signal);
			job.status = 'done';
		} catch (error) {
			job.status = controller.signal.aborted ? 'cancelled' : 'failed';
			job.error = String(/** @type {Error} */ (error).message ?? error);
		}
		job.finished = Date.now();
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
 * @returns {boolean} Whether a file was served.
 */
function serveFile(req, res, root, rel) {
	const path = normalize(join(root, decodeURIComponent(rel)));
	if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile()) return false;
	const size = statSync(path).size;
	const type = TYPES[/** @type {keyof typeof TYPES} */ (extname(path).toLowerCase())] ?? 'application/octet-stream';
	const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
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
			const reel = await loadReel(id);
			return json(res, 200, { id, reel, check: checkReel(reel) });
		}
		if (parts.length === 2 && method === 'PUT') {
			const body = await readJsonBody(req);
			return json(res, 200, { id, ...(await saveReel(id, body.reel ?? body)) });
		}
		if (parts[2] === 'look' && method === 'POST') {
			const { look } = await readJsonBody(req);
			return json(res, 200, { id, ...(await saveReel(id, applyLook(await loadReel(id), look))) });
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
			return json(res, 200, { job });
		}
		const wait = Math.min(Number(url.searchParams.get('wait') ?? 0), 120);
		const until = Date.now() + wait * 1000;
		while (wait && ['queued', 'running'].includes(job.status) && Date.now() < until) await new Promise((r) => setTimeout(r, 500));
		return json(res, 200, { job });
	}
	if (parts[0] === 'jobs' && method === 'GET') return json(res, 200, { jobs: [...jobs.values()].slice(-20) });
	if (parts[0] === 'backgrounds' && method === 'POST') return json(res, 200, await searchBackgrounds(await readJsonBody(req)));
	return json(res, 404, { error: `No route ${method} ${url.pathname}` });
}

/** @type {import('vite').ViteDevServer | null} */
let vite = null;
const DIST = join(APP_DIR, 'dist');
if (DEV) {
	const { createServer: createVite } = await import('vite');
	vite = await createVite({ configFile: join(APP_DIR, 'vite.config.js'), server: { middlewareMode: true }, appType: 'mpa' });
} else if (!existsSync(join(DIST, 'index.html'))) {
	console.error('dist/ is missing: run `npm run build` first, or start with --dev.');
	process.exit(1);
}

const server = createServer(async (req, res) => {
	try {
		// Local tool: refuse cross-site requests (a web page cannot drive the API).
		const origin = req.headers.origin;
		if (origin && origin !== BASE_URL && origin !== `http://localhost:${PORT}`) return json(res, 403, { error: 'Cross-origin request refused' });
		const path = (req.url ?? '/').split('?')[0];
		if (path.startsWith('/api/')) return await api(req, res);
		if (path.startsWith('/assets/fonts/') && serveFile(req, res, join(APP_DIR, 'assets', 'fonts'), path.slice('/assets/fonts/'.length))) return;
		if (path.startsWith('/projects/')) {
			const [, , id, ...rest] = path.split('/');
			if (serveFile(req, res, projectDir(id), rest.join('/'))) return;
			return json(res, 404, { error: 'Not found' });
		}
		if (vite) return vite.middlewares(req, res, () => json(res, 404, { error: 'Not found' }));
		const file = path === '/' ? 'index.html' : path.slice(1);
		if (serveFile(req, res, DIST, file)) return;
		return json(res, 404, { error: 'Not found' });
	} catch (error) {
		const status = /** @type {any} */ (error).status ?? (/No project|Invalid project/.test(String(error)) ? 404 : 500);
		if (!res.headersSent) json(res, status, { error: String(/** @type {Error} */ (error).message ?? error) });
		else res.end();
	}
});

server.listen(PORT, HOST, () => console.log(`Quran Reels on ${BASE_URL}${DEV ? ' (dev)' : ''}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, async () => {
		await closeBrowser();
		await vite?.close();
		process.exit(0);
	});
}
