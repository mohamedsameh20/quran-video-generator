// Shared reel model: defaults, fonts, looks and pure timing helpers. Runs in Node (server, MCP,
// tests) and in the browser (editor, render page). No DOM, no Node APIs.

import { splitAyahChunks } from './split.js';

export const REEL_VERSION = 1;

/** Default reciter (EveryAyah folder): Mahmoud Khalil Al-Hussary, chosen by the user. */
export const DEFAULT_RECITER = 'Husary_128kbps';

/**
 * Quran-ready fonts served from /assets/fonts. All of them cover every character of the QPC Hafs
 * text. `marks: false` means the font drops waqf signs and small silah letters.
 */
export const FONTS = [
	{ family: 'QC Scheherazade', file: 'ScheherazadeNew-Regular.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Scheherazade Bold', file: 'ScheherazadeNew-Bold.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Amiri Quran', file: 'QCAmiriQuran.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Amiri Bold', file: 'QCAmiriBold.ttf', kind: 'naskh', marks: true },
	{ family: 'QPC Hafs', file: 'Hafs.ttf', kind: 'mushaf', marks: true },
	{ family: 'QC Noto Naskh', file: 'QCNotoNaskh.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Noto Naskh Bold', file: 'QCNotoNaskhBold.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Lateef', file: 'Lateef-Regular.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Noto Kufi', file: 'QCNotoKufi.ttf', kind: 'kufi', marks: true },
	{ family: 'QC Noto Kufi Black', file: 'QCNotoKufiBlack.ttf', kind: 'kufi', marks: true },
	{ family: 'QC Reem Kufi', file: 'QCReemKufi.ttf', kind: 'kufi', marks: false },
	{ family: 'QC Aref Ruqaa', file: 'QCArefRuqaa.ttf', kind: 'ruqaa', marks: false }
];

/** Latin font of the labels (reciter name), bundled so every machine renders the reel the same. */
export const LABEL_FONT = { family: 'Cormorant Garamond', file: 'CormorantGaramond-VF.ttf', weight: 600 };

/** Font that draws ayah numbers (its Arabic-Indic digits carry the end-of-ayah ornament). */
export const AYAH_NUMBER_FONT = 'QPC Hafs';

/**
 * Highlight styles for the recited word. None of them puts a box behind the Arabic.
 * - none: plain text, no highlight (phrase look)
 * - color: the current word changes colour
 * - glow: colour + soft glow + slight growth (reels default)
 * - karaoke: recited words keep the colour, upcoming words are dimmed
 * - spotlight: other words dimmed, current word full brightness
 * - reveal: words appear as they are recited
 * - single: only the current word is on screen (cinematic one-word look)
 */
export const HIGHLIGHT_STYLES = ['none', 'color', 'glow', 'karaoke', 'spotlight', 'reveal', 'single'];

/** Slow camera moves on still backgrounds. */
export const MOTIONS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'none'];

/** Named colour grades (CSS filter values + warm/cool tint). */
export const GRADES = {
	none: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 },
	golden: { brightness: 0.95, contrast: 1.08, saturation: 0.8, warmth: 0.35 },
	autumn: { brightness: 0.92, contrast: 1.1, saturation: 0.75, warmth: 0.5 },
	night: { brightness: 0.8, contrast: 1.12, saturation: 0.6, warmth: -0.35 },
	muted: { brightness: 0.9, contrast: 1.05, saturation: 0.55, warmth: 0.1 }
};

/** Audio beds mixed under the recitation (generated noise, no music). */
export const AUDIO_BEDS = ['none', 'rain', 'pink', 'brown'];

/** Noise colour and band of each bed: FFmpeg export and WebAudio preview use the same values. */
export const BED_FILTERS = {
	rain: { color: 'pink', highpass: 900, lowpass: 7000, gain: 1 },
	pink: { color: 'pink', highpass: 60, lowpass: 3500, gain: 0.8 },
	brown: { color: 'brown', highpass: 40, lowpass: 1200, gain: 1.6 }
};

/** @returns {Record<string, any>} A complete default reel (no content). */
export function defaultReel() {
	return {
		version: REEL_VERSION,
		title: 'Untitled reel',
		format: { width: 1080, height: 1920, fps: 30 },
		durationMs: 0,
		source: null,
		audio: {
			src: null,
			volume: 1,
			fadeInMs: 0,
			fadeOutMs: 800,
			bed: { type: 'none', volume: 0.06 }
		},
		// How ayahs split into screens (max base letters, 0 = one ayah per screen) and how long a
		// background shot lasts at least; changing them re-splits screens and re-plans shots.
		split: { maxChars: 28, minShotMs: 3500 },
		screens: [],
		backgrounds: [],
		transition: { durationMs: 800 },
		text: {
			font: 'QC Scheherazade',
			sizePct: 5.6,
			color: '#ffffff',
			lineHeight: 1.75,
			widthPct: 86,
			yPct: 48,
			wordSpacingEm: 0.12,
			shadow: { color: '#000000', blur: 18, opacity: 0.75 },
			fadeMs: 200,
			fadeOutMs: 0,
			ayahNumber: false
		},
		highlight: { style: 'glow', color: '#facc15', scale: 1.12, dim: 0.45, glow: 16, rampMs: 120 },
		effects: {
			darken: 0.35,
			grade: { ...GRADES.none },
			blurPx: 0,
			vignette: 0.35,
			grain: 0
		},
		frame: { enabled: false, insetPct: 5, radiusPct: 4, color: '#000000' },
		labels: {
			reciter: { show: true, text: '', yPct: 90, sizePct: 1.9, color: '#ffffff', opacity: 0.8 },
			surah: { show: false, text: '', yPct: 10, sizePct: 2.4, color: '#ffffff', opacity: 0.9 }
		},
		overlays: []
	};
}

/**
 * Looks: partial reels merged over the defaults. Translated from QuranCaption's portrait presets
 * (font, size, colours, highlight behaviour) and the reels research (sizes 5–7% of the height).
 */
export const LOOKS = {
	pop: {
		label: 'Pop (gold glow)',
		text: { font: 'QC Scheherazade', sizePct: 5.6 },
		highlight: { style: 'glow', color: '#facc15', scale: 1.12, glow: 16 }
	},
	'cinematic-word': {
		label: 'Cinematic one word',
		text: { font: 'QC Scheherazade', sizePct: 7, color: '#fff8e1', fadeMs: 150 },
		highlight: { style: 'single', color: '#fff8e1', scale: 1, glow: 0 },
		effects: { darken: 0.3, grade: { ...GRADES.golden }, vignette: 0.5, grain: 0.18 },
		frame: { enabled: false },
		split: { maxChars: 0 }
	},
	// The dominant reels look (reels-research.md): a phrase of 2–5 words holds for 2–4 s, enters
	// with a quick fade, no word highlight, large thin naskh in warm white, dark muted picture, and
	// the shot changes with the phrases.
	phrase: {
		label: 'Phrase (no highlight)',
		text: {
			font: 'QC Amiri Quran',
			sizePct: 6.8,
			color: '#edede6',
			lineHeight: 1.9,
			widthPct: 90,
			fadeMs: 220,
			fadeOutMs: 180,
			shadow: { blur: 24, opacity: 0.8 }
		},
		highlight: { style: 'none' },
		effects: { darken: 0.4, grade: { ...GRADES.muted }, vignette: 0.55, grain: 0.12 },
		split: { maxChars: 22, minShotMs: 2500 }
	},
	karaoke: {
		label: 'Karaoke',
		text: { font: 'QC Noto Naskh Bold', sizePct: 5.2 },
		highlight: { style: 'karaoke', color: '#fde68a', dim: 0.5, glow: 0, scale: 1 }
	},
	spotlight: {
		label: 'Spotlight',
		text: { font: 'QC Amiri Bold', sizePct: 5.6 },
		highlight: { style: 'spotlight', color: '#ffffff', dim: 0.5, glow: 10, scale: 1.06 }
	},
	reveal: {
		label: 'Reveal',
		text: { font: 'QC Scheherazade', sizePct: 5.8 },
		highlight: { style: 'reveal', color: '#ffffff', glow: 8, scale: 1 }
	},
	'bold-kufi': {
		label: 'Bold Kufi',
		text: { font: 'QC Noto Kufi Black', sizePct: 5.4, lineHeight: 1.9 },
		highlight: { style: 'color', color: '#fbbf24', scale: 1 },
		effects: { darken: 0.4, vignette: 0.45 }
	},
	'amiri-gold': {
		label: 'Amiri gold',
		text: { font: 'QC Amiri Quran', sizePct: 5.8, color: '#fff8e1' },
		highlight: { style: 'glow', color: '#f5c46b', scale: 1.08, glow: 20 },
		effects: { grade: { ...GRADES.golden } }
	},
	ruqaa: {
		label: 'Ruqaa',
		text: { font: 'QC Aref Ruqaa', sizePct: 6 },
		highlight: { style: 'color', color: '#a7f3d0', scale: 1 }
	},
	'cinema-inset': {
		label: 'Cinema inset',
		text: { font: 'QC Scheherazade', sizePct: 6.4, color: '#fff8e1' },
		highlight: { style: 'spotlight', color: '#fff8e1', dim: 0.55, glow: 10, scale: 1.04 },
		effects: { darken: 0.38, grade: { ...GRADES.autumn }, vignette: 0.45, grain: 0.16 },
		frame: { enabled: true, insetPct: 5, radiusPct: 4 }
	}
};

/**
 * Deep merge of plain objects. Arrays and primitives in `patch` replace those in `base`.
 * @param {any} base Base value.
 * @param {any} patch Patch value.
 * @returns {any} New merged value (inputs are not modified).
 */
export function deepMerge(base, patch) {
	if (patch === undefined) return structuredClone(base);
	if (!isPlainObject(base) || !isPlainObject(patch)) return structuredClone(patch);
	const out = structuredClone(base);
	for (const [key, value] of Object.entries(patch)) out[key] = deepMerge(base[key], value);
	return out;
}

/** @param {unknown} value @returns {value is Record<string, any>} */
function isPlainObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Fills every missing field of a reel with its default (older or hand-written files stay valid).
 * @param {Record<string, any>} reel Reel as read from disk.
 * @returns {Record<string, any>} Complete reel.
 */
export function normalizeReel(reel) {
	return deepMerge(defaultReel(), reel ?? {});
}

/**
 * Applies a look (style only: content, timings and media are kept).
 * @param {Record<string, any>} reel Reel.
 * @param {string} name Look name from LOOKS.
 * @returns {Record<string, any>} New reel.
 */
export function applyLook(reel, name) {
	const look = LOOKS[name];
	if (!look) throw new Error(`Unknown look "${name}". Known: ${Object.keys(LOOKS).join(', ')}`);
	const { label: _label, ...style } = look;
	const defaults = defaultReel();
	// Start each styled section from the defaults so switching looks does not keep stale values.
	let next = { ...reel };
	for (const key of ['text', 'highlight', 'effects', 'frame', 'split']) next[key] = defaults[key];
	next = { ...deepMerge(next, style), look: name };
	const before = reel.split ?? defaults.split;
	if (next.screens?.length && (before.maxChars !== next.split.maxChars || before.minShotMs !== next.split.minShotMs))
		next = resplitScreens(next, next.split);
	return next;
}

/**
 * Re-splits every ayah into screens of at most `maxChars` base letters (0 = whole ayah), keeping
 * word timings, then re-plans the background shots so cuts still land on screen changes. The
 * screen change sits in the pause, at most 300 ms before the next screen's first word.
 * @param {Record<string, any>} reel Reel with screens.
 * @param {{ maxChars?: number; minShotMs?: number }} split New split settings (merged into reel.split).
 * @returns {Record<string, any>} New reel.
 */
export function resplitScreens(reel, split) {
	const settings = { ...defaultReel().split, ...reel.split, ...split };
	/** @type {Array<{ startMs: number; endMs: number; endsAyah: boolean; words: any[] }>} */
	const ayahs = [];
	for (const screen of reel.screens) {
		const last = ayahs[ayahs.length - 1];
		const ayah = screen.words[0]?.ayah;
		if (last && ayah !== undefined && last.words[0].ayah === ayah && Math.abs(last.endMs - screen.startMs) < 2) {
			last.endMs = screen.endMs;
			last.endsAyah = Boolean(screen.endsAyah);
			last.words.push(...screen.words);
		} else {
			ayahs.push({ startMs: screen.startMs, endMs: screen.endMs, endsAyah: Boolean(screen.endsAyah), words: [...screen.words] });
		}
	}
	const screens = [];
	for (const ayah of ayahs) {
		const chunks = splitAyahChunks(
			ayah.words.map((w) => ({ text: w.text, startMs: w.startMs - ayah.startMs, endMs: w.endMs - ayah.startMs })),
			{ maxChars: settings.maxChars }
		);
		const bounds = [ayah.startMs];
		for (let k = 1; k < chunks.length; k++) {
			const previousEnd = ayah.words[chunks[k - 1][1]].endMs;
			const nextStart = ayah.words[chunks[k][0]].startMs;
			bounds.push(Math.round(nextStart - Math.min(Math.max(0, nextStart - previousEnd) / 2, 300)));
		}
		bounds.push(ayah.endMs);
		chunks.forEach(([first, last], k) => {
			const words = ayah.words.slice(first, last + 1);
			screens.push({
				startMs: bounds[k],
				endMs: bounds[k + 1],
				ayah: words[words.length - 1].ayah,
				endsAyah: k === chunks.length - 1 && ayah.endsAyah,
				words
			});
		});
	}
	const sources = [...new Set((reel.backgrounds ?? []).map((/** @type {any} */ b) => b.src))];
	const seed = reel.source ? reel.source.surah * 1000 + reel.source.from : 1;
	return {
		...reel,
		split: settings,
		screens,
		backgrounds: planShots(screens, reel.durationMs, sources, { seed, minShotMs: settings.minShotMs })
	};
}

/**
 * Index of the screen shown at time `t` (the last screen whose start is ≤ t and end > t), or -1.
 * @param {Array<{ startMs: number; endMs: number }>} screens Screens sorted by start.
 * @param {number} t Time in ms.
 * @returns {number} Screen index.
 */
export function screenAt(screens, t) {
	let lo = 0;
	let hi = screens.length - 1;
	let found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (screens[mid].startMs <= t) {
			found = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return found >= 0 && t < screens[found].endMs ? found : -1;
}

/**
 * State of a word at time `t`: progress of the highlight (0 → 1 over `rampMs` after the word
 * starts, back to 0 over `rampMs` after it ends) and whether it was already recited.
 * @param {{ startMs: number; endMs: number }} word Word timing.
 * @param {number} t Time in ms.
 * @param {number} rampMs Ramp length.
 * @returns {{ active: number; recited: boolean; started: boolean }} Word state.
 */
export function wordState(word, t, rampMs) {
	const ramp = Math.max(1, rampMs);
	const started = t >= word.startMs;
	const recited = t >= word.endMs;
	let active = 0;
	if (started && !recited) active = Math.min(1, (t - word.startMs) / ramp);
	else if (recited) active = Math.max(0, 1 - (t - word.endMs) / ramp);
	return { active, recited, started };
}

/**
 * Index of the word on screen that is current at `t`: the word being recited, else the last
 * recited one (pauses between words keep the previous word), else the first.
 * @param {Array<{ startMs: number; endMs: number }>} words Words of a screen.
 * @param {number} t Time in ms.
 * @returns {number} Word index.
 */
export function currentWordIndex(words, t) {
	let index = 0;
	for (let i = 0; i < words.length; i++) if (words[i].startMs <= t) index = i;
	return index;
}

/**
 * Camera transform of a still background at progress `p` (0 → 1) for a motion.
 * @param {string} motion Motion name.
 * @param {number} p Progress.
 * @returns {{ scale: number; x: number; y: number }} Scale and translation (share of the frame, -0.5..0.5).
 */
export function motionTransform(motion, p) {
	const k = Math.min(1, Math.max(0, p));
	const ease = k * k * (3 - 2 * k) * 0.35 + k * 0.65;
	const panScale = 1.12;
	const travel = (panScale - 1) / 2 / panScale;
	switch (motion) {
		case 'zoom-in':
			return { scale: 1 + 0.1 * ease, x: 0, y: 0 };
		case 'zoom-out':
			return { scale: 1.1 - 0.1 * ease, x: 0, y: 0 };
		case 'pan-left':
			return { scale: panScale, x: travel * (1 - 2 * ease), y: 0 };
		case 'pan-right':
			return { scale: panScale, x: -travel * (1 - 2 * ease), y: 0 };
		case 'pan-up':
			return { scale: panScale, x: 0, y: travel * (1 - 2 * ease) };
		case 'pan-down':
			return { scale: panScale, x: 0, y: -travel * (1 - 2 * ease) };
		default:
			return { scale: 1, x: 0, y: 0 };
	}
}

/**
 * Opacity of each background at `t`, with crossfades centred on the cut points.
 * @param {Array<{ startMs: number; endMs: number }>} backgrounds Backgrounds sorted by start.
 * @param {number} t Time in ms.
 * @param {number} fadeMs Crossfade length.
 * @returns {Array<{ index: number; opacity: number; progress: number }>} Visible backgrounds, bottom first.
 */
export function backgroundsAt(backgrounds, t, fadeMs) {
	const half = Math.max(0, fadeMs) / 2;
	/** @type {Array<{ index: number; opacity: number; progress: number }>} */
	const visible = [];
	backgrounds.forEach((bg, index) => {
		const first = index === 0;
		const last = index === backgrounds.length - 1;
		const from = first ? -Infinity : bg.startMs - half;
		const to = last ? Infinity : bg.endMs + half;
		if (t < from || t >= to) return;
		let opacity = 1;
		if (!first && half > 0 && t < bg.startMs + half) opacity = (t - from) / (2 * half);
		const span = Math.max(1, bg.endMs - bg.startMs + 2 * half);
		const progress = (t - (bg.startMs - half)) / span;
		visible.push({ index, opacity: Math.min(1, Math.max(0, opacity)), progress });
	});
	return visible;
}

/**
 * Deterministic pseudo-random generator (mulberry32).
 * @param {number} seed Integer seed.
 * @returns {() => number} Draws in [0, 1).
 */
export function seededRandom(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let x = state;
		x = Math.imul(x ^ (x >>> 15), x | 1);
		x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
		return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Plans background shots: a cut only on a screen change ("the cut is the beat"), once the shot
 * has lasted `minShotMs`, cycling through the images; neighbouring shots never share a camera move.
 * @param {Array<{ startMs: number }>} screens Screens sorted by start.
 * @param {number} durationMs Reel length.
 * @param {string[]} sources Media paths, used in order and reused in a loop.
 * @param {{ seed?: number; minShotMs?: number }} [options] Seed for camera moves, minimum shot length.
 * @returns {Array<{ src: string; startMs: number; endMs: number; motion: string }>} Backgrounds.
 */
export function planShots(screens, durationMs, sources, options = {}) {
	if (!sources.length) return [];
	const minShot = options.minShotMs ?? 3500;
	const cuts = [0];
	for (const screen of screens.slice(1)) {
		const last = cuts[cuts.length - 1];
		if (screen.startMs - last >= minShot && durationMs - screen.startMs >= minShot * 0.6)
			cuts.push(screen.startMs);
	}
	const random = seededRandom(options.seed ?? 1);
	const order = MOTIONS.filter((m) => m !== 'none');
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	return cuts.map((startMs, i) => ({
		src: sources[i % sources.length],
		startMs,
		endMs: i + 1 < cuts.length ? cuts[i + 1] : durationMs,
		motion: order[i % order.length]
	}));
}

/**
 * Arabic-Indic digits for an ayah number.
 * @param {number} n Ayah number.
 * @returns {string} Digits.
 */
export function arabicDigits(n) {
	return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

/**
 * Checks a reel for problems that would make a bad video. Used by the agent and the export.
 * @param {Record<string, any>} reel Normalized reel.
 * @returns {{ ok: boolean; errors: string[]; warnings: string[] }} Result.
 */
export function checkReel(reel) {
	const errors = [];
	const warnings = [];
	if (!reel.audio?.src) errors.push('audio.src is missing');
	if (!(reel.durationMs > 0)) errors.push('durationMs must be > 0');
	if (!reel.screens?.length) errors.push('no screens');
	if (!reel.backgrounds?.length) warnings.push('no backgrounds: the reel will be black');
	if (!FONTS.some((f) => f.family === reel.text?.font)) errors.push(`unknown font ${reel.text?.font}`);
	if (!HIGHLIGHT_STYLES.includes(reel.highlight?.style))
		errors.push(`unknown highlight style ${reel.highlight?.style}`);
	let previousEnd = 0;
	let lastEnd = 0;
	(reel.screens ?? []).forEach((screen, i) => {
		lastEnd = Math.max(lastEnd, screen.endMs);
		if (screen.startMs < previousEnd - 1) errors.push(`screen ${i + 1} overlaps the previous one`);
		if (screen.endMs <= screen.startMs) errors.push(`screen ${i + 1} has no duration`);
		if (!screen.words?.length) errors.push(`screen ${i + 1} has no words`);
		for (const w of screen.words ?? []) {
			if (!w.text) errors.push(`screen ${i + 1} has an empty word`);
			if (w.endMs < w.startMs) errors.push(`screen ${i + 1}: word "${w.text}" ends before it starts`);
		}
		previousEnd = screen.endMs;
	});
	if (reel.durationMs > 0 && lastEnd > reel.durationMs + 50)
		errors.push('screens run past durationMs');
	if (reel.durationMs > 60_000)
		warnings.push(`reel lasts ${Math.round(reel.durationMs / 1000)} s; reels perform best at 15–30 s`);
	if (reel.text?.sizePct < 4) warnings.push('text is smaller than 4% of the height: hard to read on a phone');
	return { ok: errors.length === 0, errors, warnings };
}
