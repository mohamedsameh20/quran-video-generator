// The Madinah mushaf for the ayah picker: page layout (assets/mushaf/layout.json, 15 lines per
// page), QPC v2 glyphs (one font per page draws the printed page exactly), surah and juz index,
// offline passage text + translation, and a quick recitation length estimate.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DIR, loadQuranAlign, REPO_DIR } from './pipeline.mjs';

const MUSHAF_DIR = join(APP_DIR, 'assets', 'mushaf');
const QURAN_DIR = join(APP_DIR, 'assets', 'quran');
export const PAGE_COUNT = 604;

/** Folders that may hold QPC2_p001…p604.woff2 (own copy first, then QuranCaption's). */
export const MUSHAF_FONT_DIRS = [join(MUSHAF_DIR, 'fonts'), join(REPO_DIR, 'static', 'QPC2', 'fonts')];

/** @type {ReturnType<typeof build> | null} */
let data = null;

function build() {
	/** @type {Record<string, string>} */
	const glyphs = JSON.parse(readFileSync(join(MUSHAF_DIR, 'qpc-v2.json'), 'utf8'));
	/** @type {{ pages: Record<string, Array<Array<string | number>>> }} */
	const layout = JSON.parse(readFileSync(join(MUSHAF_DIR, 'layout.json'), 'utf8'));
	/** @type {{ juz: string[]; hizb: string[] }} */
	const divisions = JSON.parse(readFileSync(join(MUSHAF_DIR, 'divisions.json'), 'utf8'));
	/** @type {Array<{ id: number; name: string; arabic: string; translation: string; revelationPlace: string; totalAyah: number }>} */
	const surahs = JSON.parse(readFileSync(join(QURAN_DIR, 'surahs.json'), 'utf8'));

	// Glyph words per ayah (the last one is the ayah-number rosette).
	/** @type {Map<string, number>} */
	const wordCount = new Map();
	for (const key of Object.keys(glyphs)) {
		const [s, a, w] = key.split(':');
		const verse = `${s}:${a}`;
		wordCount.set(verse, Math.max(wordCount.get(verse) ?? 0, Number(w)));
	}

	/** @param {string} key "s:a:w" @returns {string | null} Next word in mushaf order. */
	const next = (key) => {
		const [s, a, w] = key.split(':').map(Number);
		if (w < (wordCount.get(`${s}:${a}`) ?? 0)) return `${s}:${a}:${w + 1}`;
		if (a < surahs[s - 1].totalAyah) return `${s}:${a + 1}:1`;
		return s < 114 ? `${s + 1}:1:1` : null;
	};

	/** @type {Map<string, number>} verse → page of its first word */
	const versePage = new Map();
	/** @type {Map<number, Array<Record<string, any>>>} */
	const pages = new Map();
	for (let page = 1; page <= PAGE_COUNT; page++) {
		const lines = [];
		for (const [line, first, last] of layout.pages[page]) {
			if (first === 'surah') {
				const surah = surahs[Number(last) - 1];
				lines.push({ line, type: 'surah', surah: surah.id, name: surah.name, arabic: surah.arabic });
				continue;
			}
			if (first === 'basmala') {
				lines.push({ line, type: 'basmala' });
				continue;
			}
			const words = [];
			for (let key = /** @type {string | null} */ (String(first)); key; key = key === last ? null : next(key)) {
				const [s, a, w] = key.split(':').map(Number);
				const verse = `${s}:${a}`;
				if (!versePage.has(verse)) versePage.set(verse, page);
				words.push({ s, a, w, code: glyphs[key], end: w === wordCount.get(verse) });
			}
			lines.push({ line, type: 'text', words });
		}
		pages.set(page, lines);
	}

	const pageOf = (/** @type {string} */ verse) => versePage.get(verse) ?? 1;
	const juzStarts = divisions.juz.map((verse, i) => ({ juz: i + 1, verse, page: pageOf(verse) }));
	const hizbStarts = divisions.hizb.map((verse, i) => ({ hizb: i + 1, verse, page: pageOf(verse) }));
	/** @param {number} page */
	const juzOfPage = (page) => juzStarts.filter((j) => j.page <= page).at(-1)?.juz ?? 1;
	/** @param {number} page */
	const hizbOfPage = (page) => hizbStarts.filter((h) => h.page <= page).at(-1)?.hizb ?? 1;

	return { surahs, pages, pageOf, juzStarts, juzOfPage, hizbOfPage, wordCount };
}

function load() {
	data ??= build();
	return data;
}

/** Surah list with start pages, juz starts. */
export function mushafIndex() {
	const { surahs, pageOf, juzStarts } = load();
	return {
		pages: PAGE_COUNT,
		surahs: surahs.map((s) => ({ ...s, page: pageOf(`${s.id}:1`) })),
		juz: juzStarts
	};
}

/**
 * One mushaf page: 15 lines of glyph words (draw them with the page font), surah headers, basmala.
 * @param {number} page Page number (1–604).
 */
export function mushafPage(page) {
	if (!Number.isInteger(page) || page < 1 || page > PAGE_COUNT) throw Object.assign(new Error('page must be 1-604'), { status: 400 });
	const { pages, juzOfPage, hizbOfPage, surahs } = load();
	const lines = /** @type {Array<Record<string, any>>} */ (pages.get(page));
	const surahIds = [...new Set(lines.flatMap((l) => (l.type === 'text' ? l.words.map((/** @type {any} */ w) => w.s) : l.type === 'surah' ? [l.surah] : [])))];
	return {
		page,
		font: `QPC2_p${String(page).padStart(3, '0')}`,
		juz: juzOfPage(page),
		hizb: hizbOfPage(page),
		surahs: surahIds.map((id) => ({ id, name: surahs[id - 1].name, arabic: surahs[id - 1].arabic })),
		lines
	};
}

/** @type {Map<number, Record<string, { w: Array<{ c: string }>; a: { g: string } }>>} */
const surahFiles = new Map();

/** @param {number} surah */
function surahFile(surah) {
	if (!surahFiles.has(surah)) surahFiles.set(surah, JSON.parse(readFileSync(join(QURAN_DIR, `${surah}.json`), 'utf8')));
	return /** @type {Record<string, { w: Array<{ c: string }>; a: { g: string } }>} */ (surahFiles.get(surah));
}

/**
 * Checks a range inside one surah.
 * @param {{ surah: number; from: number; to: number }} range
 */
function assertRange({ surah, from, to }) {
	const info = load().surahs[surah - 1];
	if (!info || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > info.totalAyah)
		throw Object.assign(new Error(`Invalid range ${surah}:${from}-${to}`), { status: 400 });
	return info;
}

/**
 * Offline text and English translation (Saheeh International) of an ayah range.
 * @param {{ surah: number; from: number; to: number }} range
 */
export function passage(range) {
	const info = assertRange(range);
	const file = surahFile(range.surah);
	const ayahs = [];
	for (let a = range.from; a <= range.to; a++) ayahs.push({ ayah: a, text: file[a].w.map((w) => w.c).join(' '), translation: file[a].a.g });
	return { surah: info, page: load().pageOf(`${range.surah}:${range.from}`), ayahs };
}

const FIRST_LEAD_MS = 150;
const LEAD_MS = 300;
const TRAIL_MS = 500;
const LAST_TRAIL_MS = 1000;

/**
 * Recitation length per ayah without downloading the audio: quran-align word segments of the
 * reciter (the same silence trim as fetchRecitation adds back its leads and trails), else a
 * letters-per-second guess.
 * @param {{ surah: number; from: number; to: number; reciter: string }} args
 * @returns {Promise<{ source: string; ayahs: Array<{ ayah: number; ms: number }>; totalMs: number }>}
 */
export async function estimateDurations(args) {
	assertRange(args);
	const align = await loadQuranAlign(args.reciter).catch(() => null);
	const file = surahFile(args.surah);
	const ayahs = [];
	let measured = 0;
	for (let a = args.from; a <= args.to; a++) {
		const lead = a === args.from ? FIRST_LEAD_MS : LEAD_MS;
		const trail = a === args.to ? LAST_TRAIL_MS : TRAIL_MS;
		const row = align?.rows.find((r) => r.surah === args.surah && r.ayah === a);
		const segs = row?.segments ?? [];
		if (segs.length) {
			measured++;
			ayahs.push({ ayah: a, ms: Math.round(segs[segs.length - 1][3] - segs[0][2] + lead + trail) });
		} else {
			// About 11 letters per second for murattal recitation.
			const letters = file[a].w.map((w) => w.c).join('').replace(/[^ء-يٱ]/g, '').length;
			ayahs.push({ ayah: a, ms: Math.round((letters / 11) * 1000 + lead + trail) });
		}
	}
	return {
		source: measured === ayahs.length ? `quran-align:${align?.file}` : measured ? 'mixed' : 'letters',
		ayahs,
		totalMs: ayahs.reduce((sum, a) => sum + a.ms, 0)
	};
}

/** quran.com serves the same QPC v2 page fonts (byte-identical): p1.woff2 … p604.woff2. */
export const MUSHAF_FONT_URL = (/** @type {number} */ page) => `https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${page}.woff2`;

/**
 * Downloads a missing page font into assets/mushaf/fonts (setup does all 604 ahead of time; the
 * server calls this for a page that is opened before setup ran).
 * @param {string} name QPC2_p001.woff2 … QPC2_p604.woff2.
 * @returns {Promise<string | null>} Local path, or null if the name is not a page font.
 */
export async function fetchMushafFont(name) {
	const m = /^QPC2_p(\d{3})\.woff2$/.exec(name);
	if (!m || Number(m[1]) < 1 || Number(m[1]) > PAGE_COUNT) return null;
	const dir = MUSHAF_FONT_DIRS[0];
	const path = join(dir, name);
	if (existsSync(path)) return path;
	const res = await fetch(MUSHAF_FONT_URL(Number(m[1])), { signal: AbortSignal.timeout(20_000) });
	if (!res.ok) throw new Error(`quran.com font server answered ${res.status} for page ${Number(m[1])}`);
	mkdirSync(dir, { recursive: true });
	const tmp = `${path}.${process.pid}.tmp`;
	writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
	renameSync(tmp, path);
	return path;
}

/** Path of a QPC v2 page font (or the basmala font), or null. @param {string} name */
export function mushafFontPath(name) {
	if (name === 'QPC2BSML.ttf') return join(MUSHAF_DIR, name);
	if (!/^QPC2_p\d{3}\.woff2$/.test(name)) return null;
	for (const dir of MUSHAF_FONT_DIRS) if (existsSync(join(dir, name))) return join(dir, name);
	return null;
}
