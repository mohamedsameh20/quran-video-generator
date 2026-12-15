// Fonctions pures du serveur MCP QuranCaption (sans I/O), testées dans tests/server/mcpLib.test.ts.
import { createHash } from 'node:crypto';

/** Marques de pause (waqf) et de hizb isolées dans le texte Tanzil : ce ne sont pas des mots. */
const WAQF_ONLY = /^[ۖ-ࣰۭ-ࣿ]+$/u;

/**
 * Découpe un texte Uthmani (Tanzil) en mots, sans les marques de pause isolées.
 * @param {string} text Texte d'un verset.
 * @returns {string[]} Mots du verset.
 */
export function splitMushafWords(text) {
	return text.split(/\s+/).filter((word) => word.length > 0 && !WAQF_ONLY.test(word));
}

/**
 * @typedef {{ startMs: number; endMs: number }} WordTiming
 */

/**
 * Convertit les segments quran-align `[mot_debut, mot_fin_exclu, debut_ms, fin_ms]` en un timing par mot.
 * Un segment couvrant plusieurs mots est réparti uniformément ; un mot absent reste `null`.
 * @param {number[][]} segments Segments quran-align d'un verset.
 * @param {number} wordCount Nombre de mots affichés du verset.
 * @param {number} offsetMs Décalage à ajouter (différence d'encodage entre fichiers audio).
 * @returns {(WordTiming | null)[]} Timing de chaque mot, relatif au début du fichier du verset.
 */
export function quranAlignToWords(segments, wordCount, offsetMs = 0) {
	/** @type {(WordTiming | null)[]} */
	const words = Array.from({ length: wordCount }, () => null);
	for (const [from, to, rawStartMs, rawEndMs] of segments) {
		// La publication 2016-11-24 contient 12 segments aux bornes inversées (ex. 9:94 mot 6) :
		// on les remet dans l'ordre, la validation vérifie ensuite la monotonie avec les voisins.
		const startMs = Math.min(rawStartMs, rawEndMs);
		const endMs = Math.max(rawStartMs, rawEndMs);
		const count = to - from;
		if (count <= 0) continue;
		const step = (endMs - startMs) / count;
		for (let k = 0; k < count; k++) {
			const index = from + k;
			if (index < 0 || index >= wordCount) continue;
			words[index] = {
				startMs: Math.round(startMs + k * step + offsetMs),
				endMs: Math.round(startMs + (k + 1) * step + offsetMs)
			};
		}
	}
	return words;
}

/**
 * Médiane d'une liste de nombres.
 * @param {number[]} values Valeurs.
 * @returns {number} Médiane, 0 si la liste est vide.
 */
function median(values) {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * @typedef {{
 *   expectedCount: number;
 *   durationMs?: number;
 *   maxSpanMs?: number;
 *   finalMaxSpanMs?: number;
 *   maxMedianRatio?: number;
 *   toleranceMs?: number;
 * }} WordTimingRules
 */

/**
 * Valide les timings mot à mot d'un verset : couverture complète, monotonie, bornes et absence
 * de mot anormalement long (hallucination ASR typique).
 * @param {(WordTiming | null)[]} words Timings relatifs au début du verset.
 * @param {WordTimingRules} rules Règles de validation.
 * @returns {{ ok: boolean; errors: string[]; maxSpanMs: number; medianSpanMs: number }} Résultat.
 */
export function validateWordTimings(words, rules) {
	const {
		expectedCount,
		durationMs,
		maxSpanMs = 6000,
		finalMaxSpanMs = 8000,
		maxMedianRatio = 4,
		toleranceMs = 10
	} = rules;
	/** @type {string[]} */
	const errors = [];
	if (words.length !== expectedCount) {
		errors.push(`expected ${expectedCount} words, got ${words.length}`);
	}
	/** @type {WordTiming | null} */
	let previous = null;
	/** @type {number[]} */
	const spans = [];
	words.forEach((word, index) => {
		if (!word) {
			errors.push(`word ${index + 1} has no timing`);
			return;
		}
		if (word.endMs < word.startMs) errors.push(`word ${index + 1} ends before it starts`);
		if (word.startMs < -toleranceMs) errors.push(`word ${index + 1} starts before the ayah`);
		if (durationMs !== undefined && word.endMs > durationMs + toleranceMs) {
			errors.push(`word ${index + 1} ends after the ayah audio (${word.endMs} > ${durationMs} ms)`);
		}
		if (previous && word.startMs < previous.endMs - toleranceMs) {
			errors.push(`word ${index + 1} overlaps the previous word (not monotonic)`);
		}
		spans.push(word.endMs - word.startMs);
		previous = word;
	});
	const medianSpanMs = median(spans);
	words.forEach((word, index) => {
		if (!word) return;
		const span = word.endMs - word.startMs;
		// Le dernier mot s'allonge légitimement à la pause de fin de verset (madd ʿāriḍ/lāzim,
		// ex. ٱلضَّآلِّينَ ≈ 5,7 s chez Alafasy) : seule une borne absolue plus large s'applique.
		const isFinal = index === words.length - 1;
		const tooLong = isFinal
			? span > finalMaxSpanMs
			: span > maxSpanMs || (medianSpanMs > 0 && span > maxMedianRatio * medianSpanMs);
		if (tooLong) {
			const ratio = medianSpanMs > 0 ? (span / medianSpanMs).toFixed(1) : '∞';
			errors.push(`word ${index + 1} spans ${(span / 1000).toFixed(2)}s (${ratio}x median)`);
		}
	});
	return { ok: errors.length === 0, errors, maxSpanMs: Math.max(0, ...spans), medianSpanMs };
}

/**
 * @typedef {{ ayah: number; offsetMs: number; durationMs: number; words: WordTiming[]; texts?: string[] }} AyahTimeline
 */

/** Diacritiques, marques coraniques et tatweel : ils n'élargissent presque pas la ligne. */
const NON_SPACING = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]|\u0640/gu;

/** Force d'une pause selon la marque de waqf qui termine le mot (mot suivant = nouvel écran). */
const WAQF_BREAK_BONUS = {
	'\u06D8': 3, // ۘ arrêt obligatoire (lāzim)
	'\u06D6': 2, // ۖ arrêt préférable (ṣila awlā)
	'\u06D7': 2, // ۗ arrêt préférable (qalā awlā)
	'\u06DA': 2, // ۚ arrêt permis (jāʾiz)
	'\u06DB': 0.5, // ۛ arrêt sur l'un des deux points (muʿānaqa)
	'\u06D9': -3 // ۙ ne pas s'arrêter (lā)
};

/** Particules après lesquelles on ne coupe pas : elles introduisent le mot suivant. */
const BIND_FORWARD = new Set(
	[
		'من',
		'عن',
		'على',
		'إلى',
		'في',
		'ما',
		'مآ',
		'لا',
		'لآ',
		'أن',
		'إن',
		'لم',
		'لن',
		'قد',
		'ٱلذين',
		'ٱلتي',
		'ٱلذي',
		'يا',
		'يآ',
		'أو',
		'بما',
		'لما',
		'مما',
		'عما',
		'كما',
		'إذا',
		'إذ',
		'لو',
		'حتى',
		'ثم',
		'قل',
		'بل',
		'و',
		'ف',
		'أم'
	].map((word) => word.normalize('NFC'))
);

/** Débuts de proposition devant lesquels une coupure se lit naturellement. */
const CLAUSE_STARTERS = new Set(['ثم', 'قل', 'إن', 'إنما', 'إذا', 'بل', 'لكن', 'ولكن']);

/**
 * Forme de base d'un mot : lettres seules, sans diacritiques ni marques coraniques.
 * @param {string} text Mot affiché.
 * @returns {string} Lettres du mot.
 */
function baseLetters(text) {
	return text.replace(NON_SPACING, '').normalize('NFC');
}

/**
 * Largeur visuelle approximative d'un mot : nombre de lettres de base, sans les signes.
 * @param {string} text Mot affiché.
 * @returns {number} Largeur en lettres.
 */
export function visualWidth(text) {
	return [...text.replace(NON_SPACING, '')].length;
}

/**
 * Découpe un verset en écrans courts. Les coupures préfèrent les marques de waqf et les vraies
 * pauses du récitateur, chaque écran tient en `maxChars` lettres de base (environ deux lignes) et
 * les écrans d'un seul mot sont évités.
 * @param {Array<{ text: string; startMs: number; endMs: number }>} words Mots du verset (timings relatifs).
 * @param {{ maxChars?: number; minWords?: number }} [options] Largeur maximale d'un écran et nombre minimal de mots.
 * @returns {Array<[number, number]>} Plages `[premier, dernier]` (indices inclusifs) de chaque écran.
 */
export function splitAyahChunks(words, options = {}) {
	const { maxChars = 42, minWords = 2 } = options;
	const n = words.length;
	if (n === 0) return [];
	const widths = words.map((word) => visualWidth(word.text));
	const prefix = [0];
	for (const width of widths) prefix.push(prefix[prefix.length - 1] + width);
	/** @param {number} i @param {number} j */
	const span = (i, j) => prefix[j + 1] - prefix[i] + (j - i);
	if (maxChars <= 0 || span(0, n - 1) <= maxChars) return [[0, n - 1]];

	/**
	 * Qualité d'une coupure après le mot `k` : marque de waqf et vraie pause d'abord, puis indices
	 * de langue quand le récitateur enchaîne (hamzat al-waṣl, particule, début de proposition).
	 */
	const breakBonus = (/** @type {number} */ k) => {
		let bonus = 0;
		for (const [mark, value] of Object.entries(WAQF_BREAK_BONUS)) {
			if (words[k].text.includes(mark)) bonus = value;
		}
		const gap = Math.max(0, words[k + 1].startMs - words[k].endMs);
		bonus += Math.min(gap, 1200) / 400;
		if (gap >= 300) return bonus;
		const current = baseLetters(words[k].text);
		const next = baseLetters(words[k + 1].text);
		// ٱ (hamzat al-waṣl) : le mot suivant se prononce lié au précédent.
		if (next.startsWith('\u0671')) bonus -= 2;
		if (BIND_FORWARD.has(current)) bonus -= 2;
		if (CLAUSE_STARTERS.has(next)) bonus += 0.8;
		else if (/^[وف]/u.test(next) && next.length > 2) bonus += 0.6;
		return bonus;
	};
	const target = maxChars * 0.7;
	/** Coût d'un écran : un écran de plus coûte 1, s'écarter de la largeur cible coûte aussi. */
	const chunkCost = (/** @type {number} */ i, /** @type {number} */ j) => {
		const width = span(i, j);
		if (j > i && width > maxChars) return Infinity;
		const imbalance = (width - target) / target;
		const tooShort = j - i + 1 < minWords ? 2 : 0;
		return 1 + 1.5 * imbalance * imbalance + tooShort;
	};

	const best = Array(n + 1).fill(Infinity);
	const from = Array(n + 1).fill(0);
	best[0] = 0;
	for (let j = 0; j < n; j++) {
		for (let i = j; i >= 0; i--) {
			const cost = chunkCost(i, j);
			if (cost === Infinity) break;
			const total = best[i] + cost - (i > 0 ? 0.8 * breakBonus(i - 1) : 0);
			if (total < best[j + 1]) {
				best[j + 1] = total;
				from[j + 1] = i;
			}
		}
	}
	/** @type {Array<[number, number]>} */
	const chunks = [];
	for (let end = n; end > 0; end = from[end]) chunks.unshift([from[end], end - 1]);
	return chunks;
}

/**
 * Construit le JSON de segmentation importable par QuranCaption (mots relatifs au début du
 * segment, locations `sourate:verset:mot` en base 1). Avec `maxChars`, chaque verset long est
 * découpé en plusieurs segments (un écran chacun) ; le changement d'écran a lieu dans la pause,
 * au plus 300 ms avant le premier mot de l'écran suivant.
 * @param {number} surah Numéro de sourate.
 * @param {AyahTimeline[]} ayahs Versets avec leur position sur la piste audio et leurs mots.
 * @param {{ maxChars?: number; minWords?: number }} [options] Découpage (`maxChars` 0 = un écran par verset).
 * @returns {{ segments: Record<string, unknown>[] }} Charge JSON de segmentation.
 */
export function buildSegmentation(surah, ayahs, options = {}) {
	/** @type {Record<string, unknown>[]} */
	const segments = [];
	for (const ayah of ayahs) {
		const chunks =
			ayah.texts && ayah.texts.length === ayah.words.length
				? splitAyahChunks(
						ayah.words.map((word, index) => ({
							...word,
							text: /** @type {string[]} */ (ayah.texts)[index]
						})),
						{ maxChars: options.maxChars ?? 0, minWords: options.minWords }
					)
				: [[0, ayah.words.length - 1]];
		// Bornes relatives au début du verset : début, changements d'écran, fin.
		const bounds = [0];
		for (let k = 1; k < chunks.length; k++) {
			const previousEnd = ayah.words[chunks[k - 1][1]].endMs;
			const nextStart = ayah.words[chunks[k][0]].startMs;
			const lead = Math.min(Math.max(0, nextStart - previousEnd) / 2, 300);
			bounds.push(Math.round(nextStart - lead));
		}
		bounds.push(ayah.durationMs);
		chunks.forEach(([first, last], k) => {
			const fromMs = bounds[k];
			segments.push({
				segment: segments.length + 1,
				time_from: (ayah.offsetMs + fromMs) / 1000,
				time_to: (ayah.offsetMs + bounds[k + 1]) / 1000,
				ref_from: `${surah}:${ayah.ayah}:${first + 1}`,
				ref_to: `${surah}:${ayah.ayah}:${last + 1}`,
				matched_text: '',
				confidence: 1,
				words: ayah.words
					.slice(first, last + 1)
					.map((word, offset) => [
						`${surah}:${ayah.ayah}:${first + offset + 1}`,
						(word.startMs - fromMs) / 1000,
						(word.endMs - fromMs) / 1000
					])
			});
		});
	}
	return { segments };
}

/**
 * Relit un JSON de segmentation et renvoie les mots de chaque verset en millisecondes relatives
 * au début du verset (les écrans d'un même verset découpé sont regroupés).
 * @param {{ segments?: Array<{ ref_from?: string; time_from?: number; time_to?: number; words?: Array<[string, number, number]> }> }} segmentation Charge JSON.
 * @returns {Array<{ ref: string; offsetMs: number; durationMs: number; words: WordTiming[] }>} Versets relus.
 */
export function readSegmentationWords(segmentation) {
	/** @type {Array<{ ref: string; offsetMs: number; durationMs: number; words: WordTiming[] }>} */
	const ayahs = [];
	let currentKey = '';
	for (const segment of segmentation.segments ?? []) {
		const key = (segment.ref_from ?? '').split(':').slice(0, 2).join(':');
		const fromMs = Math.round((segment.time_from ?? 0) * 1000);
		const toMs = Math.round((segment.time_to ?? 0) * 1000);
		let ayah = ayahs[ayahs.length - 1];
		if (!ayah || key !== currentKey) {
			ayah = { ref: segment.ref_from ?? '', offsetMs: fromMs, durationMs: 0, words: [] };
			ayahs.push(ayah);
			currentKey = key;
		}
		const shift = fromMs - ayah.offsetMs;
		ayah.durationMs = toMs - ayah.offsetMs;
		for (const [, start, end] of segment.words ?? []) {
			ayah.words.push({
				startMs: Math.round(start * 1000) + shift,
				endMs: Math.round(end * 1000) + shift
			});
		}
	}
	return ayahs;
}

/** Mouvements de caméra lents appliqués aux images de fond (Ken Burns). */
export const BACKGROUND_MOTIONS = [
	'zoom-in',
	'zoom-out',
	'pan-right',
	'pan-left',
	'pan-down',
	'pan-up'
];

/** Transitions douces entre deux plans (noms du filtre FFmpeg `xfade`). */
export const BACKGROUND_TRANSITIONS = [
	'fade',
	'dissolve',
	'fadeblack',
	'smoothup',
	'circleopen',
	'hblur',
	'fadegrays'
];

/**
 * Générateur pseudo-aléatoire déterministe (mulberry32).
 * @param {number} seed Graine entière.
 * @returns {() => number} Tirage dans [0, 1).
 */
function seededRandom(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Choisit le mouvement de chaque plan et la transition de la vidéo à partir d'une graine : deux
 * vidéos différentes bougent différemment, deux plans voisins n'ont jamais le même mouvement.
 * @param {number} sceneCount Nombre de plans.
 * @param {number} seed Graine (stable pour une même vidéo).
 * @returns {{ motions: string[]; transition: string }} Mouvement par plan et transition entre plans.
 */
export function planBackgroundMotion(sceneCount, seed) {
	const random = seededRandom(seed);
	const order = [...BACKGROUND_MOTIONS];
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	const motions = Array.from({ length: sceneCount }, (_, index) => order[index % order.length]);
	const transition = BACKGROUND_TRANSITIONS[Math.floor(random() * BACKGROUND_TRANSITIONS.length)];
	return { motions, transition };
}

/**
 * Expressions `zoompan` d'un mouvement : zoom 1 → 1,12 (ou l'inverse), ou panoramique à zoom fixe
 * 1,15 d'un bord à l'autre du cadre agrandi.
 * @param {string} motion Mouvement de `BACKGROUND_MOTIONS`.
 * @param {number} frames Nombre d'images du plan.
 * @returns {{ z: string; x: string; y: string }} Expressions FFmpeg (virgules à garder entre quotes).
 */
export function zoompanExpressions(motion, frames) {
	const progress = `min(on/${Math.max(1, frames - 1)},1)`;
	const centerX = 'iw/2-(iw/zoom/2)';
	const centerY = 'ih/2-(ih/zoom/2)';
	switch (motion) {
		case 'zoom-out':
			return { z: `1.12-0.12*${progress}`, x: centerX, y: centerY };
		case 'pan-right':
			return { z: '1.15', x: `(iw-iw/zoom)*${progress}`, y: centerY };
		case 'pan-left':
			return { z: '1.15', x: `(iw-iw/zoom)*(1-${progress})`, y: centerY };
		case 'pan-down':
			return { z: '1.15', x: centerX, y: `(ih-ih/zoom)*${progress}` };
		case 'pan-up':
			return { z: '1.15', x: centerX, y: `(ih-ih/zoom)*(1-${progress})` };
		default:
			return { z: `1+0.12*${progress}`, x: centerX, y: centerY };
	}
}

/**
 * Calcule la durée de chaque plan de fond pour une chaîne de fondus `xfade` centrés sur les
 * changements de verset, de sorte que la vidéo finale dure exactement `totalMs`.
 * @param {number[]} startsMs Début de chaque plan (le premier vaut 0).
 * @param {number} totalMs Durée totale voulue.
 * @param {number} fadeMs Durée d'un fondu.
 * @returns {{ lengthsMs: number[]; offsetsMs: number[] }} Durée de chaque plan et offset de chaque fondu.
 */
export function sceneLayout(startsMs, totalMs, fadeMs) {
	const count = startsMs.length;
	const lengthsMs = startsMs.map((start, index) => {
		const end = index + 1 < count ? startsMs[index + 1] : totalMs;
		const extra = count === 1 ? 0 : index === 0 || index === count - 1 ? fadeMs / 2 : fadeMs;
		return end - start + extra;
	});
	return { lengthsMs, offsetsMs: startsMs.slice(1).map((start) => start - fadeMs / 2) };
}

/**
 * Construit l'en-tête d'un fichier WAV PCM 16 bits.
 * @param {number} dataBytes Taille des données PCM.
 * @param {number} sampleRate Fréquence d'échantillonnage.
 * @param {number} channels Nombre de canaux.
 * @returns {Buffer} En-tête de 44 octets.
 */
export function wavHeader(dataBytes, sampleRate, channels) {
	const header = Buffer.alloc(44);
	header.write('RIFF', 0, 'ascii');
	header.writeUInt32LE(36 + dataBytes, 4);
	header.write('WAVE', 8, 'ascii');
	header.write('fmt ', 12, 'ascii');
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(channels, 22);
	header.writeUInt32LE(sampleRate, 24);
	header.writeUInt32LE(sampleRate * channels * 2, 28);
	header.writeUInt16LE(channels * 2, 32);
	header.writeUInt16LE(16, 34);
	header.write('data', 36, 'ascii');
	header.writeUInt32LE(dataBytes, 40);
	return header;
}

/**
 * Plage d'échantillons à garder d'un verset récité : coupe le silence de début et de fin (les
 * fichiers EveryAyah en ont jusqu'à plusieurs secondes) en gardant une courte respiration autour
 * de la voix. Le silence est mesuré par fenêtres RMS sous `thresholdDb` (dBFS).
 * @param {Int16Array} samples PCM mono 16 bits.
 * @param {number} sampleRate Fréquence d'échantillonnage.
 * @param {{ keepLeadMs?: number; keepTrailMs?: number; thresholdDb?: number; windowMs?: number }} [options] Réglages.
 * @returns {{ start: number; end: number }} Plage `[start, end)` ; tout le fichier s'il est muet.
 */
export function planSilenceTrim(samples, sampleRate, options = {}) {
	const { keepLeadMs = 250, keepTrailMs = 500, thresholdDb = -40, windowMs = 10 } = options;
	const window = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
	const threshold = (32768 * 10 ** (thresholdDb / 20)) ** 2;
	let first = -1;
	let last = -1;
	for (let start = 0; start < samples.length; start += window) {
		const end = Math.min(samples.length, start + window);
		let energy = 0;
		for (let index = start; index < end; index++) energy += samples[index] * samples[index];
		if (energy / (end - start) <= threshold) continue;
		if (first < 0) first = start;
		last = end;
	}
	if (first < 0) return { start: 0, end: samples.length };
	const msToSamples = (/** @type {number} */ ms) => Math.round((sampleRate * ms) / 1000);
	return {
		start: Math.max(0, first - msToSamples(keepLeadMs)),
		end: Math.min(samples.length, last + msToSamples(keepTrailMs))
	};
}

/**
 * Extrait une plage de PCM avec un court fondu aux bords coupés (évite les clics).
 * @param {Int16Array} samples PCM mono 16 bits.
 * @param {{ start: number; end: number }} range Plage à garder.
 * @param {number} fadeSamples Longueur des fondus.
 * @returns {Int16Array} Copie de la plage.
 */
export function slicePcmWithFades(samples, range, fadeSamples) {
	const out = samples.slice(range.start, range.end);
	const fade = Math.min(fadeSamples, Math.floor(out.length / 2));
	for (let index = 0; index < fade; index++) {
		const gain = index / fade;
		if (range.start > 0) out[index] = Math.round(out[index] * gain);
		if (range.end < samples.length) {
			const tail = out.length - 1 - index;
			out[tail] = Math.round(out[tail] * gain);
		}
	}
	return out;
}

/**
 * Recale des timings mot à mot (relatifs au fichier d'origine) sur un verset dont le début a été
 * coupé, bornés à sa nouvelle durée.
 * @param {Array<{ start_ms: number; end_ms: number }>} words Timings relatifs au fichier d'origine.
 * @param {number} trimStartMs Durée coupée au début.
 * @param {number} durationMs Durée gardée.
 * @returns {Array<{ startMs: number; endMs: number }>} Timings relatifs au verset coupé.
 */
export function shiftWordTimings(words, trimStartMs, durationMs) {
	const clamp = (/** @type {number} */ value, /** @type {number} */ min) =>
		Math.min(durationMs, Math.max(min, value - trimStartMs));
	return words.map((word) => {
		const startMs = clamp(word.start_ms, 0);
		return { startMs, endMs: Math.max(startMs, clamp(word.end_ms, 0)) };
	});
}

/**
 * Découpe une suite de versets en clips consécutifs d'au plus `maxMs`, aux frontières de versets :
 * le moins de clips possible, puis des durées aussi égales que possible (la plus longue minimale).
 * Un verset plus long que `maxMs` forme son propre clip.
 * @param {number[]} durationsMs Durée de chaque verset.
 * @param {number} maxMs Durée maximale d'un clip.
 * @returns {Array<{ first: number; last: number; durationMs: number }>} Clips (index de versets inclus).
 */
export function planClips(durationsMs, maxMs) {
	if (!durationsMs.length) return [];
	/** @type {(limit: number) => Array<{ first: number; last: number; durationMs: number }>} */
	const greedy = (limit) => {
		const clips = [{ first: 0, last: 0, durationMs: durationsMs[0] }];
		for (let index = 1; index < durationsMs.length; index++) {
			const clip = clips[clips.length - 1];
			if (clip.durationMs + durationsMs[index] > limit) {
				clips.push({ first: index, last: index, durationMs: durationsMs[index] });
			} else {
				clip.last = index;
				clip.durationMs += durationsMs[index];
			}
		}
		return clips;
	};
	const count = greedy(maxMs).length;
	// Plus petite limite qui garde ce nombre de clips : les clips s'équilibrent. Elle reste sous
	// `maxMs`, pour qu'aucun clip de plusieurs versets ne la dépasse.
	let low = 1;
	let high = maxMs;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (greedy(middle).length <= count) high = middle;
		else low = middle + 1;
	}
	return greedy(low);
}

/**
 * Arabe courant (hashtags, légendes) : retire les signes diacritiques (harakat, marques
 * coraniques, tatweel) et écrit l'alif waṣla (ٱ) en alif simple.
 * @param {string} text Texte arabe.
 * @returns {string} Lettres de base.
 */
export function stripArabicMarks(text) {
	return text.replace(NON_SPACING, '').replace(/\u0671/g, '\u0627');
}

/**
 * Légende prête à publier sous un réel : sourate et versets, récitateur, traduction et hashtags.
 * @param {{ surah: number; from: number; to: number; surahName: string; surahNameArabic?: string; reciterName: string; translations?: Array<{ ayah: number; text: string | null }>; translationName?: string | null; credits?: string[] }} info Contenu de la vidéo (`credits` : sources à citer).
 * @returns {string} Texte de la légende.
 */
export function buildPostCaption(info) {
	const range = info.from === info.to ? `${info.from}` : `${info.from}-${info.to}`;
	const arabicName = stripArabicMarks(info.surahNameArabic ?? '').trim();
	const lines = [
		`Surah ${info.surahName}${arabicName ? ` (${arabicName})` : ''} ${info.surah}:${range}`,
		`Recitation: ${info.reciterName}`
	];
	const translations = (info.translations ?? []).filter((t) => t.text);
	if (translations.length) {
		lines.push('', ...translations.map((t) => `(${t.ayah}) ${t.text}`));
		if (info.translationName) lines.push(`— ${info.translationName}`);
	}
	if (info.credits?.length) lines.push('', `Credits: ${info.credits.join(' · ')}`);
	const tags = [
		'#Quran',
		'#القرآن_الكريم',
		'#QuranRecitation',
		`#${info.surahName.replace(/[^A-Za-z0-9]/g, '')}`,
		arabicName ? `#${arabicName.replace(/\s+/g, '_')}` : null
	].filter(Boolean);
	lines.push('', tags.join(' '));
	return `${lines.join('\n')}\n`;
}

/**
 * Hash SHA-256 stable d'une valeur JSON (clés triées), utilisé comme clé de cache.
 * @param {unknown} value Valeur sérialisable.
 * @returns {string} Hash hexadécimal.
 */
export function contentHash(value) {
	/** @type {(input: unknown) => unknown} */
	const sort = (input) =>
		Array.isArray(input)
			? input.map(sort)
			: input && typeof input === 'object'
				? Object.fromEntries(
						Object.keys(input)
							.sort()
							.map((key) => [key, sort(/** @type {Record<string, unknown>} */ (input)[key])])
					)
				: input;
	return createHash('sha256')
		.update(JSON.stringify(sort(value)))
		.digest('hex');
}

/** Mots interdits dans les métadonnées d'un fond (pas de personnes ni de visages). */
const PEOPLE_PATTERN =
	/\b(people|person|man|men|woman|women|girl|boy|child|children|kid|face|faces|portrait|selfie|couple|crowd|human|model|lady|guy|family|hands?)\b/i;

/**
 * Indique si la description d'un fond suggère la présence de personnes.
 * @param {string} text Texte alternatif, tags ou titre.
 * @returns {boolean} `true` si le fond doit être écarté.
 */
export function mentionsPeople(text) {
	return PEOPLE_PATTERN.test(text);
}
