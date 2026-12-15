import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	applyLook,
	AUDIO_BEDS,
	backgroundsAt,
	checkReel,
	currentWordIndex,
	defaultReel,
	deepMerge,
	FONTS,
	HIGHLIGHT_STYLES,
	LOOKS,
	motionTransform,
	normalizeReel,
	PARTICLES,
	planShots,
	resplitScreens,
	REVERBS,
	reverbImpulse,
	screenAt,
	wordState
} from '../shared/reel.js';
import { buildAudioFilter } from '../server/audio.mjs';
import { segmentationToScreens } from '../server/reels.mjs';

const screens = [
	{ startMs: 0, endMs: 3000, words: [{ text: 'a', startMs: 100, endMs: 900 }, { text: 'b', startMs: 1000, endMs: 2800 }] },
	{ startMs: 3000, endMs: 5000, words: [{ text: 'c', startMs: 3100, endMs: 4800 }] },
	{ startMs: 6000, endMs: 9000, words: [{ text: 'd', startMs: 6100, endMs: 8000 }] }
];

describe('screenAt', () => {
	it('finds the screen on screen at t, or -1 in gaps and after the end', () => {
		expect(screenAt(screens, 0)).toBe(0);
		expect(screenAt(screens, 2999)).toBe(0);
		expect(screenAt(screens, 3000)).toBe(1);
		expect(screenAt(screens, 5500)).toBe(-1);
		expect(screenAt(screens, 9000)).toBe(-1);
		expect(screenAt([], 10)).toBe(-1);
	});
});

describe('wordState / currentWordIndex', () => {
	const word = { startMs: 1000, endMs: 2000 };
	it('ramps the highlight in and out', () => {
		expect(wordState(word, 900, 100)).toEqual({ active: 0, recited: false, started: false });
		expect(wordState(word, 1050, 100).active).toBeCloseTo(0.5);
		expect(wordState(word, 1500, 100).active).toBe(1);
		expect(wordState(word, 2050, 100)).toMatchObject({ recited: true, active: 0.5 });
		expect(wordState(word, 2500, 100).active).toBe(0);
	});
	it('keeps the previous word current in a pause', () => {
		const words = screens[0].words;
		expect(currentWordIndex(words, 0)).toBe(0);
		expect(currentWordIndex(words, 950)).toBe(0);
		expect(currentWordIndex(words, 1000)).toBe(1);
	});
});

describe('backgroundsAt', () => {
	const bgs = [
		{ startMs: 0, endMs: 4000 },
		{ startMs: 4000, endMs: 8000 }
	];
	it('crossfades centred on the cut', () => {
		expect(backgroundsAt(bgs, 1000, 800).map((v) => v.index)).toEqual([0]);
		const mid = backgroundsAt(bgs, 4000, 800);
		expect(mid.map((v) => v.index)).toEqual([0, 1]);
		expect(mid[1].opacity).toBeCloseTo(0.5);
		expect(backgroundsAt(bgs, 4400, 800).map((v) => v.index)).toEqual([1]);
		expect(backgroundsAt(bgs, 9000, 800).map((v) => v.index)).toEqual([1]);
	});
	it('hard cuts with no crossfade', () => {
		expect(backgroundsAt(bgs, 3999, 0).map((v) => v.index)).toEqual([0]);
		expect(backgroundsAt(bgs, 4000, 0).map((v) => v.index)).toEqual([1]);
	});
});

describe('motionTransform', () => {
	it('never shows the image edge while panning', () => {
		for (const motion of ['pan-left', 'pan-right', 'pan-up', 'pan-down']) {
			for (const p of [0, 0.5, 1]) {
				const m = motionTransform(motion, p);
				const spare = (m.scale - 1) / 2; // image overflow on each side, share of the frame
				expect(Math.abs(m.x) * 1).toBeLessThanOrEqual(spare + 1e-9);
				expect(Math.abs(m.y) * 1).toBeLessThanOrEqual(spare + 1e-9);
			}
		}
	});
});

describe('planShots', () => {
	const many = Array.from({ length: 10 }, (_, i) => ({ startMs: i * 2000 }));
	it('cuts only on screen starts, at least minShotMs apart, and covers the reel', () => {
		const shots = planShots(many, 20000, ['a', 'b', 'c'], { minShotMs: 3500, seed: 3 });
		expect(shots[0].startMs).toBe(0);
		expect(shots[shots.length - 1].endMs).toBe(20000);
		for (let i = 1; i < shots.length; i++) {
			expect(shots[i].startMs).toBe(shots[i - 1].endMs);
			expect(shots[i].startMs - shots[i - 1].startMs).toBeGreaterThanOrEqual(3500);
			expect(many.some((s) => s.startMs === shots[i].startMs)).toBe(true);
			expect(shots[i].motion).not.toBe(shots[i - 1].motion);
		}
		expect(shots.map((s) => s.src).slice(0, 3)).toEqual(['a', 'b', 'c']);
	});
	it('is deterministic for a seed and empty without images', () => {
		expect(planShots(many, 20000, ['a'], { seed: 9 })).toEqual(planShots(many, 20000, ['a'], { seed: 9 }));
		expect(planShots(many, 20000, [])).toEqual([]);
	});
});

describe('looks and normalization', () => {
	it('every look uses a known font and highlight style', () => {
		for (const [name, look] of Object.entries(LOOKS)) {
			const reel = applyLook(defaultReel(), name);
			expect(FONTS.some((f) => f.family === reel.text.font), name).toBe(true);
			expect(HIGHLIGHT_STYLES).toContain(reel.highlight.style);
			expect(reel.look).toBe(name);
			expect(look.label).toBeTruthy();
		}
	});
	it('switching looks does not keep stale values from the previous look', () => {
		const inset = applyLook(defaultReel(), 'cinema-inset');
		expect(inset.frame.enabled).toBe(true);
		expect(applyLook(inset, 'pop').frame.enabled).toBe(false);
	});
	it('fills missing fields and merges deeply', () => {
		const reel = normalizeReel({ text: { font: 'QC Lateef' } });
		expect(reel.text.font).toBe('QC Lateef');
		expect(reel.text.shadow.blur).toBe(defaultReel().text.shadow.blur);
		expect(deepMerge({ a: [1, 2], b: { c: 1 } }, { a: [3], b: { d: 2 } })).toEqual({ a: [3], b: { c: 1, d: 2 } });
	});
	it('the JSON Schema lists the same fonts and styles as the code', () => {
		const schema = JSON.parse(readFileSync(new URL('../shared/reel.schema.json', import.meta.url), 'utf8'));
		expect(schema.properties.text.properties.font.enum).toEqual(FONTS.map((f) => f.family));
		expect(schema.properties.highlight.properties.style.enum).toEqual(HIGHLIGHT_STYLES);
		expect(schema.properties.audio.properties.bed.properties.type.enum).toEqual(AUDIO_BEDS);
		expect(schema.properties.audio.properties.reverb.properties.type.enum).toEqual(Object.keys(REVERBS));
		expect(schema.properties.effects.properties.particles.properties.type.enum).toEqual(Object.keys(PARTICLES));
	});
});

describe('checkReel', () => {
	it('accepts a complete reel and reports problems', () => {
		const good = normalizeReel({ durationMs: 9000, audio: { src: 'media/a.wav' }, screens, backgrounds: [{ src: 'x', startMs: 0, endMs: 9000 }] });
		expect(checkReel(good)).toMatchObject({ ok: true, errors: [] });
		const bad = normalizeReel({ durationMs: 4000, screens: [screens[1], screens[0]], text: { font: 'Comic Sans' } });
		const result = checkReel(bad);
		expect(result.ok).toBe(false);
		expect(result.errors.join(' ')).toMatch(/audio\.src/);
		expect(result.errors.join(' ')).toMatch(/overlaps/);
		expect(result.errors.join(' ')).toMatch(/Unknown font/);
		expect(result.errors.join(' ')).toMatch(/past durationMs/);
	});
});

describe('buildAudioFilter', () => {
	it('fades the voice and mixes a bed only when asked', () => {
		const reel = normalizeReel({ durationMs: 20000, audio: { src: 'a.wav', fadeInMs: 500, fadeOutMs: 1000 } });
		const plain = buildAudioFilter(reel, 1);
		expect(plain.filter).toContain('[1:a]');
		expect(plain.filter).toContain('afade=t=in:st=0:d=0.5');
		expect(plain.filter).toContain('afade=t=out:st=19:d=1');
		expect(plain.filter).not.toContain('anoisesrc');
		expect(plain.filter.endsWith(`[${plain.label}]`)).toBe(true);
		const rain = buildAudioFilter(deepMerge(reel, { audio: { bed: { type: 'rain', volume: 0.05 } } }), 1);
		expect(rain.filter).toContain('anoisesrc=d=20:c=pink');
		expect(rain.filter).toContain('amix=inputs=2');
	});
	it('loops a recorded ambience and adds the reverb as a convolution', () => {
		const reel = normalizeReel({ durationMs: 20000, audio: { src: 'a.wav', bed: { type: 'waves', volume: 0.06 }, reverb: { type: 'hall', mix: 0.3 } } });
		const out = buildAudioFilter(reel, 1, { irPath: '/tmp/ir.wav' });
		expect(out.inputs).toEqual([['-i', '/tmp/ir.wav'], ['-stream_loop', '-1', '-i', expect.stringMatching(/ambience\/waves\.ogg$/)]]);
		expect(out.filter).toContain('[vsend][2:a]afir=dry=1:wet=1:gtype=-1:irnorm=-1');
		expect(out.filter).toContain('volume=0.3[vwet]');
		expect(out.filter).toContain('[3:a]aresample');
		expect(out.filter).not.toContain('anoisesrc');
		const dry = buildAudioFilter(normalizeReel({ durationMs: 5000, audio: { src: 'a.wav', reverb: { type: 'hall', mix: 0.3 } } }), 1);
		expect(dry.filter).not.toContain('afir');
		expect(dry.inputs).toEqual([]);
	});
	it('makes the same unit-energy impulse every time', () => {
		expect(reverbImpulse('none', 44100)).toBeNull();
		for (const name of Object.keys(REVERBS).filter((n) => n !== 'none')) {
			const [l, r] = /** @type {[Float32Array, Float32Array]} */ (reverbImpulse(name, 44100));
			let e = 0;
			for (let i = 0; i < l.length; i++) e += l[i] * l[i] + r[i] * r[i];
			expect(e / 2).toBeCloseTo(1, 3);
			expect(reverbImpulse(name, 44100)?.[0][500]).toBe(l[500]);
		}
	});
});

describe('segmentationToScreens', () => {
	it('converts relative segment words to absolute screens with mushaf text', () => {
		const words = { 1: ['w1', 'w2', 'w3'] };
		const result = segmentationToScreens(
			{
				segments: [
					{ time_from: 0, time_to: 1.5, words: [['1:1:1', 0.1, 0.5], ['1:1:2', 0.6, 1.2]] },
					{ time_from: 1.5, time_to: 3, words: [['1:1:3', 0.1, 1.0]] }
				]
			},
			(ayah) => words[/** @type {1} */ (ayah)]
		);
		expect(result).toEqual([
			{ startMs: 0, endMs: 1500, ayah: 1, endsAyah: false, words: [{ text: 'w1', ayah: 1, word: 1, startMs: 100, endMs: 500 }, { text: 'w2', ayah: 1, word: 2, startMs: 600, endMs: 1200 }] },
			{ startMs: 1500, endMs: 3000, ayah: 1, endsAyah: true, words: [{ text: 'w3', ayah: 1, word: 3, startMs: 1600, endMs: 2500 }] }
		]);
	});
});

describe('resplitScreens', () => {
	// One ayah of 8 words, 600 ms each with 100 ms gaps, a long pause after word 4.
	const words = Array.from({ length: 8 }, (_, i) => ({
		text: ['قُلۡ', 'يَٰعِبَادِيَ', 'ٱلَّذِينَ', 'أَسۡرَفُواْ', 'عَلَىٰٓ', 'أَنفُسِهِمۡ', 'لَا', 'تَقۡنَطُواْ'][i],
		ayah: 53,
		word: i + 1,
		startMs: 1000 + i * 700 + (i >= 4 ? 800 : 0),
		endMs: 1600 + i * 700 + (i >= 4 ? 800 : 0)
	}));
	const reel = normalizeReel({
		durationMs: 8000,
		audio: { src: 'a.wav' },
		screens: [{ startMs: 0, endMs: 8000, ayah: 53, endsAyah: true, words }],
		backgrounds: [{ src: 'media/a.jpg', startMs: 0, endMs: 8000, motion: 'zoom-in' }]
	});

	it('splits into phrases at the pause, keeps every word and covers the ayah', () => {
		const out = resplitScreens(reel, { maxChars: 22 });
		expect(out.screens.length).toBeGreaterThan(1);
		expect(out.screens.flatMap((s) => s.words)).toEqual(words);
		expect(out.screens[0].startMs).toBe(0);
		expect(out.screens[out.screens.length - 1].endMs).toBe(8000);
		for (let i = 1; i < out.screens.length; i++) {
			expect(out.screens[i].startMs).toBe(out.screens[i - 1].endMs);
			// The change sits before the first word of the screen, in the pause.
			expect(out.screens[i].startMs).toBeLessThanOrEqual(out.screens[i].words[0].startMs);
			expect(out.screens[i].startMs).toBeGreaterThanOrEqual(out.screens[i - 1].words.at(-1).endMs);
		}
		expect(out.screens.map((s) => s.endsAyah)).toEqual(out.screens.map((_, i) => i === out.screens.length - 1));
		expect(out.split.maxChars).toBe(22);
		expect(checkReel(out).ok).toBe(true);
	});

	it('joins the phrases back into one screen per ayah with 0', () => {
		const phrases = resplitScreens(reel, { maxChars: 16 });
		const whole = resplitScreens(phrases, { maxChars: 0 });
		expect(whole.screens).toHaveLength(1);
		expect(whole.screens[0]).toMatchObject({ startMs: 0, endMs: 8000, endsAyah: true });
		expect(whole.screens[0].words).toEqual(words);
	});

	it('applying the phrase look re-splits; going back to pop restores longer screens', () => {
		const phrase = applyLook(reel, 'phrase');
		expect(phrase.split.maxChars).toBe(22);
		expect(phrase.screens.length).toBeGreaterThan(1);
		expect(phrase.highlight.style).toBe('none');
		const pop = applyLook(phrase, 'pop');
		expect(pop.split.maxChars).toBe(defaultReel().split.maxChars);
		expect(pop.screens.length).toBeLessThanOrEqual(phrase.screens.length);
	});
});
