// Image library (library/index.json + library/backgrounds/<mood>/<slug>.jpg).
//
// Every photo an agent or the person looks at gets a verdict, so nothing is judged twice:
//   approved  used (or fit to use) for its moods; the file is kept under a descriptive name
//   saved     a good photo that did not fit this reel's mood; kept for other reels
//   rejected  never shown again (reason: people, artwork, building, text, busy…); no file kept
// Photos are matched by URL, by file hash (sha256) and by a perceptual hash (dHash), so the same
// photo arriving from another URL or at another size is recognised. Start offers the library's
// least-used photos for the passage's mood before any web search; searches come back as one
// numbered contact sheet.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { APP_DIR, CACHE_DIR, cachedDownload, readJson, run, searchBackgrounds, writeJsonAtomic } from './pipeline.mjs';
import { PROJECTS_DIR } from './reels.mjs';

export const LIBRARY_DIR = process.env.QR_LIBRARY ?? join(APP_DIR, 'library');
const INDEX = join(LIBRARY_DIR, 'index.json');

/**
 * Moods a passage can have, with words that point to them (English translation) and searches
 * that find fitting nature photos. Also the library's folder names.
 */
export const MOODS = [
	{ mood: 'mercy', words: /merc|forgiv|repent|pardon|relent|turn(?:s|ed)? (?:to|back)|sins/gi, queries: ['rain on window', 'rain drops leaves', 'misty morning forest'] },
	{ mood: 'hope', words: /ease|hope|relief|light|guid|bright|dawn|morning|glad tidings|good news/gi, queries: ['sunrise over sea', 'sun rays mist forest', 'dawn clouds'] },
	{ mood: 'paradise', words: /garden|paradise|rivers?|fruit|shade|springs?|reward/gi, queries: ['green valley river', 'waterfall forest', 'flower meadow'] },
	{ mood: 'warning', words: /fire|punish|torment|hell|wrath|destroy|blast|seiz|deny|denied/gi, queries: ['storm clouds', 'lightning night sky', 'stormy sea waves'] },
	{ mood: 'night', words: /night|darkness|stars?|moon/gi, queries: ['starry night sky', 'moon clouds night', 'night desert sky'] },
	{ mood: 'hereafter', words: /day of (?:judg|resurr|recompense)|the hour|trumpet|graves?|death|die[ds]?\b|return/gi, queries: ['desert dunes', 'foggy road', 'dark clouds sunset'] },
	{ mood: 'creation', words: /heavens?|earth|mountains?|seas?\b|sky|creat|signs|rain|plants?|cattle|camels?/gi, queries: ['mountains above clouds', 'ocean waves', 'clouds sky'] },
	{ mood: 'calm', words: /patien|grat|thank|remember|heart|reassur|peace|rely|trust/gi, queries: ['calm lake reflection', 'autumn forest path', 'old lantern'] }
];
export const MOOD_NAMES = MOODS.map((m) => m.mood);
export const REJECT_REASONS = ['people', 'artwork', 'building', 'text', 'busy', 'animal', 'low-quality', 'off-topic'];

/**
 * Picks moods for a passage from its English translation, best first (at least one).
 * @param {string} text Translation of the passage.
 * @returns {Array<{ mood: string; queries: string[]; score: number }>}
 */
export function suggestMoods(text) {
	const scored = MOODS.map((m) => ({ mood: m.mood, queries: m.queries, score: (text.match(m.words) ?? []).length }))
		.filter((m) => m.score > 0)
		.sort((a, b) => b.score - a.score);
	return scored.length ? scored.slice(0, 3) : [{ mood: 'calm', queries: MOODS[7].queries, score: 0 }];
}

/**
 * @typedef {{
 *   id: string; verdict: 'approved' | 'saved' | 'rejected'; reason?: string; reason_detail?: string;
 *   description: string; slug: string; file: string | null; moods: string[]; tags: string[];
 *   license?: string; author?: string; page_url?: string; provider?: string; urls: string[]; preview?: string;
 *   width?: number; height?: number; brightness?: 'dark' | 'medium' | 'light'; luma?: number; shot?: 'wide' | 'close' | null;
 *   sha256?: string; dhash?: string; usedIn: string[]; uses: number; by: string; updated: number; needs_review?: boolean
 * }} Photo
 */

/** @type {{ version: 2; items: Record<string, Photo> } | null} */
let db = null;

/** Old index (v1: one entry per URL with approved true/false) → v2. @param {any} raw */
function migrate(raw) {
	/** @type {Record<string, Photo>} */
	const items = {};
	for (const old of Object.values(raw.items ?? {})) {
		const v = /** @type {any} */ (old);
		const id = `url-${createHash('sha256').update(v.url).digest('hex').slice(0, 12)}`;
		items[id] = {
			id,
			verdict: v.approved ? 'approved' : 'rejected',
			reason: v.approved ? undefined : 'off-topic',
			reason_detail: v.reason,
			description: '',
			slug: '',
			file: null,
			moods: (v.moods ?? []).filter((/** @type {string} */ m) => MOOD_NAMES.includes(m)),
			tags: [],
			urls: [v.url],
			preview: v.preview,
			license: v.license,
			page_url: v.page_url,
			provider: v.provider,
			usedIn: [],
			uses: 0,
			by: v.by ?? 'user',
			updated: v.updated ?? Date.now(),
			needs_review: Boolean(v.approved)
		};
	}
	return { version: /** @type {const} */ (2), items };
}

function load() {
	if (!db) {
		const raw = readJson(INDEX, { version: 2, items: {} });
		db = raw.version === 2 ? raw : migrate(raw);
	}
	return /** @type {{ version: 2; items: Record<string, Photo> }} */ (db);
}
const save = () => writeJsonAtomic(INDEX, load());
const all = () => Object.values(load().items);

// ───── facts about an image file ─────

/** @param {string} a @param {string} b Hex dHashes. */
export function hamming(a, b) {
	let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
	let n = 0;
	for (; x; x >>= 1n) n += Number(x & 1n);
	return n;
}

/**
 * Perceptual hash (dHash, 64 bits): stays the same when a photo is resized or recompressed.
 * @param {string} path
 */
export async function dhash(path) {
	const { stdout: px } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'scale=9:8:flags=area,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-']);
	let bits = '';
	for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? '1' : '0';
	return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}

/**
 * Size, brightness, hashes.
 * @param {string} path
 */
export async function imageFacts(path) {
	const { stdout: dims } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path]);
	const [width, height] = dims.toString().trim().split(',').map(Number);
	const { stdout: mean } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'scale=1:1:flags=area,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-']);
	const luma = Math.round((mean[0] / 255) * 100) / 100;
	return {
		width,
		height,
		luma,
		brightness: /** @type {'dark' | 'medium' | 'light'} */ (luma < 0.33 ? 'dark' : luma > 0.6 ? 'light' : 'medium'),
		sha256: createHash('sha256').update(await readFile(path)).digest('hex'),
		dhash: await dhash(path)
	};
}

/**
 * The library entry for a photo, by URL, exact file hash or near-identical picture.
 * @param {{ url?: string; sha256?: string; dhash?: string }} key
 */
export function findPhoto({ url, sha256, dhash: d }) {
	const items = all();
	return (
		items.find((i) => (url && i.urls.includes(url)) || (sha256 && i.sha256 === sha256)) ??
		(d ? items.find((i) => i.dhash && hamming(i.dhash, d) <= 6) : undefined)
	);
}

/** @param {string} id */
export const getPhoto = (id) => load().items[id];

/** Absolute path of a library photo's file. @param {Photo} p */
export const photoPath = (p) => (p.file ? join(LIBRARY_DIR, p.file) : null);

const FILLER = new Set(['a', 'an', 'the', 'and', 'with', 'of', 'in', 'on', 'at', 'to', 'its', 'by', 'from', 'is', 'are', 'some']);

/** English slug for a file name: the meaningful words of a description. @param {string} text */
export const slugify = (text) =>
	text
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^\x20-\x7e]/g, '')
		.split(/[^a-z0-9]+/)
		.filter((w) => w && !FILLER.has(w))
		.slice(0, 10)
		.join('-')
		.slice(0, 64)
		.replace(/-[^-]*$/, (tail, i, all) => (all.length >= 64 ? '' : tail)) || 'photo';

/** @param {string} mood @param {string} slug @param {string} ext A free file name in the mood's folder. */
function freeName(mood, slug, ext) {
	for (let n = 1; ; n++) {
		const rel = join('backgrounds', mood, `${slug}${n > 1 ? `-${n}` : ''}${ext}`);
		if (!existsSync(join(LIBRARY_DIR, rel)) && !all().some((i) => i.file === rel)) return rel;
	}
}

// ───── searching (one path for the agent and the browser) ─────

/** @type {Map<string, Array<Record<string, any>>>} recent searches, so photos can be named by ref ("s3-5") */
const searches = new Map();
let searchCounter = 0;

/**
 * Web search screened against the library: rejected photos (by URL or look-alike) are dropped,
 * photos already in the library are marked. Each result gets a ref ("s<search>-<number>").
 * @param {{ query: string; per_page?: number }} args
 */
export async function searchPhotos(args) {
	const result = await searchBackgrounds({ query: args.query, per_page: Math.min(Math.max(args.per_page ?? 8, 4), 16), kind: 'photo', orientation: 'portrait' });
	const id = `s${++searchCounter}`;
	const items = [];
	let skipped = 0;
	for (const r of result.items) {
		let preview = null;
		let d = null;
		try {
			preview = (await cachedDownload(String(r.preview || r.download_url))).path;
			d = await dhash(preview);
		} catch {
			/* no preview: kept, without a look-alike check */
		}
		const known = findPhoto({ url: String(r.download_url), dhash: d ?? undefined });
		if (known?.verdict === 'rejected') {
			skipped++;
			continue;
		}
		items.push({
			ref: `${id}-${items.length + 1}`,
			number: items.length + 1,
			status: known ? `in library (${known.verdict})` : 'new',
			library_id: known?.id ?? null,
			url: String(r.download_url),
			preview: r.preview,
			preview_path: preview,
			dhash: d,
			width: r.width,
			height: r.height,
			license: r.license,
			author: r.author,
			page_url: r.page_url,
			provider: r.provider,
			tags: String(r.description ?? '').slice(0, 200)
		});
	}
	searches.set(id, items);
	if (searches.size > 60) searches.delete(/** @type {string} */ (searches.keys().next().value));
	return { search_id: id, query: args.query, source: result.source, skipped_rejected: skipped, items };
}

/** @param {string} ref "s3-5" @returns {Record<string, any> | undefined} */
const fromRef = (ref) => {
	const [sid, n] = String(ref).split('-');
	return searches.get(sid)?.[Number(n) - 1];
};

/**
 * One numbered contact sheet (4 per row, 9:16 tiles) of local images, as a JPEG buffer.
 * @param {Array<string | null>} paths Image files (null: empty tile).
 * @param {string[]} labels Tile labels.
 */
export async function contactSheet(paths, labels) {
	const dir = join(CACHE_DIR, 'sheets', `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
	await mkdir(dir, { recursive: true });
	const font = join(APP_DIR, 'assets', 'fonts', 'ScheherazadeNew-Bold.ttf');
	const cols = 4;
	const count = Math.max(cols, Math.ceil(paths.length / cols) * cols);
	const tile = (/** @type {number} */ i) => join(dir, `t${String(i).padStart(3, '0')}.jpg`);
	try {
		// Every tile must have the same size, pixel format and colour range: any change in the
		// sequence resets ffmpeg's tile filter and the sheet loses the earlier tiles.
		/** @type {number[]} */
		const missing = [];
		let template = '';
		for (let i = 0; i < count; i++) {
			const label = (labels[i] ?? '').replace(/[':\\]/g, '');
			const draw = `scale=240:427:force_original_aspect_ratio=increase,crop=240:427,drawbox=x=0:y=0:w=${24 + label.length * 15}:h=40:color=black@0.7:t=fill,drawtext=text='${label}':fontfile=${font}:x=10:y=0:fontsize=30:fontcolor=white,format=yuvj420p`;
			const source = paths[i];
			const ok = source ? await run('ffmpeg', ['-v', 'error', '-y', '-i', source, '-vf', draw, '-frames:v', '1', '-q:v', '4', tile(i)]).then(() => true, () => false) : false;
			if (ok) template ||= tile(i);
			else missing.push(i);
		}
		// Empty (or unreadable) tiles: painted over a real tile, so they share its properties.
		for (const i of missing) {
			const colour = paths[i] ? '0x333333' : '0x1a1a1a';
			if (template) await run('ffmpeg', ['-v', 'error', '-y', '-i', template, '-vf', `drawbox=x=0:y=0:w=iw:h=ih:color=${colour}:t=fill`, '-frames:v', '1', '-q:v', '4', tile(i)]);
			else await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=240x427`, '-pix_fmt', 'yuvj420p', '-frames:v', '1', tile(i)]);
		}
		const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', join(dir, 't%03d.jpg'), '-vf', `tile=${cols}x${count / cols}:padding=6:margin=6:color=0x111111`, '-frames:v', '1', '-q:v', '4', '-f', 'mjpeg', '-']);
		return stdout;
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

// ───── verdicts ─────

/**
 * Records a verdict for every photo that was looked at. Approved and saved photos are downloaded
 * at full size into library/backgrounds/<mood>/<slug>.<ext>; rejected ones keep only their
 * hashes and reason.
 * @param {Array<{ ref?: string; url?: string; id?: string; verdict: 'approved' | 'saved' | 'rejected'; reason?: string; description?: string; slug?: string; moods?: string[]; tags?: string[]; shot?: 'wide' | 'close' }>} photos
 * @param {{ by?: string }} [context]
 */
export async function reviewPhotos(photos, context = {}) {
	const by = context.by ?? 'agent';
	const results = [];
	for (const p of photos) {
		try {
			if (!['approved', 'saved', 'rejected'].includes(p.verdict)) throw new Error('verdict must be approved, saved or rejected');
			const found = p.ref ? fromRef(p.ref) : null;
			if (p.ref && !found) throw new Error(`unknown ref ${p.ref} (search again, or pass the url)`);
			const existingById = p.id ? getPhoto(p.id) : undefined;
			const url = p.url ?? found?.url ?? existingById?.urls[0];
			if (!url && !existingById) throw new Error('give a ref, an id or a url');
			const moods = (p.moods ?? []).map((m) => String(m).toLowerCase()).filter((m) => MOOD_NAMES.includes(m));
			const tags = (p.tags ?? []).map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 12);
			const meta = {
				...(found ? { license: found.license, author: found.author, page_url: found.page_url, provider: found.provider, preview: found.preview } : {}),
				...(p.description ? { description: String(p.description).slice(0, 300) } : {}),
				...(p.shot ? { shot: p.shot } : {})
			};

			if (p.verdict === 'rejected') {
				const reason = REJECT_REASONS.includes(String(p.reason)) ? String(p.reason) : 'off-topic';
				const d = found?.dhash ?? null;
				const item = existingById ?? findPhoto({ url, dhash: d ?? undefined });
				const id = item?.id ?? `rej-${createHash('sha256').update(String(url)).digest('hex').slice(0, 12)}`;
				if (item?.file) await rm(join(LIBRARY_DIR, item.file), { force: true });
				load().items[id] = {
					...(item ?? { usedIn: [], uses: 0, tags: [], moods: [], slug: '', description: '' }),
					...meta,
					id,
					verdict: 'rejected',
					reason,
					reason_detail: p.reason && p.reason !== reason ? String(p.reason).slice(0, 200) : item?.reason_detail,
					file: null,
					urls: [...new Set([...(item?.urls ?? []), ...(url ? [url] : [])])],
					dhash: item?.dhash ?? d ?? undefined,
					tags: [...new Set([...(item?.tags ?? []), ...tags])],
					by,
					updated: Date.now()
				};
				results.push({ ref: p.ref, id, verdict: 'rejected', reason });
				continue;
			}

			// approved / saved: keep the full-size file under a descriptive name.
			const local = existingById?.file ? join(LIBRARY_DIR, existingById.file) : (await cachedDownload(String(url))).path;
			const facts = await imageFacts(local);
			const item = existingById ?? findPhoto({ url, sha256: facts.sha256, dhash: facts.dhash });
			const description = meta.description ?? item?.description ?? '';
			if (!description) throw new Error('describe the photo (what you see), so it can be found and named');
			const allMoods = [...new Set([...moods, ...(item?.moods ?? [])])];
			const id = item && !item.id.startsWith('url-') && !item.id.startsWith('rej-') ? item.id : `img-${facts.sha256.slice(0, 12)}`;
			let file = item?.file ?? null;
			if (!file || !existsSync(join(LIBRARY_DIR, file))) {
				const rel = freeName(allMoods[0] ?? 'calm', slugify(p.slug || description), extname(local).toLowerCase() || '.jpg');
				await mkdir(join(LIBRARY_DIR, 'backgrounds', allMoods[0] ?? 'calm'), { recursive: true });
				await copyFile(local, join(LIBRARY_DIR, rel));
				file = rel;
			}
			if (item && item.id !== id) delete load().items[item.id];
			load().items[id] = {
				...(item ?? { usedIn: [], uses: 0 }),
				...meta,
				id,
				// A photo used once stays approved; "saved" never downgrades an approval.
				verdict: item?.verdict === 'approved' && p.verdict === 'saved' ? 'approved' : p.verdict,
				reason: undefined,
				description,
				slug: file.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '',
				file,
				moods: allMoods,
				tags: [...new Set([...(item?.tags ?? []), ...tags])],
				urls: [...new Set([...(item?.urls ?? []), ...(url ? [url] : [])])],
				width: facts.width,
				height: facts.height,
				luma: facts.luma,
				brightness: facts.brightness,
				shot: meta.shot ?? item?.shot ?? null,
				sha256: facts.sha256,
				dhash: facts.dhash,
				usedIn: item?.usedIn ?? [],
				uses: item?.uses ?? 0,
				by,
				updated: Date.now(),
				needs_review: undefined
			};
			results.push({ ref: p.ref, id, verdict: load().items[id].verdict, file: `library/${file}` });
		} catch (error) {
			results.push({ ref: p.ref ?? p.id ?? p.url, error: String(/** @type {Error} */ (error).message ?? error) });
		}
	}
	await save();
	return results;
}

/** Projects that used a photo and still exist (deleted reels do not count). @param {Photo} p */
const liveUses = (p) => p.usedIn.filter((id) => existsSync(join(PROJECTS_DIR, id)));

/**
 * Marks library photos as used by a project (they become approved, the use count grows).
 * @param {string} project
 * @param {string[]} ids
 * @param {string[]} [moods] Moods of the reel (added to the photos).
 */
export async function markUsed(project, ids, moods = []) {
	for (const id of ids) {
		const p = getPhoto(id);
		if (!p) continue;
		p.verdict = 'approved';
		p.usedIn = [...new Set([...liveUses(p), project])];
		p.uses = p.usedIn.length;
		p.moods = [...new Set([...p.moods, ...moods.filter((m) => MOOD_NAMES.includes(m))])];
		p.updated = Date.now();
	}
	await save();
}

/**
 * Resolves photos given by library id or search ref to usable library entries (they must have
 * been reviewed as approved or saved).
 * @param {string[]} refs
 */
export function resolvePhotos(refs) {
	return refs.map((r) => {
		const found = String(r).startsWith('s') && String(r).includes('-') ? fromRef(r) : null;
		const p = found ? findPhoto({ url: found.url, dhash: found.dhash ?? undefined }) : getPhoto(r);
		if (!p) throw new Error(`${r}: not in the library yet. Review it first (review_backgrounds) with verdict approved and a description.`);
		if (p.verdict === 'rejected') throw new Error(`${r}: rejected before (${p.reason}). Pick another photo.`);
		if (!p.file) throw new Error(`${r}: no local file yet. Review it again (review_backgrounds) to download it.`);
		return p;
	});
}

/**
 * Library photos for moods: approved or saved, with a file, least used first.
 * @param {string[]} moods
 * @param {number} [limit]
 */
export function libraryFor(moods, limit = 12) {
	const rank = (/** @type {Photo} */ p) => {
		const i = Math.min(...p.moods.map((m) => moods.indexOf(m)).filter((n) => n >= 0));
		return Number.isFinite(i) ? i : 99;
	};
	const uses = (/** @type {Photo} */ p) => liveUses(p).length;
	return all()
		.filter((p) => p.file && p.verdict !== 'rejected' && (!moods.length || rank(p) < 99))
		.sort((a, b) => uses(a) - uses(b) || rank(a) - rank(b) || b.updated - a.updated)
		.slice(0, limit);
}

/** Short view of a photo for agents and the browser. @param {Photo} p */
export const photoSummary = (p) => ({
	id: p.id,
	verdict: p.verdict,
	description: p.description,
	moods: p.moods,
	tags: p.tags,
	brightness: p.brightness,
	shot: p.shot,
	size: p.width ? `${p.width}×${p.height}` : null,
	uses: liveUses(p).length,
	used_in: liveUses(p),
	file: p.file ? `library/${p.file}` : null
});

/** Counts for the status line. */
export function libraryStats() {
	const items = all();
	return {
		approved: items.filter((p) => p.verdict === 'approved').length,
		saved: items.filter((p) => p.verdict === 'saved').length,
		rejected: items.filter((p) => p.verdict === 'rejected').length,
		needs_review: items.filter((p) => p.needs_review).length
	};
}
