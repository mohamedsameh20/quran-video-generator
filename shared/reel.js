// Shared reel model: defaults, fonts, looks and pure timing helpers. Runs in Node (server, MCP,
// tests) and in the browser (editor, render page). No DOM, no Node APIs.

import { splitAyahChunks } from './split.js';

export const REEL_VERSION = 1;

/** Default reciter (EveryAyah folder): Mahmoud Khalil Al-Hussary, chosen by the user. */
export const DEFAULT_RECITER = 'Husary_128kbps';

/**
 * Quran-ready fonts served from /assets/fonts. All of them cover every character of the QPC Hafs
 * text. `marks: false` means the font drops waqf signs and small silah letters. `color: true`
 * marks a colour font: its own colours win over the text colour. Kinds group the font list:
 * naskh, mushaf, kufi, ruqaa, nastaliq, display (playful, heavy), modern (clean sans).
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
	{ family: 'QC Aref Ruqaa', file: 'QCArefRuqaa.ttf', kind: 'ruqaa', marks: false },
	{ family: 'QC Harmattan Bold', file: 'QCHarmattanBold.ttf', kind: 'naskh', marks: true },
	{ family: 'QC Mirza', file: 'QCMirza.ttf', kind: 'naskh', marks: false },
	{ family: 'QC Nastaliq', file: 'QCNastaliq.ttf', kind: 'nastaliq', marks: false },
	{ family: 'QC Ruqaa Ink', file: 'QCRuqaaInk.ttf', kind: 'ruqaa', marks: false, color: true },
	{ family: 'QC Kufam', file: 'QCKufam.ttf', kind: 'kufi', marks: false },
	{ family: 'QC Rakkas', file: 'QCRakkas.ttf', kind: 'display', marks: false },
	{ family: 'QC Lalezar', file: 'QCLalezar.ttf', kind: 'display', marks: false },
	{ family: 'QC Katibeh', file: 'QCKatibeh.ttf', kind: 'display', marks: false },
	{ family: 'QC Marhey', file: 'QCMarhey.ttf', kind: 'display', marks: false },
	{ family: 'QC Baloo', file: 'QCBaloo.ttf', kind: 'display', marks: false },
	{ family: 'QC Handjet', file: 'QCHandjet.ttf', kind: 'display', marks: false },
	{ family: 'QC Cairo', file: 'QCCairo.ttf', kind: 'modern', marks: false },
	{ family: 'QC Beiruti', file: 'QCBeiruti.ttf', kind: 'modern', marks: false },
	{ family: 'QC Fustat', file: 'QCFustat.ttf', kind: 'modern', marks: false },
	{ family: 'QC Zain', file: 'QCZain.ttf', kind: 'modern', marks: false },
	{ family: 'QC Almarai', file: 'QCAlmarai.ttf', kind: 'modern', marks: false },
	{ family: 'QC Vazirmatn', file: 'QCVazirmatn.ttf', kind: 'modern', marks: false },
	{ family: 'QC Grotesk', file: 'QCGrotesk.ttf', kind: 'modern', marks: true },
	{ family: 'QC Mada', file: 'QCMada.ttf', kind: 'modern', marks: true }
];

/** Fonts that were removed, and what reels made with them use now. @type {Record<string, string>} */
export const RETIRED_FONTS = {
	// Drew the letter dots as hearts.
	'QC Reem Kufi Fun': 'QC Reem Kufi'
};

/** Font groups in the order the Text panel lists them. */
export const FONT_KINDS = {
	naskh: 'Naskh',
	mushaf: 'Mushaf',
	kufi: 'Kufi',
	ruqaa: 'Ruqaa',
	nastaliq: 'Nastaliq',
	display: 'Display',
	modern: 'Modern'
};

/** Latin font of the labels (reciter name), bundled so every machine renders the reel the same. */
export const LABEL_FONT = { family: 'Cormorant Garamond', file: 'CormorantGaramond-VF.ttf', weight: 600 };

/** Font that draws ayah numbers (its Arabic-Indic digits carry the end-of-ayah ornament). */
export const AYAH_NUMBER_FONT = 'QPC Hafs';

/**
 * Highlight styles for the recited word. None of them puts a box behind the Arabic.
 * - none: plain text, no highlight (phrase look)
 * - color: the current word changes colour
 * - glow: colour + soft glow + slight growth (reels default)
 * - sweep: the colour moves through the word, right to left, while it is recited, and stays
 * - karaoke: recited words keep the colour, upcoming words are dimmed
 * - spotlight: other words dimmed, current word full brightness
 * - reveal: words appear as they are recited
 * - single: only the current word is on screen (cinematic one-word look)
 */
export const HIGHLIGHT_STYLES = ['none', 'color', 'glow', 'sweep', 'karaoke', 'spotlight', 'reveal', 'single'];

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

/**
 * Recorded nature ambience (CC0 field recordings, 60 s seamless loops at -20 LUFS in
 * assets/ambience, credits in assets/ambience/credits.json; made by scripts/fetch-ambience.mjs).
 * No music, no voices. `gain` puts them at the level of the generated beds for the same volume.
 */
export const AMBIENCE = {
	'rain-light': { label: 'Light rain', group: 'Rain' },
	'rain-heavy': { label: 'Heavy rain', group: 'Rain' },
	'rain-window': { label: 'Rain on a window', group: 'Rain' },
	'rain-roof': { label: 'Rain on a roof', group: 'Rain' },
	thunder: { label: 'Thunderstorm', group: 'Rain' },
	wind: { label: 'Wind', group: 'Wind' },
	'wind-desert': { label: 'Desert wind', group: 'Wind' },
	blizzard: { label: 'Whistling wind', group: 'Wind' },
	waves: { label: 'Ocean waves', group: 'Water' },
	shore: { label: 'Shore at dawn', group: 'Water' },
	stream: { label: 'Stream', group: 'Water' },
	river: { label: 'River', group: 'Water' },
	waterfall: { label: 'Waterfall', group: 'Water' },
	cave: { label: 'Cave drips', group: 'Water' },
	birds: { label: 'Morning birds', group: 'Land' },
	forest: { label: 'Forest', group: 'Land' },
	night: { label: 'Night crickets', group: 'Land' },
	fire: { label: 'Fireplace', group: 'Fire' },
	campfire: { label: 'Campfire', group: 'Fire' }
};
export const AMBIENCE_GAIN = 2.5;
/** @param {string} type @returns {string | null} URL path of a recorded bed, null for generated ones. */
export const ambienceFile = (type) => (type in AMBIENCE ? `/assets/ambience/${type}.ogg` : null);

/** Audio beds mixed under the recitation: generated noise, then recorded ambience. No music. */
export const AUDIO_BEDS = ['none', 'rain', 'pink', 'brown', 'white', ...Object.keys(AMBIENCE)];

/** Noise colour and band of each bed: FFmpeg export and WebAudio preview use the same values. */
export const BED_FILTERS = {
	rain: { color: 'pink', highpass: 900, lowpass: 7000, gain: 1 },
	pink: { color: 'pink', highpass: 60, lowpass: 3500, gain: 0.8 },
	brown: { color: 'brown', highpass: 40, lowpass: 1200, gain: 1.6 },
	white: { color: 'white', highpass: 2000, lowpass: 12000, gain: 0.35 }
};

/**
 * Space around the recitation: a convolution reverb (or echo) whose impulse response is computed
 * here, so the WebAudio preview and the FFmpeg export (afir) use the same samples.
 * decay: seconds to fade by 60 dB; predelay: ms; tone: lowpass of the tail (Hz); taps: echoes.
 */
export const REVERBS = {
	none: { label: 'None' },
	room: { label: 'Small room', decay: 0.6, predelay: 8, tone: 6000 },
	studio: { label: 'Warm studio', decay: 1.1, predelay: 14, tone: 4500 },
	hall: { label: 'Hall', decay: 2.2, predelay: 24, tone: 5000 },
	mosque: { label: 'Mosque dome', decay: 3.6, predelay: 35, tone: 3800 },
	cathedral: { label: 'Vast space', decay: 5.5, predelay: 50, tone: 3200 },
	cave: { label: 'Cave', decay: 2.8, predelay: 60, tone: 2500, taps: [{ ms: 140, gain: 0.25 }] },
	echo: { label: 'Echo', decay: 0.4, predelay: 0, tone: 5000, taps: [{ ms: 320, gain: 0.45 }, { ms: 640, gain: 0.22 }, { ms: 960, gain: 0.1 }] },
	canyon: { label: 'Canyon echo', decay: 1.2, predelay: 0, tone: 3000, taps: [{ ms: 520, gain: 0.5 }, { ms: 1040, gain: 0.3 }, { ms: 1560, gain: 0.17 }, { ms: 2080, gain: 0.09 }] }
};

/**
 * Stereo impulse response of a reverb: seeded noise with an exponential decay, a one-pole lowpass
 * that darkens the tail, and discrete echo taps. Normalised to unit energy, so `mix` sets the wet
 * level the same way in the preview and the export.
 * @param {string} name Key of REVERBS.
 * @param {number} sampleRate Sample rate.
 * @returns {[Float32Array, Float32Array] | null} Left and right channels, null for none.
 */
export function reverbImpulse(name, sampleRate) {
	const spec = /** @type {any} */ (REVERBS)[name];
	if (!spec?.decay) return null;
	const taps = spec.taps ?? [];
	const lastTap = taps.length ? taps[taps.length - 1].ms / 1000 : 0;
	const length = Math.ceil(sampleRate * (spec.predelay / 1000 + lastTap + spec.decay * 1.1));
	const pre = Math.round((sampleRate * spec.predelay) / 1000);
	const k = Math.exp((-6.91 / spec.decay) / sampleRate); // -60 dB after `decay` seconds
	const a = Math.exp((-2 * Math.PI * spec.tone) / sampleRate);
	const channels = /** @type {[Float32Array, Float32Array]} */ ([new Float32Array(length), new Float32Array(length)]);
	channels.forEach((out, c) => {
		const rand = seededRandom(9001 + c * 77 + name.length);
		let env = 1;
		let lp = 0;
		for (let i = pre; i < length; i++) {
			lp = (1 - a) * (rand() * 2 - 1) + a * lp;
			out[i] = lp * env;
			env *= k;
		}
		if (pre < length) out[pre] += 0.5; // early reflection
		for (const tap of taps) {
			const at = pre + Math.round((sampleRate * tap.ms) / 1000) + c * Math.round(sampleRate * 0.004);
			// A short, slightly blurred copy of the voice: a few samples, not a click.
			for (let j = 0; j < 48 && at + j < length; j++) out[at + j] += tap.gain * 4 * Math.exp(-j / 6) * (j % 2 ? 0.6 : 1);
		}
	});
	let energy = 0;
	for (const ch of channels) for (const v of ch) energy += v * v;
	const norm = 1 / Math.sqrt(energy / 2 || 1);
	for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= norm;
	return channels;
}

/** Floating things drawn over the picture, under the text, with their usual colour. */
export const PARTICLES = {
	none: { label: 'None', color: '#ffffff' },
	dust: { label: 'Dust in light', color: '#fff6dc' },
	snow: { label: 'Snow', color: '#ffffff' },
	rain: { label: 'Rain', color: '#dfe8f5' },
	bokeh: { label: 'Bokeh', color: '#ffe2b0' },
	fireflies: { label: 'Fireflies', color: '#e6ff8a' },
	stars: { label: 'Twinkling stars', color: '#ffffff' },
	petals: { label: 'Falling leaves', color: '#e09a4f' },
	embers: { label: 'Rising embers', color: '#ffb04a' },
	bubbles: { label: 'Bubbles', color: '#e6f4ff' }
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
			bed: { type: 'none', volume: 0.06 },
			// Space around the voice (REVERBS) and how much of it is heard.
			reverb: { type: 'none', mix: 0.25 }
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
			// Each phrase as large as fits the width (AUTO_FIT); looks turn it on.
			autoFit: false,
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
			grain: 0,
			// Everything below is off by default and drawn as a pure function of t.
			particles: { type: 'none', amount: 0.5, size: 1, speed: 1, color: '#fff6dc' },
			lightLeak: { amount: 0, color: '#ff9a4d', speed: 1 },
			rays: { amount: 0, angle: 20 },
			fog: 0,
			bloom: 0,
			flicker: 0,
			letterbox: 0
		},
		frame: { enabled: false, insetPct: 5, radiusPct: 4, color: '#000000' },
		labels: {
			reciter: { show: true, text: '', yPct: 90, sizePct: 1.9, color: '#ffffff', opacity: 0.8 },
			surah: { show: false, text: '', yPct: 10, sizePct: 2.4, color: '#ffffff', opacity: 0.9 }
		},
		// The meaning under the Arabic (source.translations): the whole ayah, held while its
		// screens change, because a phrase of the Arabic rarely matches a phrase of the English.
		translation: { show: false, sizePct: 2.3, color: '#ffffff', opacity: 0.9, widthPct: 78, gapPct: 1.2 },
		overlays: []
	};
}

/**
 * Limits of text.autoFit: how much a phrase may grow over text.sizePct, how small a long one may
 * get, how tall the text block may be (% of the frame), and how far a phrase may be above the
 * reel's usual size, so the text does not jump between screens.
 */
export const AUTO_FIT = { maxGrow: 1.5, minScale: 0.45, maxHeightPct: 46, spread: 1.12 };

/**
 * Largest scale at which a phrase fits: it grows while it keeps its number of lines; a phrase
 * that does not fit at its normal size shrinks (wrapping as needed).
 * @param {(scale: number) => { lines: number; width: number; height: number }} measure Lays the phrase out at a scale.
 * @param {{ width: number; height: number }} box Space for the text in px.
 * @returns {number} Scale of the font size.
 */
export function fitScale(measure, box) {
	const inside = (/** @type {{ width: number; height: number }} */ m) => m.width <= box.width + 1 && m.height <= box.height + 1;
	const normal = measure(1);
	const grows = inside(normal);
	const ok = (/** @type {number} */ k) => {
		const m = measure(k);
		return inside(m) && (!grows || m.lines <= normal.lines);
	};
	let lo = grows ? 1 : AUTO_FIT.minScale;
	let hi = grows ? AUTO_FIT.maxGrow : 1;
	if (grows && ok(hi)) return hi;
	while (hi - lo > 0.01) {
		const mid = (lo + hi) / 2;
		if (ok(mid)) lo = mid;
		else hi = mid;
	}
	return Math.round(lo * 1000) / 1000;
}

/**
 * Evens out the scales of a reel's screens: short phrases stay near the usual (median) size.
 * Only ever makes a phrase smaller, so everything still fits.
 * @param {number[]} scales Scale of each screen.
 * @returns {number[]} New scales.
 */
export function evenScales(scales) {
	if (!scales.length) return [];
	const sorted = [...scales].sort((a, b) => a - b);
	const cap = Math.max(1, sorted[Math.floor((sorted.length - 1) / 2)]) * AUTO_FIT.spread;
	return scales.map((k) => Math.min(k, cap));
}

/** Longest translation that stays readable under the Arabic (about five lines); longer ones are left out. */
export const TRANSLATION_MAX_CHARS = 220;

/**
 * Screens grouped by ayah, with the translation shown under each group ('' when it is too long).
 * @param {Record<string, any>} reel Normalized reel.
 * @returns {Array<{ first: number; last: number; startMs: number; endMs: number; text: string }>} One entry per run of screens of the same ayah.
 */
export function translationGroups(reel) {
	const texts = new Map((reel.source?.translations ?? []).map((/** @type {any} */ x) => [x.ayah, String(x.text ?? '')]));
	/** @type {Array<{ first: number; last: number; startMs: number; endMs: number; text: string; ayah: number }>} */
	const groups = [];
	reel.screens.forEach((/** @type {any} */ screen, /** @type {number} */ i) => {
		const ayah = screen.ayah ?? screen.words[0]?.ayah;
		const open = groups[groups.length - 1];
		if (open && open.ayah === ayah) {
			open.last = i;
			open.endMs = screen.endMs;
		} else groups.push({ first: i, last: i, startMs: screen.startMs, endMs: screen.endMs, ayah, text: texts.get(ayah) ?? '' });
	});
	return groups.map(({ ayah: _ayah, ...group }) => ({ ...group, text: group.text.length <= TRANSLATION_MAX_CHARS ? group.text : '' }));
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
	'gold-sweep': {
		label: 'Gold sweep',
		text: { font: 'QC Scheherazade Bold', sizePct: 5.6 },
		highlight: { style: 'sweep', color: '#facc15', scale: 1, glow: 8 },
		effects: { darken: 0.38, vignette: 0.45 }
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
	},
	'golden-hour': {
		label: 'Golden hour',
		text: { font: 'QC Amiri Quran', sizePct: 6.2, color: '#fff6e0' },
		highlight: { style: 'glow', color: '#ffd27a', scale: 1.06, glow: 18 },
		effects: { darken: 0.3, grade: { ...GRADES.golden }, vignette: 0.45, rays: { amount: 0.45 }, lightLeak: { amount: 0.35 }, particles: { type: 'dust', amount: 0.45, color: '#fff2cc' } }
	},
	'night-sky': {
		label: 'Night sky',
		text: { font: 'QC Nastaliq', sizePct: 5.4, color: '#eef2ff', lineHeight: 2.3 },
		highlight: { style: 'reveal', color: '#c7d2fe', glow: 14, scale: 1 },
		effects: { darken: 0.45, grade: { ...GRADES.night }, vignette: 0.6, particles: { type: 'stars', amount: 0.6, color: '#ffffff' } }
	},
	'rainy-window': {
		label: 'Rainy window',
		text: { font: 'QC Harmattan Bold', sizePct: 6, color: '#eef3f7' },
		highlight: { style: 'karaoke', color: '#bfe3ff', dim: 0.5, glow: 0, scale: 1 },
		effects: { darken: 0.42, grade: { ...GRADES.muted, warmth: -0.2 }, vignette: 0.5, fog: 0.3, particles: { type: 'rain', amount: 0.6, color: '#dfe8f5' } }
	},
	'first-snow': {
		label: 'First snow',
		text: { font: 'QC Mirza', sizePct: 6.4, color: '#ffffff' },
		highlight: { style: 'glow', color: '#cfe8ff', scale: 1.06, glow: 14 },
		effects: { darken: 0.35, grade: { ...GRADES.night, warmth: -0.15 }, vignette: 0.45, particles: { type: 'snow', amount: 0.55, color: '#ffffff' } }
	},
	fireflies: {
		label: 'Fireflies',
		text: { font: 'QC Scheherazade Bold', sizePct: 6, color: '#fbfbea' },
		highlight: { style: 'spotlight', color: '#e6ff8a', dim: 0.5, glow: 16, scale: 1.05 },
		effects: { darken: 0.5, grade: { ...GRADES.night, saturation: 0.7 }, vignette: 0.6, particles: { type: 'fireflies', amount: 0.55, color: '#e6ff8a' }, bloom: 0.25 }
	},
	'bold-pop': {
		label: 'Bold pop',
		text: { font: 'QC Lalezar', sizePct: 6.6, color: '#ffffff', lineHeight: 1.7 },
		highlight: { style: 'glow', color: '#ffe14d', scale: 1.14, glow: 22 },
		effects: { darken: 0.42, vignette: 0.5, particles: { type: 'bokeh', amount: 0.45, color: '#ffe2b0' } }
	},
	'ruqaa-ink': {
		label: 'Ruqaa ink',
		text: { font: 'QC Ruqaa Ink', sizePct: 6.6, lineHeight: 2 },
		highlight: { style: 'reveal', color: '#ffffff', glow: 0, scale: 1 },
		effects: { darken: 0.3, grade: { ...GRADES.autumn }, vignette: 0.5, lightLeak: { amount: 0.25 } },
		split: { maxChars: 18 }
	},
	'old-film': {
		label: 'Old film',
		text: { font: 'QC Katibeh', sizePct: 6.8, color: '#f5ecd6' },
		highlight: { style: 'none' },
		effects: { darken: 0.35, grade: { ...GRADES.autumn, saturation: 0.45 }, vignette: 0.7, grain: 0.3, flicker: 0.5, letterbox: 0.6 },
		split: { maxChars: 22 }
	},
	'clean-modern': {
		label: 'Clean modern',
		text: { font: 'QC Cairo', sizePct: 5.6, color: '#ffffff' },
		highlight: { style: 'karaoke', color: '#7dd3fc', dim: 0.45, glow: 0, scale: 1 },
		effects: { darken: 0.45, vignette: 0.3, letterbox: 0.35 }
	},
	'misty-morning': {
		label: 'Misty morning',
		text: { font: 'QC Amiri Quran', sizePct: 6.4, color: '#f4f6f2' },
		highlight: { style: 'none' },
		effects: { darken: 0.3, grade: { ...GRADES.muted }, vignette: 0.45, fog: 0.55, bloom: 0.2 },
		split: { maxChars: 22, minShotMs: 2500 }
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
	const next = deepMerge(defaultReel(), reel ?? {});
	next.text.font = RETIRED_FONTS[next.text.font] ?? next.text.font;
	return next;
}

/** @param {any} a @param {any} b @returns {boolean} Same JSON value, whatever the key order. */
export function sameValue(a, b) {
	if (Object.is(a, b)) return true;
	if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
	if (!isPlainObject(a) || !isPlainObject(b)) return false;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	return [...keys].every((k) => sameValue(a[k], b[k]));
}

/**
 * Combines two versions of a reel that were edited at the same time (the person in the editor, the
 * agent over MCP). Each field keeps the side that changed it; when both changed it, `mine` wins.
 * Arrays (screens, backgrounds, overlays) count as one field.
 * @param {Record<string, any>} base The version both started from.
 * @param {Record<string, any>} mine One edited version.
 * @param {Record<string, any>} theirs The other edited version.
 * @returns {Record<string, any>} New reel.
 */
export function mergeReel(base, mine, theirs) {
	const merge = (/** @type {any} */ b, /** @type {any} */ m, /** @type {any} */ o) => {
		if (sameValue(b, m)) return structuredClone(o);
		if (!isPlainObject(m) || !isPlainObject(o)) return structuredClone(m);
		/** @type {Record<string, any>} */
		const out = {};
		for (const key of new Set([...Object.keys(o), ...Object.keys(m)])) {
			const value = merge(isPlainObject(b) ? b[key] : undefined, m[key], o[key]);
			if (value !== undefined) out[key] = value;
		}
		return out;
	};
	const out = merge(base, mine, theirs);
	// Screens are built from the split settings: both come from the same side.
	const from = sameValue(base.screens, mine.screens) && sameValue(base.split?.maxChars, mine.split?.maxChars) ? theirs : mine;
	if (from.screens) out.screens = structuredClone(from.screens);
	if (from.split) out.split = { ...out.split, maxChars: from.split.maxChars };
	return out;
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
	next.text = { ...next.text, autoFit: true };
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
	if (!reel.backgrounds?.length) warnings.push('No photos yet, so the reel is black. Add photos in the Picture tab.');
	if (!FONTS.some((f) => f.family === reel.text?.font)) errors.push(`Unknown font ${reel.text?.font}. Choose a font in the Text tab.`);
	if (!HIGHLIGHT_STYLES.includes(reel.highlight?.style))
		errors.push(`Unknown highlight style ${reel.highlight?.style}. Choose one in the Highlight tab.`);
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
		warnings.push(`The reel lasts ${Math.round(reel.durationMs / 1000)} seconds. Reels work best between 15 and 30: make a new reel with fewer ayahs.`);
	if (reel.translation?.show) {
		const long = (reel.source?.translations ?? []).filter((/** @type {any} */ x) => String(x.text ?? '').length > TRANSLATION_MAX_CHARS);
		if (long.length)
			warnings.push(`The translation of ayah ${long.map((/** @type {any} */ x) => x.ayah).join(', ')} is too long to read under the Arabic, so it is not shown.`);
	}
	if (reel.text?.sizePct < 4) warnings.push('The text is under 4% of the height, hard to read on a phone. Raise Size in the Text tab.');
	return { ok: errors.length === 0, errors, warnings };
}
