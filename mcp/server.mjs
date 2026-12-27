#!/usr/bin/env node
// Quran Reels MCP server (stdio, zero dependencies beyond the app). Content tools (ayahs, timings,
// backgrounds, clip planning) run in-process; reel tools talk to the local app server
// (http://127.0.0.1:5177), which it starts if needed, so the editor and the agent share one
// reel.json per project.
import '../server/env.mjs';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';
import { DEFAULT_RECITER, FONTS, HIGHLIGHT_STYLES, LOOKS, MOTIONS, GRADES, AUDIO_BEDS, PARTICLES, REVERBS } from '../shared/reel.js';
import { planClips } from '../server/lib.mjs';
import { APP_DIR, CACHE_DIR, fetchRecitation, getAyahs, getWordTimings, RECITER_NAMES } from '../server/pipeline.mjs';
import { validateExport } from '../server/validate.mjs';

const PORT = Number(process.env.QR_PORT ?? 5177);
const BASE = `http://127.0.0.1:${PORT}`;
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

// ───────────── app server client ─────────────

async function serverUp() {
	try {
		return (await fetch(`${BASE}/api/meta`, { signal: AbortSignal.timeout(1500) })).ok;
	} catch {
		return false;
	}
}

/** Starts the app server (detached, survives this MCP process) if it is not running. */
async function ensureServer() {
	if (await serverUp()) return;
	if (!existsSync(join(APP_DIR, 'dist', 'index.html'))) {
		await new Promise((res, rej) => {
			const build = spawn(process.execPath, [join(APP_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: APP_DIR, stdio: 'ignore' });
			build.on('close', (code) => (code === 0 ? res(undefined) : rej(new Error('vite build failed'))));
		});
	}
	const child = spawn(process.execPath, [join(APP_DIR, 'server', 'index.mjs'), '--no-open'], { cwd: APP_DIR, detached: true, stdio: 'ignore' });
	child.unref();
	for (let i = 0; i < 40; i++) {
		await new Promise((r) => setTimeout(r, 250));
		if (await serverUp()) return;
	}
	throw new Error(`The Quran Reels server did not start on ${BASE}`);
}

/** @param {string} path @param {RequestInit & { json?: unknown }} [init] */
async function call(path, init = {}) {
	await ensureServer();
	const { json, ...rest } = init;
	const response = await fetch(`${BASE}${path}`, json === undefined ? rest : { ...rest, headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) });
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
	return body;
}

/** @param {string} jobId @param {number} seconds */
async function waitJob(jobId, seconds) {
	const until = Date.now() + seconds * 1000;
	let job;
	do {
		job = (await call(`/api/jobs/${jobId}?wait=${Math.min(60, Math.max(1, Math.ceil((until - Date.now()) / 1000)))}`)).job;
	} while (['queued', 'running'].includes(job.status) && Date.now() < until);
	return job;
}

/** Short view of a reel for the agent: style sections in full, screens as text + times. */
function summarize(/** @type {Record<string, any>} */ reel) {
	const { screens, backgrounds, source, ...style } = reel;
	return {
		...style,
		source: source && { surah: source.surah, from: source.from, to: source.to, reciter: source.reciter, surahName: source.surahName },
		screens: screens.map((/** @type {any} */ s, i) => ({ index: i, startMs: s.startMs, endMs: s.endMs, text: s.words.map((/** @type {any} */ w) => w.text).join(' ') })),
		backgrounds
	};
}

/**
 * Step-by-step instructions for a Start task (kept simple: small free models must follow them).
 * @param {Record<string, any>} task
 */
function taskSteps(task) {
	const moods = task.moods.map((/** @type {any} */ m) => m.mood);
	const queries = task.moods.flatMap((/** @type {any} */ m) => m.queries).slice(0, 6);
	const lib = task.library ?? [];
	return [
		`The reel "${task.project}" is built (${task.passage}). Moods: ${moods.join(', ')}. Make it beautiful, then hand it back. Use task_id "${task.id}" and id "${task.project}".`,
		lib.length
			? `1. Library first: call library_photos with moods ${JSON.stringify(moods)} and look at the sheet (${lib.length} photo${lib.length > 1 ? 's' : ''}, least used first). If at least 3 fit this passage, use those and skip step 2.`
			: '1. The library has no photos for these moods yet: go to step 2.',
		`2. Only if you still need photos: report_progress "Searching photos", then search_backgrounds with 1–3 of: ${queries.map((q) => `"${q}"`).join(', ')}. Look at each contact sheet.`,
		'3. review_backgrounds for EVERY photo you looked at: "approved" (real photo of nature or calm objects that fits this reel; describe what you see), "saved" (good photo but another mood: give its moods), "rejected" with a reason (people, faces, hands, silhouettes → people; paintings/drawings → artwork; building; text; busy). When unsure, reject. If you cannot see images, say so in the final summary and approve nothing you cannot see.',
		'4. add_backgrounds with 3–6 approved photos of one mood (library ids or refs), varied shots (wide, close, light, dark). report_progress "Added N photos".',
		task.look
			? `5. The person chose the look "${task.look}": keep it.`
			: '5. Choose the look with update_reel {look: …} for the passage mood: phrase (calm, no highlight), pop (gold glow), gold-sweep (the colour moves through each word), cinematic-word (dramatic), spotlight, karaoke, amiri-gold (classic), bold-kufi (strong), ruqaa (soft), golden-hour (sun rays, dust), night-sky (stars), rainy-window (rain, mist), first-snow, fireflies, misty-morning, old-film, clean-modern, bold-pop, ruqaa-ink. Match weather effects to the photos (rain over rain, snow over snow). Optionally patch the font (get_reel_schema lists fonts by kind), highlight colour, grain, vignette, effects.particles, a recorded audio.bed (waves, rain-light, birds…) or a subtle audio.reverb (mix 0.15–0.3). Dark photos suit light text; bright busy photos need effects.darken or vignette. For short ayahs you may show the meaning under the Arabic (translation.show true). No boxes behind words. report_progress with your choice.',
		task.taste?.length ? `   The person's taste, learned from their own edits (follow it unless it clearly does not fit): ${task.taste.join('; ')}.` : '',
		'6. render_stills and look at the frames: text readable over the photo, nothing cut off. Fix with update_reel if needed (effects.darken, vignette, a smaller sizePct).',
		'7. finish_start with a short summary of what you chose. Do NOT export: the person reviews the reel first. Then call wait_for_start again.'
	]
		.filter(Boolean)
		.join('\n');
}

// ───────────── tools ─────────────

const RANGE = {
	surah: { type: 'integer', minimum: 1, maximum: 114 },
	from: { type: 'integer', minimum: 1, description: 'First ayah' },
	to: { type: 'integer', minimum: 1, description: 'Last ayah (inclusive)' }
};
const RECITER = { type: 'string', description: `EveryAyah folder, default ${DEFAULT_RECITER} (Al-Hussary). Known: ${Object.keys(RECITER_NAMES).join(', ')}` };
const ID = { type: 'string', description: 'Project id (from create_reel or list_reels)' };

export const TOOLS = [
	{
		name: 'get_ayahs',
		description: 'Display words (QPC Hafs mushaf, what the reel shows) and English translation of an ayah range. Use it to pick a meaningful 15–30 s passage.',
		inputSchema: { type: 'object', properties: { ...RANGE, translation: { type: 'string', description: 'AlQuranCloud edition, default en.sahih' } }, required: ['surah', 'from', 'to'] },
		run: (/** @type {any} */ a) => getAyahs(a)
	},
	{
		name: 'plan_clips',
		description: 'Measures the real recitation (silence-trimmed) and splits an ayah range into clips of at most max_seconds at ayah boundaries. Use it to find 15–30 s reels in a longer passage.',
		inputSchema: { type: 'object', properties: { ...RANGE, reciter: RECITER, max_seconds: { type: 'number', description: 'Default 30' } }, required: ['surah', 'from', 'to'] },
		run: async (/** @type {any} */ a) => {
			const reciter = a.reciter ?? DEFAULT_RECITER;
			const maxSeconds = Math.min(180, Math.max(8, a.max_seconds ?? 30));
			const recitation = await fetchRecitation({ ...a, reciter, gap_ms: 0 });
			const clips = planClips(recitation.timeline.map((t) => t.duration_ms), maxSeconds * 1000 - 300);
			return {
				max_seconds: maxSeconds,
				ayah_durations_s: recitation.timeline.map((t) => ({ ayah: t.ayah, s: +(t.duration_ms / 1000).toFixed(1) })),
				clips: clips.map((c) => ({
					surah: a.surah,
					from: recitation.timeline[c.first].ayah,
					to: recitation.timeline[c.last].ayah,
					reciter,
					duration_s: +(c.durationMs / 1000).toFixed(1),
					over_limit: c.durationMs > maxSeconds * 1000
				}))
			};
		}
	},
	{
		name: 'check_timings',
		description: 'Validated word timings for a range (quran-align, Zipformer fallback). create_reel does this itself; call it only to diagnose a failing range.',
		inputSchema: { type: 'object', properties: { ...RANGE, reciter: RECITER }, required: ['surah', 'from', 'to'] },
		run: (/** @type {any} */ a) => getWordTimings({ ...a, reciter: a.reciter ?? DEFAULT_RECITER })
	},
	{
		name: 'search_backgrounds',
		description:
			'Searches portrait photos (Openverse, CC0/public domain, no key). Returns ONE numbered contact sheet image plus the list: each photo has a ref ("s3-5"). Photos rejected before are already left out; photos already in the library are marked. LOOK at the sheet, then give EVERY photo you looked at a verdict with review_backgrounds.',
		inputSchema: {
			type: 'object',
			properties: {
				query: { type: 'string', description: 'Mood in plain words: misty forest, rain window, autumn road, night sky, calm sea, desert dunes, old lamp…' },
				per_page: { type: 'integer', description: 'Default 8 (one 4×2 sheet)' }
			},
			required: ['query']
		},
		run: async (/** @type {any} */ a) => {
			const result = await call('/api/photos/search?sheet=1', { method: 'POST', json: { query: a.query, per_page: a.per_page ?? 8 } });
			const { sheet, ...rest } = result;
			return {
				...rest,
				items: rest.items.map((/** @type {any} */ i) => ({ ref: i.ref, number: i.number, status: i.status, size: `${i.width}×${i.height}`, tags: i.tags })),
				next: 'Look at the sheet (numbers are top-left). Call review_backgrounds with a verdict for every number.',
				images: sheet ? [sheet] : []
			};
		}
	},
	{
		name: 'review_backgrounds',
		description:
			'Records your verdict for photos you looked at (search refs like "s3-5", or library ids). verdict: "approved" (good for this reel), "saved" (good photo, but another mood: give its moods), "rejected" (reason: people, artwork, building, text, busy, animal, low-quality, off-topic). Approved/saved photos are downloaded into the library under a name made from your description. Review every photo you looked at, also the ones you reject: rejected photos never come back.',
		inputSchema: {
			type: 'object',
			properties: {
				photos: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							ref: { type: 'string', description: 'Search ref ("s3-5") or library id' },
							verdict: { type: 'string', enum: ['approved', 'saved', 'rejected'] },
							reason: { type: 'string', description: 'For rejected: people | artwork | building | text | busy | animal | low-quality | off-topic' },
							description: { type: 'string', description: 'What you see, in English, 5–15 words: "storm clouds over green hills and a dirt road". Required for approved/saved.' },
							moods: { type: 'array', items: { type: 'string' }, description: 'mercy, hope, paradise, warning, night, hereafter, creation, calm' },
							tags: { type: 'array', items: { type: 'string' } },
							shot: { type: 'string', enum: ['wide', 'close'] }
						},
						required: ['ref', 'verdict']
					}
				}
			},
			required: ['photos']
		},
		run: async (/** @type {any} */ a) => {
			const photos = a.photos.map((/** @type {any} */ p) => (String(p.ref).startsWith('s') ? p : { ...p, id: p.ref, ref: undefined }));
			return call('/api/photos/review', { method: 'POST', json: { photos, by: 'agent' } });
		}
	},
	{
		name: 'library_photos',
		description: 'Photos already in the local library for some moods (approved or saved, least used first), as one contact sheet labelled L1, L2… with their ids and descriptions. Check these before searching the web.',
		inputSchema: { type: 'object', properties: { moods: { type: 'array', items: { type: 'string' } }, limit: { type: 'integer', description: 'Default 8' } }, required: ['moods'] },
		run: async (/** @type {any} */ a) => {
			const { sheet, ...rest } = await call(`/api/photos/library?sheet=1&limit=${a.limit ?? 8}&moods=${encodeURIComponent(a.moods.join(','))}`);
			return { ...rest, images: sheet ? [sheet] : [] };
		}
	},
	{
		name: 'get_reel_schema',
		description: 'The reel.json format (JSON Schema) plus the allowed fonts, looks, highlight styles, motions, grades, audio beds, reverbs and particles. Read it before update_reel.',
		inputSchema: { type: 'object', properties: {} },
		run: async () => ({
			schema: JSON.parse(await readFile(join(APP_DIR, 'shared', 'reel.schema.json'), 'utf8')),
			fonts: FONTS.map((f) => ({ family: f.family, kind: f.kind, waqf_marks: f.marks, colour_font: Boolean(f.color) })),
			looks: Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.label])),
			highlight_styles: HIGHLIGHT_STYLES,
			motions: MOTIONS,
			grades: GRADES,
			audio_beds: AUDIO_BEDS,
			reverbs: Object.fromEntries(Object.entries(REVERBS).map(([k, v]) => [k, v.label])),
			particles: Object.fromEntries(Object.entries(PARTICLES).map(([k, v]) => [k, v.label]))
		})
	},
	{
		name: 'create_reel',
		description:
			'The first cut: downloads the real recitation (EveryAyah, silence-trimmed, -14 LUFS), validates word timings, splits ayahs into short screens, cuts the backgrounds on screen changes and writes projects/<id>/reel.json with a look. Returns the project id and the editor URL. Aim for 15–30 s.',
		inputSchema: {
			type: 'object',
			properties: {
				...RANGE,
				reciter: RECITER,
				look: { type: 'string', enum: Object.keys(LOOKS), description: 'Default pop' },
				backgrounds: { type: 'array', items: { type: 'string' }, description: 'Still images (absolute paths or URLs), nature/objects only, no people. 3–6 for a 20 s reel.' },
				title: { type: 'string' },
				id: { type: 'string', description: 'Optional project id (lowercase, digits, dashes)' },
				max_chars_per_screen: { type: 'integer', description: 'Screen width in base letters (default from the look, 28; 0 = one ayah per screen)' },
				overrides: { type: 'object', description: 'Partial reel deep-merged after the look (see get_reel_schema)' }
			},
			required: ['surah', 'from', 'to']
		},
		run: async (/** @type {any} */ a) => {
			const { job } = await call('/api/projects', { method: 'POST', json: a });
			const done = await waitJob(job.id, 240);
			if (done.status !== 'done') throw new Error(done.error ?? `create job ${done.status}`);
			const { reel } = await call(`/api/projects/${done.result.id}`);
			return {
				id: done.result.id,
				editor_url: `${BASE}/?project=${done.result.id}`,
				check: done.result.check,
				timing_providers: done.result.timing_providers,
				duration_s: reel.durationMs / 1000,
				screens: summarize(reel).screens,
				backgrounds: reel.backgrounds,
				next: 'render_stills to look at a few frames, adjust with update_reel, then render_reel and validate_reel.'
			};
		}
	},
	{
		name: 'wait_for_start',
		description:
			'Waits (about 50 s) for the person to press Start in the browser mushaf. Returns a task (a reel already built: recitation, timings, screens) with steps to finish it: pick and review photos, choose the look, check frames, then finish_start. Returns {task: null} when nothing came: call it again. After "run the app", keep calling it.',
		inputSchema: { type: 'object', properties: {} },
		run: async () => {
			const { task } = await call('/api/agent/next?wait=50');
			if (!task) return { task: null, next: 'Nothing yet. Call wait_for_start again.' };
			return { task, steps: taskSteps(task) };
		}
	},
	{
		name: 'report_progress',
		description: 'Shows a short step message in the browser while you work on a Start task (e.g. "Reviewing 8 rain photos").',
		inputSchema: { type: 'object', properties: { task_id: { type: 'string' }, message: { type: 'string' } }, required: ['task_id', 'message'] },
		run: (/** @type {any} */ a) => call(`/api/agent/tasks/${encodeURIComponent(a.task_id)}/progress`, { method: 'POST', json: { message: a.message } })
	},
	{
		name: 'finish_start',
		description: 'Ends a Start task: the browser opens the reel in the editor for the person to review. Give a one-paragraph summary of your choices (photos, font, highlight, effects).',
		inputSchema: { type: 'object', properties: { task_id: { type: 'string' }, summary: { type: 'string' } }, required: ['task_id', 'summary'] },
		run: async (/** @type {any} */ a) => ({ ...(await call(`/api/agent/tasks/${encodeURIComponent(a.task_id)}/done`, { method: 'POST', json: { summary: a.summary } })), next: 'Call wait_for_start again for the next Start.' })
	},
	{
		name: 'fail_start',
		description: 'Gives up a Start task with the reason (the reel stays saved; the person finishes it by hand).',
		inputSchema: { type: 'object', properties: { task_id: { type: 'string' }, reason: { type: 'string' } }, required: ['task_id', 'reason'] },
		run: (/** @type {any} */ a) => call(`/api/agent/tasks/${encodeURIComponent(a.task_id)}/fail`, { method: 'POST', json: { reason: a.reason } })
	},
	{
		name: 'add_backgrounds',
		description: 'Puts library photos into a reel (library ids like "img-…", or refs of search photos you approved with review_backgrounds); they are cut on screen changes and named after their description. replace=true drops the current ones. Use 3–6 photos of one mood.',
		inputSchema: {
			type: 'object',
			properties: { id: ID, photos: { type: 'array', items: { type: 'string' } }, replace: { type: 'boolean' } },
			required: ['id', 'photos']
		},
		run: async (/** @type {any} */ a) => {
			const result = await call(`/api/projects/${a.id}/photos`, { method: 'POST', json: { photos: a.photos, replace: a.replace } });
			return { id: a.id, added: result.added, photos: result.photos, check: result.check, backgrounds: result.reel.backgrounds };
		}
	},
	{
		name: 'list_reels',
		description: 'Projects on disk, newest first.',
		inputSchema: { type: 'object', properties: {} },
		run: () => call('/api/projects')
	},
	{
		name: 'get_reel',
		description: 'Reads a reel. By default screens are summarised as text; full=true returns every word timing.',
		inputSchema: { type: 'object', properties: { id: ID, full: { type: 'boolean' } }, required: ['id'] },
		run: async (/** @type {any} */ a) => {
			const { reel, check } = await call(`/api/projects/${a.id}`);
			return { id: a.id, check, reel: a.full ? reel : summarize(reel) };
		}
	},
	{
		name: 'update_reel',
		description:
			'Changes a reel: `look` applies a look first, then `patch` is deep-merged (objects merge, arrays replace). Examples: {"text":{"font":"QC Amiri Quran","sizePct":6.2}}, {"highlight":{"style":"spotlight"}}, {"effects":{"grain":0.2,"vignette":0.5}}, {"frame":{"enabled":true}}, {"audio":{"bed":{"type":"waves","volume":0.05},"reverb":{"type":"mosque","mix":0.2}}}, {"effects":{"particles":{"type":"snow","amount":0.4},"rays":{"amount":0.4}}}, {"translation":{"show":true}}. An open editor shows the change at once and keeps the edits of the person.',
		inputSchema: { type: 'object', properties: { id: ID, look: { type: 'string', enum: Object.keys(LOOKS) }, patch: { type: 'object' } }, required: ['id'] },
		run: async (/** @type {any} */ a) => {
			const saved = await call(`/api/projects/${a.id}`, { method: 'PATCH', json: { look: a.look, patch: a.patch } });
			return { id: a.id, check: saved.check, reel: summarize(saved.reel) };
		}
	},
	{
		name: 'render_stills',
		description: 'Renders single frames exactly as the export will (same renderer) and returns them as images. Default: the middle of each of the first screens. Look at them before exporting.',
		inputSchema: { type: 'object', properties: { id: ID, times_ms: { type: 'array', items: { type: 'number' } } }, required: ['id'] },
		run: async (/** @type {any} */ a) => {
			let times = a.times_ms;
			if (!times?.length) {
				const { reel } = await call(`/api/projects/${a.id}`);
				times = reel.screens.slice(0, 4).map((/** @type {any} */ s) => {
					const w = s.words[Math.floor(s.words.length / 2)];
					return Math.round((w.startMs + w.endMs) / 2);
				});
			}
			const { paths } = await call(`/api/projects/${a.id}/stills`, { method: 'POST', json: { times } });
			return { frames: paths.map((p, i) => ({ ms: times[i], path: p })), images: await Promise.all(paths.map(async (/** @type {string} */ p) => (await readFile(p)).toString('base64'))) };
		}
	},
	{
		name: 'render_reel',
		description: 'Exports projects/<id>/out/reel.mp4 (1080×1920, H.264 + AAC) plus cover.jpg and caption.txt. About 1.7× real time. Waits up to wait_seconds (default 240), then returns the job state; call again with job_id to keep waiting.',
		inputSchema: { type: 'object', properties: { id: ID, job_id: { type: 'string' }, wait_seconds: { type: 'number' } }, required: ['id'] },
		run: async (/** @type {any} */ a) => {
			const jobId = a.job_id ?? (await call(`/api/projects/${a.id}/render`, { method: 'POST' })).job.id;
			const job = await waitJob(jobId, a.wait_seconds ?? 240);
			return { job_id: jobId, status: job.status, progress: job.progress, result: job.result, error: job.error, next: job.status === 'done' ? 'validate_reel' : undefined };
		}
	},
	{
		name: 'validate_reel',
		description: 'Checks the exported MP4 (size, duration, streams, loudness) and returns one frame per screen labelled with the word that must be highlighted. Look at every frame: the label must match what you see, and the text must be readable.',
		inputSchema: { type: 'object', properties: { id: ID, max_frames: { type: 'integer' } }, required: ['id'] },
		run: (/** @type {any} */ a) => validateExport(a.id, { maxFrames: a.max_frames })
	}
];

const INSTRUCTIONS = readFileSafe(join(APP_DIR, 'docs', 'agent-workflow.md')) ??
	'Quran Reels: get_ayahs → plan_clips → create_reel → render_stills → update_reel → render_reel → validate_reel.';

/** @param {string} path */
function readFileSafe(path) {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		return null;
	}
}

// ───────────── stdio JSON-RPC ─────────────

/** @param {Record<string, unknown>} message */
function send(message) {
	process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
}

/** @param {string} line */
async function handleLine(line) {
	if (!line.trim()) return;
	let message;
	try {
		message = JSON.parse(line);
	} catch {
		return send({ id: null, error: { code: -32700, message: 'Parse error' } });
	}
	if (message.id === undefined || message.id === null) return;
	const { id, method, params = {} } = message;
	if (method === 'initialize') {
		const requested = params.protocolVersion;
		return send({
			id,
			result: {
				protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
				capabilities: { tools: {} },
				serverInfo: { name: 'quran-reels', version: '0.1.0' },
				instructions: INSTRUCTIONS
			}
		});
	}
	if (method === 'ping') return send({ id, result: {} });
	if (method === 'tools/list') return send({ id, result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
	if (method === 'tools/call') {
		const tool = TOOLS.find((t) => t.name === params.name);
		if (!tool) return send({ id, error: { code: -32602, message: `Unknown tool: ${params.name}` } });
		try {
			const result = /** @type {Record<string, any>} */ (await tool.run(params.arguments ?? {}));
			const { images = [], ...rest } = result ?? {};
			return send({
				id,
				result: {
					content: [
						{ type: 'text', text: JSON.stringify(rest, null, 2) },
						...images.map((/** @type {string} */ data) => ({ type: 'image', data, mimeType: 'image/jpeg' }))
					]
				}
			});
		} catch (error) {
			return send({ id, result: { content: [{ type: 'text', text: String(/** @type {Error} */ (error).message ?? error) }], isError: true } });
		}
	}
	send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
}

// Run as a stdio MCP server only when started directly (mcp/cli.mjs imports TOOLS instead).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	createInterface({ input: process.stdin }).on('line', (line) => void handleLine(line));
	console.error(`[quran-reels-mcp] ready; app=${BASE} cache=${CACHE_DIR}`);
}
