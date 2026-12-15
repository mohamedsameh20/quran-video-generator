// Reel projects on disk (projects/<id>/reel.json + media/ + out/) and the agent's first cut:
// ayah range → recitation + validated timings → screens → backgrounds → reel.json.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { applyLook, checkReel, DEFAULT_RECITER, defaultReel, deepMerge, LOOKS, normalizeReel, planShots } from '../shared/reel.js';
import { buildSegmentation, shiftWordTimings } from './lib.mjs';
import {
	APP_DIR,
	appSurahWords,
	fetchRecitation,
	getAyahs,
	getWordTimings,
	RECITER_NAMES,
	resolveSource,
	run,
	writeJsonAtomic
} from './pipeline.mjs';

export const PROJECTS_DIR = process.env.QR_PROJECTS ?? join(APP_DIR, 'projects');
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/** @param {string} id */
function assertId(id) {
	if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(id)) throw new Error(`Invalid project id "${id}"`);
}

/** @param {string} id @returns {string} Project folder. */
export function projectDir(id) {
	assertId(id);
	return join(PROJECTS_DIR, id);
}

/** @returns {Array<{ id: string; title: string; durationMs: number; modified: number; hasVideo: boolean }>} */
export function listProjects() {
	if (!existsSync(PROJECTS_DIR)) return [];
	return readdirSync(PROJECTS_DIR, { withFileTypes: true })
		.filter((d) => d.isDirectory() && existsSync(join(PROJECTS_DIR, d.name, 'reel.json')))
		.map((d) => {
			const path = join(PROJECTS_DIR, d.name, 'reel.json');
			let title = d.name;
			let durationMs = 0;
			try {
				const reel = JSON.parse(readFileSync(path, 'utf8'));
				title = reel.title ?? title;
				durationMs = reel.durationMs ?? 0;
			} catch {
				/* unreadable reel: still listed */
			}
			return {
				id: d.name,
				title,
				durationMs,
				modified: statSync(path).mtimeMs,
				hasVideo: existsSync(join(PROJECTS_DIR, d.name, 'out', 'reel.mp4'))
			};
		})
		.sort((a, b) => b.modified - a.modified);
}

/** @param {string} id @returns {Promise<Record<string, any>>} Normalized reel. */
export async function loadReel(id) {
	const path = join(projectDir(id), 'reel.json');
	if (!existsSync(path)) throw new Error(`No project "${id}"`);
	return normalizeReel(JSON.parse(await readFile(path, 'utf8')));
}

/**
 * Saves a reel (normalized) and returns it with its check.
 * @param {string} id Project id.
 * @param {Record<string, any>} reel Reel.
 */
export async function saveReel(id, reel) {
	const normalized = normalizeReel(reel);
	await writeJsonAtomic(join(projectDir(id), 'reel.json'), normalized);
	return { reel: normalized, check: checkReel(normalized) };
}

/**
 * Copies a media file (local path or URL) into the project's media folder.
 * @param {string} id Project id.
 * @param {string} source Path or URL.
 * @param {string} name Base name to use (without extension).
 * @returns {Promise<string>} Project-relative path (`media/<file>`).
 */
export async function importMedia(id, source, name) {
	const local = await resolveSource(source);
	const ext = extname(local).toLowerCase() || '.bin';
	const file = `${name}${ext}`;
	await mkdir(join(projectDir(id), 'media'), { recursive: true });
	await copyFile(local, join(projectDir(id), 'media', file));
	return `media/${file}`;
}

/**
 * How much an image must be enlarged to cover a frame (object-fit: cover); above ~1.25 it looks soft.
 * @param {string} path Image file.
 * @param {number} width Frame width.
 * @param {number} height Frame height.
 * @returns {Promise<number>} Scale factor (≤ 1 means no enlargement).
 */
export async function coverUpscale(path, width, height) {
	const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path]);
	const [w, h] = stdout.toString().trim().split(',').map(Number);
	return w > 0 && h > 0 ? Math.max(width / w, height / h) : Infinity;
}

/**
 * Turns QuranCaption segmentation (screens with relative word times) into reel screens with
 * absolute times.
 * @param {{ segments: Array<Record<string, any>> }} segmentation Output of buildSegmentation.
 * @param {(ayah: number) => string[]} displayWords Mushaf words of an ayah.
 * @returns {Array<Record<string, any>>} Screens.
 */
export function segmentationToScreens(segmentation, displayWords) {
	return segmentation.segments.map((segment) => {
		const startMs = Math.round(segment.time_from * 1000);
		const words = segment.words.map((/** @type {[string, number, number]} */ [loc, s, e]) => {
			const [, ayah, word] = loc.split(':').map(Number);
			return {
				text: displayWords(ayah)[word - 1],
				ayah,
				word,
				startMs: startMs + Math.round(s * 1000),
				endMs: startMs + Math.round(e * 1000)
			};
		});
		const last = words[words.length - 1];
		return {
			startMs,
			endMs: Math.round(segment.time_to * 1000),
			ayah: last.ayah,
			endsAyah: last.word === displayWords(last.ayah).length,
			words
		};
	});
}

/**
 * Adds background images to a reel (imported into media/) and cuts them again on screen changes.
 * @param {string} id Project id.
 * @param {Array<string | { path: string; name: string }>} sources Paths or URLs of still images,
 *   or library files with a descriptive name (the project copy is media/bg-<name>.<ext>).
 * @param {{ replace?: boolean }} [options] replace: drop the reel's current backgrounds.
 * @returns {Promise<{ reel: Record<string, any>; check: ReturnType<typeof checkReel>; added: string[] }>}
 */
export async function addBackgrounds(id, sources, options = {}) {
	const reel = await loadReel(id);
	const dir = projectDir(id);
	/** @type {string[]} */
	const kept = options.replace ? [] : [...new Set((reel.backgrounds ?? []).map((/** @type {any} */ b) => b.src))];
	const added = [];
	const warnings = [];
	for (const entry of sources) {
		const source = typeof entry === 'string' ? entry : entry.path;
		const ext = extname(source.split('?')[0]).toLowerCase();
		if (ext && !IMAGE_EXT.has(ext)) throw new Error(`Only still images are supported as backgrounds for now: ${basename(source)}`);
		const name = typeof entry === 'string' ? `bg-${Date.now().toString(36)}-${added.length + 1}` : `bg-${entry.name}`;
		const src = kept.includes(`media/${name}${ext}`) ? `media/${name}${ext}` : await importMedia(id, source, name);
		added.push(src);
		const upscale = await coverUpscale(join(dir, src), 1080, 1920);
		if (upscale > 1.25) warnings.push(`${src} is small: stretched ${upscale.toFixed(1)}× to fill the frame, it will look soft.`);
	}
	reel.backgrounds = planShots(reel.screens, reel.durationMs, [...new Set([...kept, ...added])], {
		seed: (reel.source?.surah ?? 1) * 1000 + (reel.source?.from ?? 1),
		minShotMs: reel.split?.minShotMs
	});
	const saved = await saveReel(id, reel);
	saved.check.warnings.push(...warnings);
	return { ...saved, added };
}

/**
 * The agent's first cut: builds a complete project from an ayah range.
 * @param {{ surah: number; from: number; to: number; reciter?: string; backgrounds?: string[]; look?: string; title?: string; id?: string; max_chars_per_screen?: number; overrides?: Record<string, any>; moods?: string[] }} args Arguments.
 * @returns {Promise<{ id: string; reel: Record<string, any>; check: ReturnType<typeof checkReel>; timing_providers: unknown[] }>} New project.
 */
export async function createReel(args) {
	const reciter = args.reciter ?? DEFAULT_RECITER;
	const lookName = args.look ?? 'pop';
	if (!LOOKS[lookName]) throw new Error(`Unknown look "${lookName}"`);
	const recitation = await fetchRecitation({ ...args, reciter, gap_ms: 0 });
	const timings = await getWordTimings({ ...args, reciter });
	if (!timings.all_valid) {
		const failed = timings.ayahs.filter((a) => !a.valid).map((a) => ({ ayah: a.ayah, attempts: a.attempts }));
		throw new Error(`Word timings failed validation: ${JSON.stringify(failed)}`);
	}
	const words = appSurahWords(args.surah);
	const lookSplit = { ...defaultReel().split, .../** @type {any} */ (LOOKS[lookName]).split };
	const maxChars = args.max_chars_per_screen ?? lookSplit.maxChars;
	const segmentation = buildSegmentation(
		args.surah,
		timings.ayahs.map((ayah, i) => ({
			ayah: ayah.ayah,
			offsetMs: recitation.timeline[i].offset_ms,
			durationMs: recitation.timeline[i].duration_ms,
			words: shiftWordTimings(ayah.words, recitation.timeline[i].trim_start_ms ?? 0, recitation.timeline[i].duration_ms),
			texts: words[ayah.ayah]
		})),
		{ maxChars }
	);
	const screens = segmentationToScreens(segmentation, (ayah) => words[ayah]);

	const info = await getAyahs({ surah: args.surah, from: args.from, to: args.to }).catch(() => null);
	const surahName = info?.surah_name ?? `Surah ${args.surah}`;
	const reciterName = RECITER_NAMES[reciter] ?? reciter;
	const id =
		args.id ??
		`${args.surah}-${args.from}-${args.to}-${reciter.split('_')[0].toLowerCase()}-${Date.now().toString(36)}`;
	assertId(id);
	const dir = projectDir(id);
	await mkdir(join(dir, 'media'), { recursive: true });
	await copyFile(recitation.audio_path, join(dir, 'media', 'recitation.wav'));

	const bgPaths = [];
	/** @type {string[]} */
	const warnings = [];
	for (const [i, source] of (args.backgrounds ?? []).entries()) {
		const ext = extname(source.split('?')[0]).toLowerCase();
		if (ext && !IMAGE_EXT.has(ext)) throw new Error(`Only still images are supported as backgrounds for now: ${basename(source)}`);
		const src = await importMedia(id, source, `bg-${i + 1}`);
		bgPaths.push(src);
		const upscale = await coverUpscale(join(dir, src), 1080, 1920);
		if (upscale > 1.25)
			warnings.push(`${src} (${basename(source.split('?')[0])}) is small: stretched ${upscale.toFixed(1)}× to fill the frame, it will look soft. Pick a larger image.`);
	}

	let reel = deepMerge(defaultReel(), {
		title: args.title ?? `${surahName} ${args.surah}:${args.from === args.to ? args.from : `${args.from}-${args.to}`} · ${reciterName}`,
		durationMs: recitation.total_ms,
		source: {
			surah: args.surah,
			from: args.from,
			to: args.to,
			reciter,
			reciterName,
			surahName,
			surahNameArabic: info?.surah_name_arabic ?? null,
			translations: info?.ayahs.map((a) => ({ ayah: a.ayah, text: a.translation })) ?? [],
			translationName: info?.translation_name ?? null,
			loudness: recitation.loudness,
			moods: args.moods ?? []
		},
		audio: { src: 'media/recitation.wav' },
		labels: {
			reciter: { text: reciterName },
			surah: { text: info?.surah_name_arabic ?? '' }
		}
	});
	// Look first (no screens yet, so it does not re-split), then the screens split for it.
	reel = applyLook(reel, lookName);
	reel.split = { ...lookSplit, maxChars };
	reel.screens = screens;
	reel.backgrounds = planShots(screens, recitation.total_ms, bgPaths, {
		seed: args.surah * 1000 + args.from,
		minShotMs: lookSplit.minShotMs
	});
	if (args.overrides) reel = deepMerge(reel, args.overrides);
	const saved = await saveReel(id, reel);
	saved.check.warnings.push(...warnings);
	return {
		id,
		...saved,
		timing_providers: timings.ayahs.map((a) => ({ ayah: a.ayah, provider: a.provider, max_span_ms: a.validation?.maxSpanMs }))
	};
}
