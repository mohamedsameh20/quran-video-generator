// Content pipeline ported from QuranCaption's MCP server (mcp/server.mjs): mushaf text, EveryAyah
// recitation (silence trim, -14 LUFS), validated word timings (quran-align, optional Zipformer)
// and nature background search. Comments below the header are still the original French ones.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	contentHash,
	mentionsPeople,
	planSilenceTrim,
	quranAlignToWords,
	slicePcmWithFades,
	splitMushafWords,
	trimPausesInLongWords,
	validateWordTimings,
	wavHeader
} from './lib.mjs';

export const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const QURAN_DIR = join(APP_DIR, 'assets', 'quran');
const LEGACY_CACHE = join(homedir(), '.local', 'share', 'com.qurancaption', 'agent-cache');
/** Download/recitation/timing cache, shared with QuranCaption's agent cache when it exists. */
export const CACHE_DIR =
	process.env.QR_CACHE ??
	(existsSync(LEGACY_CACHE) ? LEGACY_CACHE : join(homedir(), '.local', 'share', 'quran-reels', 'cache'));
export const SAMPLE_RATE = 44100;
const DEFAULT_LOUDNESS_LUFS = -14;
const FIRST_AYAH_LEAD_MS = 150;
const AYAH_LEAD_MS = 300;
const AYAH_TRAIL_MS = 500;
const LAST_AYAH_TRAIL_MS = 1000;
const QURAN_ALIGN_URL =
	'https://github.com/cpfair/quran-align/releases/download/release-2016-11-24/quran-align-data-2016-11-24.zip';
const QURAN_ALIGN_SHA256 = '5eeb045d8a7895208c94d2d7ec243567f8f550728835411527c4ffa1e789c9b7';
const QURAN_ALIGN_ALIASES = { Husary_128kbps: { file: 'Husary_64kbps', offsetMs: 26 } };
export const REPO_DIR = process.env.QC_REPO ?? join(APP_DIR, '..', 'QuranCaption');

/** Display names of the EveryAyah reciters. @type {Record<string, string>} */
export const RECITER_NAMES = {
	Husary_64kbps: 'Mahmoud Khalil Al-Hussary',
	Husary_128kbps: 'Mahmoud Khalil Al-Hussary',
	Alafasy_128kbps: 'Mishary Alafasy',
	'Abdurrahmaan_As-Sudais_192kbps': 'Abdulrahman As-Sudais',
	'Abu_Bakr_Ash-Shaatree_128kbps': 'Abu Bakr Ash-Shatri',
	Abdul_Basit_Murattal_64kbps: 'Abdulbasit Abdussamad',
	Abdul_Basit_Mujawwad_128kbps: 'Abdulbasit Abdussamad',
	Minshawy_Murattal_128kbps: 'Muhammad Siddiq Al-Minshawi',
	Minshawy_Mujawwad_192kbps: 'Muhammad Siddiq Al-Minshawi',
	'Saood_ash-Shuraym_128kbps': 'Saud Ash-Shuraim',
	Hani_Rifai_192kbps: 'Hani Ar-Rifai'
};


/**
 * Lance une commande et collecte sa sortie.
 * @param {string} command Exécutable.
 * @param {string[]} args Arguments.
 * @returns {Promise<{ stdout: Buffer; stderr: string }>} Sorties ; rejette si le code de sortie est non nul.
 */
export function run(command, args) {
	return new Promise((resolvePromise, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		/** @type {Buffer[]} */
		const out = [];
		let err = '';
		child.stdout.on('data', (chunk) => out.push(chunk));
		child.stderr.on('data', (chunk) => (err = (err + chunk).slice(-8000)));
		child.on('error', reject);
		child.on('close', (code) => {
			if (code === 0) resolvePromise({ stdout: Buffer.concat(out), stderr: err });
			else
				reject(new Error(`${basename(command)} exited with ${code}: ${err.trim().slice(-1500)}`));
		});
	});
}

let tmpCounter = 0;

/**
 * Écrit un JSON de façon atomique (fichier temporaire puis renommage).
 * @param {string} path Chemin final.
 * @param {unknown} value Valeur à écrire.
 * @returns {Promise<void>}
 */
export async function writeJsonAtomic(path, value) {
	await mkdir(dirname(path), { recursive: true });
	// Nom unique par écriture : deux écritures concurrentes ne partagent pas le même fichier temporaire.
	const tmp = `${path}.${process.pid}.${++tmpCounter}.tmp`;
	await writeFile(tmp, JSON.stringify(value, null, 2));
	await rename(tmp, path);
}

/**
 * Lit un JSON, ou renvoie `fallback` si le fichier n'existe pas.
 * @template T
 * @param {string} path Chemin du fichier.
 * @param {T} fallback Valeur par défaut.
 * @returns {T} Contenu parsé.
 */
export function readJson(path, fallback) {
	return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
}

/**
 * Hash SHA-256 d'un fichier.
 * @param {string} path Chemin du fichier.
 * @returns {Promise<string>} Hash hexadécimal.
 */
async function fileSha256(path) {
	return createHash('sha256')
		.update(await readFile(path))
		.digest('hex');
}

/**
 * Télécharge une URL une seule fois dans le cache (clé = hash de l'URL).
 * @param {string} url URL à télécharger.
 * @param {Record<string, string>} headers En-têtes HTTP éventuels.
 * @returns {Promise<{ path: string; sha256: string }>} Fichier local et hash de son contenu.
 */
export async function cachedDownload(url, headers = {}) {
	const ext = extname(new URL(url).pathname).toLowerCase() || '.bin';
	const path = join(CACHE_DIR, 'http', `${contentHash(url).slice(0, 32)}${ext}`);
	if (!existsSync(path)) {
		const init = { headers: { 'user-agent': 'quran-reels/0.1 (local tool)', ...headers } };
		let response = await fetch(url, init);
		// Rate limits (Wikimedia, Pixabay): wait as asked, twice at most.
		for (let attempt = 1; response.status === 429 && attempt <= 2; attempt++) {
			const wait = Math.min(10, Number(response.headers.get('retry-after')) || 2 * attempt);
			await new Promise((r) => setTimeout(r, wait * 1000));
			response = await fetch(url, init);
		}
		if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
		await mkdir(dirname(path), { recursive: true });
		const tmp = `${path}.${process.pid}.tmp`;
		await writeFile(tmp, Buffer.from(await response.arrayBuffer()));
		await rename(tmp, path);
	}
	return { path, sha256: await fileSha256(path) };
}

/**
 * Résout une source locale ou distante en chemin local.
 * @param {string} source Chemin absolu ou URL http(s).
 * @returns {Promise<string>} Chemin local.
 */
export async function resolveSource(source) {
	if (/^https?:\/\//.test(source)) return (await cachedDownload(source)).path;
	const path = resolve(source);
	if (!existsSync(path)) throw new Error(`File not found: ${path}`);
	return path;
}

/**
 * Formate un numéro sur trois chiffres (nommage EveryAyah).
 * @param {number} value Numéro de sourate ou de verset.
 * @returns {string} Numéro complété.
 */
const pad3 = (value) => String(value).padStart(3, '0');

/**
 * Vérifie une plage de versets et renvoie la liste des numéros.
 * @param {{ surah: number; from: number; to: number }} args Plage demandée.
 * @returns {number[]} Numéros de versets.
 */
export function ayahRange({ surah, from, to }) {
	if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new Error('surah must be 1-114');
	const verses = appSurahWords(surah);
	if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || !verses[to]) {
		throw new Error(`Invalid ayah range ${from}-${to} for surah ${surah}`);
	}
	return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/** @type {Map<number, Record<string, string[]>>} */
const surahWordsCache = new Map();

/**
 * Mots affichés par l'application (texte QPC Hafs de `static/quran/<sourate>.json`).
 * @param {number} surah Numéro de sourate.
 * @returns {Record<string, string[]>} Mots par numéro de verset.
 */
export function appSurahWords(surah) {
	if (!surahWordsCache.has(surah)) {
		/** @type {Record<string, { w: Array<{ c: string }> }>} */
		const data = JSON.parse(
			readFileSync(join(QURAN_DIR, `${surah}.json`), 'utf8')
		);
		surahWordsCache.set(
			surah,
			Object.fromEntries(
				Object.entries(data).map(([ayah, verse]) => [ayah, verse.w.map((w) => w.c)])
			)
		);
	}
	return /** @type {Record<string, string[]>} */ (surahWordsCache.get(surah));
}

// ───────────────────────────── outils : texte et audio ─────────────────────────────

/**
 * Texte affiché (QPC Hafs de l'application), Uthmani Tanzil et traduction d'une plage de versets.
 * @param {{ surah: number; from: number; to: number; translation?: string }} args Arguments de l'outil.
 * @returns {Promise<Record<string, unknown>>} Versets et contrôle du nombre de mots.
 */
export async function getAyahs(args) {
	const ayahs = ayahRange(args);
	const translation = args.translation ?? 'en.sahih';
	const url = `https://api.alquran.cloud/v1/surah/${args.surah}/editions/quran-uthmani,${translation}?offset=${args.from - 1}&limit=${ayahs.length}`;
	const data = JSON.parse(await readFile((await cachedDownload(url)).path, 'utf8'));
	if (data.code !== 200) throw new Error(`AlQuranCloud error: ${data.status}`);
	const [uthmani, translated] = data.data;
	const words = appSurahWords(args.surah);
	return {
		surah: args.surah,
		surah_name: uthmani.englishName,
		surah_name_arabic: uthmani.name,
		translation_name: translated?.edition?.englishName ?? null,
		display_text_source: 'QPC Hafs (assets/quran)',
		ayahs: ayahs.map((ayah, index) => {
			const tanzil = uthmani.ayahs[index].text;
			const display = words[ayah];
			return {
				ayah,
				display_words: display,
				word_count: display.length,
				tanzil_uthmani: tanzil,
				tanzil_word_count_matches: splitMushafWords(tanzil).length === display.length,
				translation: translated?.ayahs[index]?.text ?? null
			};
		})
	};
}

/**
 * Mesure la sonie intégrée d'un fichier audio (EBU R128).
 * @param {string} path Fichier audio.
 * @returns {Promise<number | null>} Sonie en LUFS, ou `null` si elle n'est pas mesurable.
 */
export async function measureLoudness(path) {
	const { stderr } = await run('ffmpeg', [
		'-hide_banner',
		'-nostats',
		'-i',
		path,
		'-map',
		'0:a:0',
		'-af',
		'loudnorm=print_format=json',
		'-f',
		'null',
		'-'
	]);
	const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(stderr)?.[0];
	const value = json ? Number(JSON.parse(json).input_i) : NaN;
	return Number.isFinite(value) ? value : null;
}

/**
 * Amène une piste WAV à la sonie visée (gain constant, puis limiteur sans décalage pour garder
 * les crêtes sous -1,5 dBFS) : les réels et Shorts sont jugés à côté de vidéos à environ -14 LUFS.
 * @param {string} path Piste WAV, remplacée sur place.
 * @param {number} targetLufs Sonie visée.
 * @returns {Promise<{ input_lufs: number; gain_db: number; target_lufs: number } | null>} Réglage appliqué.
 */
async function normalizeLoudness(path, targetLufs) {
	const input = await measureLoudness(path);
	if (input === null) return null;
	const gainDb = Math.round((targetLufs - input) * 100) / 100;
	const tmp = `${path}.${process.pid}.${++tmpCounter}.tmp.wav`;
	await run('ffmpeg', [
		'-v',
		'error',
		'-y',
		'-i',
		path,
		'-af',
		`volume=${gainDb}dB,alimiter=limit=${(10 ** (-1.5 / 20)).toFixed(4)}:attack=5:release=50:level=false:latency=true`,
		'-ar',
		String(SAMPLE_RATE),
		'-ac',
		'1',
		'-c:a',
		'pcm_s16le',
		tmp
	]);
	await rename(tmp, path);
	return { input_lufs: input, gain_db: gainDb, target_lufs: targetLufs };
}

/**
 * Télécharge l'audio EveryAyah verset par verset et le concatène en une piste WAV exacte. Par
 * défaut, coupe le silence aux bords de chaque verset (garde une courte respiration) et amène la
 * piste à -14 LUFS ; `trim_start_ms` dit combien chaque verset a perdu au début.
 * @param {{ reciter?: string; surah: number; from: number; to: number; gap_ms?: number; trim_silence?: boolean; loudness_lufs?: number }} args Arguments de l'outil.
 * @returns {Promise<{ recitation_id: string; reciter: string; audio_path: string; total_ms: number; loudness: Record<string, number> | null; timeline: Array<{ ayah: number; offset_ms: number; duration_ms: number; trim_start_ms: number; source_duration_ms: number; source_path: string; url: string; sha256: string }> }>} Piste et chronologie.
 */
export async function fetchRecitation(args) {
	const reciter = args.reciter ?? 'Husary_128kbps';
	const gapMs = Math.max(0, Math.round(args.gap_ms ?? 0));
	const trimSilence = args.trim_silence ?? true;
	const loudness = args.loudness_lufs ?? DEFAULT_LOUDNESS_LUFS;
	const ayahs = ayahRange(args);
	const sources = [];
	for (const ayah of ayahs) {
		const url = `https://everyayah.com/data/${reciter}/${pad3(args.surah)}${pad3(ayah)}.mp3`;
		sources.push({ ayah, url, ...(await cachedDownload(url)) });
	}
	const key = contentHash({
		reciter,
		surah: args.surah,
		gapMs,
		trimSilence,
		loudness,
		v: 2,
		sources: sources.map((s) => s.sha256)
	});
	const metaPath = join(CACHE_DIR, 'recitations', `${key.slice(0, 24)}.json`);
	const cached = readJson(metaPath, null);
	if (cached && existsSync(cached.audio_path)) return cached;

	const gap = Buffer.alloc(Math.round((gapMs / 1000) * SAMPLE_RATE) * 2);
	const toMs = (/** @type {number} */ count) => Math.round((count / SAMPLE_RATE) * 1000);
	/** @type {Buffer[]} */
	const chunks = [];
	const timeline = [];
	let samples = 0;
	for (const [index, source] of sources.entries()) {
		if (index > 0 && gap.length) {
			chunks.push(gap);
			samples += gap.length / 2;
		}
		const { stdout } = await run('ffmpeg', [
			'-v',
			'error',
			'-i',
			source.path,
			'-f',
			's16le',
			'-ac',
			'1',
			'-ar',
			String(SAMPLE_RATE),
			'-'
		]);
		// Copie alignée : le Buffer d'un processus enfant peut commencer à un octet impair.
		const pcm = new Int16Array(
			stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~1))
		);
		const range = trimSilence
			? planSilenceTrim(pcm, SAMPLE_RATE, {
					keepLeadMs: index === 0 ? FIRST_AYAH_LEAD_MS : AYAH_LEAD_MS,
					keepTrailMs: index === sources.length - 1 ? LAST_AYAH_TRAIL_MS : AYAH_TRAIL_MS
				})
			: { start: 0, end: pcm.length };
		const kept = slicePcmWithFades(pcm, range, Math.round(SAMPLE_RATE * 0.02));
		timeline.push({
			ayah: source.ayah,
			offset_ms: toMs(samples),
			duration_ms: toMs(kept.length),
			trim_start_ms: toMs(range.start),
			source_duration_ms: toMs(pcm.length),
			source_path: source.path,
			url: source.url,
			sha256: source.sha256
		});
		chunks.push(Buffer.from(kept.buffer, kept.byteOffset, kept.byteLength));
		samples += kept.length;
	}
	const audioPath = metaPath.replace(/\.json$/, '.wav');
	const data = Buffer.concat(chunks);
	await mkdir(dirname(audioPath), { recursive: true });
	await writeFile(audioPath, Buffer.concat([wavHeader(data.length, SAMPLE_RATE, 1), data]));
	const result = {
		recitation_id: key.slice(0, 24),
		reciter,
		audio_path: audioPath,
		total_ms: toMs(samples),
		loudness: loudness ? await normalizeLoudness(audioPath, loudness) : null,
		timeline
	};
	await writeJsonAtomic(metaPath, result);
	return result;
}

// ───────────────────────────── outils : timings mot à mot ─────────────────────────────

/** @type {Map<string, Array<{ surah: number; ayah: number; segments: number[][] }>>} */
const quranAlignCache = new Map();

/**
 * Charge (et télécharge au besoin) les timings quran-align d'un récitateur EveryAyah.
 * @param {string} reciter Dossier EveryAyah.
 * @returns {Promise<{ rows: Array<{ surah: number; ayah: number; segments: number[][] }>; offsetMs: number; file: string } | null>} Données, ou null si le récitateur n'est pas couvert.
 */
export async function loadQuranAlign(reciter) {
	const alias = QURAN_ALIGN_ALIASES[reciter] ?? { file: reciter, offsetMs: 0 };
	const dir = join(CACHE_DIR, 'quran-align');
	const jsonPath = join(dir, `${alias.file}.json`);
	if (!existsSync(jsonPath)) {
		const zip = await cachedDownload(QURAN_ALIGN_URL);
		if (zip.sha256 !== QURAN_ALIGN_SHA256) throw new Error('quran-align archive checksum mismatch');
		await mkdir(dir, { recursive: true });
		const listing = (await run('unzip', ['-Z1', zip.path])).stdout.toString();
		if (!listing.split('\n').includes(`${alias.file}.json`)) return null;
		await run('unzip', ['-o', '-q', zip.path, `${alias.file}.json`, 'LICENSE', '-d', dir]);
	}
	if (!quranAlignCache.has(alias.file)) {
		// The As-Sudais file starts with the aligner's crash log; its data follows on its own line.
		const raw = await readFile(jsonPath, 'utf8');
		quranAlignCache.set(alias.file, JSON.parse(raw.slice(Math.max(0, raw.search(/^\[/m)))));
	}
	return {
		rows: quranAlignCache.get(alias.file) ?? [],
		offsetMs: alias.offsetMs,
		file: alias.file
	};
}

/**
 * Validated quran-align timings of one ayah. A word far longer than the others is refused, except
 * when the recording explains it: a pause counted as part of the word is cut off, and a long word
 * in an ayah without repeated words is a real elongation. When the reciter repeats a phrase, the
 * aligner puts the repetition inside one word: those ayahs stay refused.
 * @param {{ segments: number[][]; stats?: { insertions?: number } }} row quran-align row.
 * @param {number} wordCount Displayed words.
 * @param {number} offsetMs Offset of the timing file.
 * @param {import('./lib.mjs').WordTimingRules} rules Validation rules.
 * @param {string} audioPath The ayah's recording (read only when a word looks too long).
 */
async function quranAlignTimings(row, wordCount, offsetMs, rules, audioPath) {
	let timings = quranAlignToWords(row.segments, wordCount, offsetMs);
	let validation = validateWordTimings(timings, rules);
	const relaxed = { ...rules, maxMedianRatio: Infinity };
	if (validation.ok || !validateWordTimings(timings, relaxed).ok) return { timings, validation };
	const rate = 8000;
	const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', audioPath, '-f', 's16le', '-ac', '1', '-ar', String(rate), '-']);
	const pcm = new Int16Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~1)));
	timings = trimPausesInLongWords(timings, pcm, rate);
	const repeats = (row.stats?.insertions ?? 0) > 0;
	validation = validateWordTimings(timings, repeats ? rules : relaxed);
	if (!validation.ok && repeats) validation.errors.push('the reciter repeats part of this ayah');
	return { timings, validation };
}

/**
 * Timings via l'aligneur Zipformer embarqué dans l'application (CPU, ONNX).
 * @param {string} audioPath Fichier audio du verset.
 * @param {number} surah Numéro de sourate.
 * @param {number} ayah Numéro de verset.
 * @param {number} wordCount Nombre de mots affichés.
 * @returns {Promise<(import('./lib.mjs').WordTiming | null)[]>} Timing de chaque mot.
 */
async function zipformerTimings(audioPath, surah, ayah, wordCount) {
	const python = process.env.QC_WORD_TIMING_PYTHON;
	if (!python)
		throw new Error(
			'QC_WORD_TIMING_PYTHON is not set (python with src-tauri/python/word_timing_requirements.txt)'
		);
	const script = join(REPO_DIR, 'src-tauri', 'python', 'local_word_timing_segmenter.py');
	const { stdout } = await run(python, [script, audioPath]);
	const lines = stdout.toString().trim().split('\n');
	const payload = JSON.parse(lines[lines.length - 1]);
	if (!Array.isArray(payload.segments))
		throw new Error(payload.error ?? 'Zipformer aligner returned no segments');
	/** @type {(import('./lib.mjs').WordTiming | null)[]} */
	const words = Array.from({ length: wordCount }, () => null);
	for (const segment of payload.segments) {
		for (const raw of segment.words ?? []) {
			const [location, start, end] = Array.isArray(raw) ? raw : [raw.location, raw.start, raw.end];
			const [s, a, w] = String(location).split(':').map(Number);
			if (s !== surah || a !== ayah || !(w >= 1 && w <= wordCount)) continue;
			words[w - 1] = {
				startMs: Math.round((segment.time_from + start) * 1000),
				endMs: Math.round((segment.time_from + end) * 1000)
			};
		}
	}
	return words;
}

/**
 * Timings mot à mot validés pour une plage de versets (quran-align puis aligneur Zipformer).
 * @param {{ reciter?: string; surah: number; from: number; to: number; provider?: 'auto' | 'quran-align' | 'zipformer' }} args Arguments de l'outil.
 * @returns {Promise<{ reciter: string; surah: number; all_valid: boolean; ayahs: Array<Record<string, any>> }>} Timings et validation par verset.
 */
export async function getWordTimings(args) {
	const reciter = args.reciter ?? 'Husary_128kbps';
	const provider = args.provider ?? 'auto';
	const recitation = await fetchRecitation({ ...args, reciter, gap_ms: 0 });
	const words = appSurahWords(args.surah);
	const cachePath = join(
		CACHE_DIR,
		'timings',
		`${contentHash({ recitation: recitation.recitation_id, provider, v: 1 }).slice(0, 24)}.json`
	);
	const cached = readJson(cachePath, null);
	if (cached) return cached;

	const quranAlign = provider === 'zipformer' ? null : await loadQuranAlign(reciter);
	const ayahs = [];
	for (const entry of recitation.timeline) {
		const display = words[entry.ayah];
		// Timings relatifs au fichier d'origine, avant la coupe des silences.
		const sourceDurationMs = entry.source_duration_ms ?? entry.duration_ms;
		const rules = { expectedCount: display.length, durationMs: sourceDurationMs };
		const attempts = [];
		/** @type {Record<string, any> | null} */
		let accepted = null;
		const row = quranAlign?.rows.find((r) => r.surah === args.surah && r.ayah === entry.ayah);
		if (provider !== 'zipformer') {
			if (row && quranAlign && Array.isArray(row.segments)) {
				const { timings, validation } = await quranAlignTimings(row, display.length, quranAlign.offsetMs, rules, entry.source_path);
				attempts.push({ provider: `quran-align:${quranAlign.file}`, ...validation });
				if (validation.ok)
					accepted = { provider: `quran-align:${quranAlign.file}`, timings, validation };
			} else {
				attempts.push({
					provider: 'quran-align',
					ok: false,
					errors: [quranAlign ? 'no quran-align timing for this ayah' : 'reciter not covered by quran-align']
				});
			}
		}
		if (!accepted && provider !== 'quran-align') {
			try {
				const timings = await zipformerTimings(
					entry.source_path,
					args.surah,
					entry.ayah,
					display.length
				);
				const validation = validateWordTimings(timings, rules);
				attempts.push({ provider: 'zipformer', ...validation });
				if (validation.ok) accepted = { provider: 'zipformer', timings, validation };
			} catch (error) {
				attempts.push({
					provider: 'zipformer',
					ok: false,
					errors: [String(/** @type {Error} */ (error).message)]
				});
			}
		}
		ayahs.push({
			ayah: entry.ayah,
			duration_ms: sourceDurationMs,
			valid: Boolean(accepted),
			provider: accepted?.provider ?? null,
			validation: accepted?.validation ?? null,
			attempts,
			words: accepted
				? accepted.timings.map(
						(
							/** @type {import('./lib.mjs').WordTiming} */ timing,
							/** @type {number} */ index
						) => ({
							index: index + 1,
							text: display[index],
							start_ms: timing.startMs,
							end_ms: timing.endMs
						})
					)
				: []
		});
	}
	const result = { reciter, surah: args.surah, all_valid: ayahs.every((a) => a.valid), ayahs };
	if (result.all_valid) await writeJsonAtomic(cachePath, result);
	return result;
}

// ───────────────────────────── outils : fonds ─────────────────────────────

/**
 * Wikimedia's own 330 px thumbnail (a standard width; others are refused) of a Commons file (Openverse cannot render those).
 * @param {string} url upload.wikimedia.org file URL.
 * @returns {string | null} Thumbnail URL, or null for other hosts.
 */
export function wikimediaThumb(url) {
	const m = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/.exec(url);
	return m ? `https://upload.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${m[3]}/330px-${m[3]}` : null;
}

/**
 * Searches nature/object backgrounds (Openverse without a key, else Pexels or Pixabay) and drops
 * results whose title or tags mention people.
 * @param {{ query: string; orientation?: 'portrait' | 'landscape'; kind?: 'photo' | 'video'; source?: 'openverse' | 'pexels' | 'pixabay'; per_page?: number }} args Arguments de l'outil.
 * @returns {Promise<{ source: string; items: Array<Record<string, unknown>> }>} Résultats filtrés.
 */
export async function searchBackgrounds(args) {
	const kind = args.kind ?? 'photo';
	const orientation = args.orientation ?? 'portrait';
	const perPage = Math.min(Math.max(args.per_page ?? 10, 3), 40);
	// Stock sites: steer to nature so results do not drift to people (Openverse uses args.query).
	const query = /nature|landscape|forest|sea|ocean|mountain|sky|desert|river|cloud/i.test(
		args.query
	)
		? args.query
		: `${args.query} nature`;
	const source =
		args.source ??
		(process.env.PEXELS_API_KEY ? 'pexels' : process.env.PIXABAY_API_KEY ? 'pixabay' : 'openverse');
	/** @type {Array<Record<string, any>>} */
	let items = [];
	if (source === 'openverse') {
		// Openverse (openly licensed images, no API key). CC0 and public domain only: no
		// attribution needed in the reel or its caption. Objects (lamp, window) are allowed, so
		// the query is sent as written.
		if (kind === 'video') throw new Error('Openverse has no videos; search photos');
		const params = new URLSearchParams({
			q: args.query,
			license: 'cc0,pdm',
			aspect_ratio: orientation === 'portrait' ? 'tall' : 'wide',
			size: 'large',
			mature: 'false',
			// Rawpixel and StockSnap URLs serve reduced files (~1000–1440 px) whatever size the
			// metadata gives; the WordPress photo directory and Wikimedia serve real sizes.
			excluded_source: 'rawpixel,stocksnap',
			page_size: String(Math.min(perPage * 2, 40))
		});
		const response = await fetch(`https://api.openverse.org/v1/images/?${params}`, {
			headers: { 'user-agent': 'quran-reels/0.1 (local tool)' }
		});
		if (!response.ok) throw new Error(`Openverse error ${response.status}`);
		const data = await response.json();
		items = data.results
			.filter((/** @type {any} */ r) => (orientation !== 'portrait' || r.height >= r.width * 1.2) && Math.max(r.width, r.height) >= 1600)
			.map((/** @type {any} */ r) => ({
				id: `openverse-${r.id}`,
				download_url: r.url,
				width: r.width,
				height: r.height,
				preview: wikimediaThumb(r.url) ?? r.thumbnail,
				page_url: r.foreign_landing_url,
				author: r.creator ?? null,
				license: `${r.license}${r.license_version ? ` ${r.license_version}` : ''}`,
				provider: r.source,
				description: [r.title, ...(r.tags ?? []).map((/** @type {any} */ t) => t.name)].filter(Boolean).join(', ')
			}))
			// WordPress photo directory first (full size, no rate limit), Wikimedia after.
			.sort((a, b) => Number(a.provider === 'wikimedia') - Number(b.provider === 'wikimedia'))
			.slice(0, perPage);
	} else if (source === 'pexels') {
		const key = process.env.PEXELS_API_KEY;
		if (!key) throw new Error('PEXELS_API_KEY is not set');
		const endpoint =
			kind === 'video'
				? 'https://api.pexels.com/videos/search'
				: 'https://api.pexels.com/v1/search';
		const response = await fetch(
			`${endpoint}?${new URLSearchParams({ query, orientation, per_page: String(perPage) })}`,
			{ headers: { Authorization: key } }
		);
		if (!response.ok) throw new Error(`Pexels error ${response.status}`);
		const data = await response.json();
		items =
			kind === 'video'
				? data.videos.map((/** @type {any} */ v) => {
						const files = v.video_files.filter(
							(/** @type {any} */ f) => f.width && f.height && f.file_type === 'video/mp4'
						);
						const best = files.sort(
							(/** @type {any} */ a, /** @type {any} */ b) =>
								Math.abs(a.height - 1920) - Math.abs(b.height - 1920)
						)[0];
						return {
							id: `pexels-video-${v.id}`,
							download_url: best?.link,
							width: best?.width,
							height: best?.height,
							duration_s: v.duration,
							preview: v.image,
							page_url: v.url,
							author: v.user?.name,
							description: v.url
						};
					})
				: data.photos.map((/** @type {any} */ p) => ({
						id: `pexels-photo-${p.id}`,
						download_url: p.src.original,
						width: p.width,
						height: p.height,
						preview: p.src.medium,
						page_url: p.url,
						author: p.photographer,
						description: p.alt ?? ''
					}));
	} else {
		const key = process.env.PIXABAY_API_KEY;
		if (!key) throw new Error('PIXABAY_API_KEY is not set (or set PEXELS_API_KEY)');
		const params = new URLSearchParams({
			key,
			q: query,
			category: 'nature',
			safesearch: 'true',
			per_page: String(perPage)
		});
		if (kind === 'photo') {
			params.set('image_type', 'photo');
			params.set('orientation', orientation === 'portrait' ? 'vertical' : 'horizontal');
		}
		const response = await fetch(
			`https://pixabay.com/api/${kind === 'video' ? 'videos/' : ''}?${params}`
		);
		if (!response.ok) throw new Error(`Pixabay error ${response.status}`);
		const data = await response.json();
		items = data.hits.map((/** @type {any} */ h) =>
			kind === 'video'
				? {
						id: `pixabay-video-${h.id}`,
						download_url: h.videos.large?.url || h.videos.medium.url,
						width: h.videos.large?.width || h.videos.medium.width,
						height: h.videos.large?.height || h.videos.medium.height,
						duration_s: h.duration,
						preview: h.videos.medium.thumbnail,
						page_url: h.pageURL,
						author: h.user,
						description: h.tags
					}
				: {
						id: `pixabay-photo-${h.id}`,
						download_url: h.largeImageURL,
						width: h.imageWidth,
						height: h.imageHeight,
						preview: h.webformatURL,
						page_url: h.pageURL,
						author: h.user,
						description: h.tags
					}
		);
		if (kind === 'video' && orientation === 'portrait')
			items = items.filter((item) => item.height >= item.width);
	}
	return {
		source,
		license_note:
			source === 'openverse'
				? 'CC0 / public domain only: free to use, no attribution needed.'
				: `${source} content license: free to use, credit appreciated; do not redistribute unmodified.`,
		items: items.filter(
			(item) => item.download_url && !mentionsPeople(String(item.description ?? ''))
		)
	};
}
