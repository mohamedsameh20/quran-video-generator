// Edits made at the same time (editor + agent), undo steps, auto-fit, translation and sweep.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyLook, AUTO_FIT, checkReel, defaultReel, evenScales, fitScale, FONTS, LOOKS, mergeReel, normalizeReel, sameValue, TRANSLATION_MAX_CHARS, translationGroups } from '../shared/reel.js';
import { wordCss } from '../shared/renderer.js';
import { splitAyahChunks } from '../shared/split.js';
import { History } from '../ui/src/history.js';

const word = (text, ayah, startMs, endMs) => ({ text, ayah, word: 1, startMs, endMs });
const content = {
	durationMs: 9000,
	audio: { src: 'media/a.wav' },
	source: { surah: 94, from: 5, to: 6, translations: [{ ayah: 5, text: 'With hardship' }, { ayah: 6, text: 'comes ease' }] },
	screens: [
		{ startMs: 0, endMs: 3000, ayah: 5, words: [word('a', 5, 0, 2000)] },
		{ startMs: 3000, endMs: 5000, ayah: 5, endsAyah: true, words: [word('b', 5, 3000, 4500)] },
		{ startMs: 5000, endMs: 9000, ayah: 6, endsAyah: true, words: [word('c', 6, 5000, 8000)] }
	]
};
const base = normalizeReel(content);

describe('mergeReel', () => {
	it('keeps the changes of both sides', () => {
		const mine = structuredClone(base);
		mine.text.sizePct = 7;
		const theirs = structuredClone(base);
		theirs.effects.grain = 0.33;
		theirs.highlight.color = '#00ff00';
		theirs.backgrounds = [{ src: 'media/x.jpg', startMs: 0, endMs: 9000 }];
		const out = mergeReel(base, mine, theirs);
		expect(out.text.sizePct).toBe(7);
		expect(out.effects.grain).toBe(0.33);
		expect(out.highlight.color).toBe('#00ff00');
		expect(out.backgrounds).toEqual(theirs.backgrounds);
	});
	it('prefers the person when both changed the same field, and keeps screens with their split', () => {
		const mine = structuredClone(base);
		mine.text.font = 'QC Lateef';
		mine.split.maxChars = 10;
		mine.screens = base.screens.slice(0, 2);
		const theirs = applyLook(base, 'phrase');
		const out = mergeReel(base, mine, theirs);
		expect(out.text.font).toBe('QC Lateef');
		expect(out.look).toBe('phrase');
		expect(out.split.maxChars).toBe(10);
		expect(out.screens).toEqual(mine.screens);
		// Only the agent touched the split: its screens and its setting.
		const other = structuredClone(base);
		other.text.color = '#eeeeee';
		expect(mergeReel(base, other, theirs)).toMatchObject({ split: { maxChars: 22 }, screens: theirs.screens, text: { color: '#eeeeee' } });
	});
	it('compares values whatever the key order', () => {
		expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
		expect(sameValue({ a: 1 }, { a: 1, b: null })).toBe(false);
		expect(sameValue([1, 2], [2, 1])).toBe(false);
	});
});

describe('undo history', () => {
	it('makes one step of a whole slider drag, however slow', () => {
		let now = 0;
		const h = new History(() => now);
		h.press();
		for (let i = 0; i < 25; i++) {
			h.record(`s${i}`);
			now += i === 10 ? 3000 : 16;
		}
		h.release();
		expect(h.step('undo', 's25')).toBe('s0');
		expect(h.step('undo', 's0')).toBeNull();
		expect(h.step('redo', 's0')).toBe('s25');
	});
	it('keeps two quick clicks apart and joins a burst of key presses', () => {
		let now = 0;
		const h = new History(() => now);
		h.press();
		h.record('a');
		h.release();
		now += 50;
		h.press();
		h.record('b');
		h.release();
		now += 5000;
		h.record('c');
		now += 100;
		h.record('d');
		expect(h.undoStack).toEqual(['a', 'b', 'c']);
	});
});

describe('updateReel', () => {
	const dir = mkdtempSync(join(tmpdir(), 'qr-test-'));
	/** @type {typeof import('../server/reels.mjs')} */
	let reels;
	beforeAll(async () => {
		process.env.QR_PROJECTS = dir;
		reels = await import('../server/reels.mjs');
		mkdirSync(join(dir, 'demo'));
		writeFileSync(join(dir, 'demo', 'reel.json'), JSON.stringify(content));
	});
	afterAll(() => rmSync(dir, { recursive: true, force: true }));

	it('refuses a save made from an old revision and sends the current reel', async () => {
		const first = await reels.loadReelRevision('demo');
		const agent = await reels.patchReel('demo', { look: 'gold-sweep', patch: { effects: { grain: 0.2 } } });
		expect(agent.rev).not.toBe(first.rev);
		expect(await reels.reelRevision('demo')).toBe(agent.rev);
		const stale = reels.updateReel('demo', () => first.reel, { baseRev: first.rev });
		await expect(stale).rejects.toMatchObject({ status: 409, body: { rev: agent.rev, reel: { look: 'gold-sweep' } } });
		expect((await reels.loadReel('demo')).effects.grain).toBe(0.2);
		const saved = await reels.updateReel('demo', () => agent.reel, { baseRev: agent.rev });
		expect(saved.rev).toBe(agent.rev);
	});
	it('runs simultaneous changes one after the other, losing none', async () => {
		await Promise.all(Array.from({ length: 8 }, (_, i) => reels.patchReel('demo', { patch: { marks: { [`m${i}`]: i } } })));
		expect(Object.keys((await reels.loadReel('demo')).marks)).toHaveLength(8);
	});
});

describe('auto-fit', () => {
	// A fake layout: a phrase `natural` px wide at scale 1, wrapping at 900 px, lines 200 px tall.
	const layout = (natural) => (k) => {
		const lines = Math.ceil((natural * k) / 900);
		return { lines, width: Math.min(900, (natural * k) / lines), height: lines * 200 * k };
	};
	const box = { width: 900, height: 880 };
	it('grows a phrase to the width without adding a line, up to the limit', () => {
		expect(fitScale(layout(700), box)).toBeCloseTo(900 / 700, 1);
		expect(layout(700)(fitScale(layout(700), box)).lines).toBe(1);
		expect(fitScale(layout(300), box)).toBe(AUTO_FIT.maxGrow);
	});
	it('shrinks a text that is too tall or a word that is too wide', () => {
		const long = fitScale(layout(5000), box);
		expect(long).toBeLessThan(1);
		expect(layout(5000)(long).height).toBeLessThanOrEqual(box.height + 1);
		expect(fitScale((k) => ({ lines: 1, width: 1200 * k, height: 100 }), box)).toBeCloseTo(0.75, 1);
	});
	it('keeps short phrases near the usual size and never enlarges one', () => {
		const even = evenScales([1.1, 1.2, 1.5, 1.15]);
		expect(Math.max(...even)).toBeCloseTo(1.15 * AUTO_FIT.spread);
		expect(even[0]).toBe(1.1);
		expect(evenScales([])).toEqual([]);
	});
	it('is on in every look and off in older reels', () => {
		expect(defaultReel().text.autoFit).toBe(false);
		expect(normalizeReel({ text: { font: 'QC Lateef' } }).text.autoFit).toBe(false);
		for (const name of Object.keys(LOOKS)) expect(applyLook(defaultReel(), name).text.autoFit, name).toBe(true);
	});
});

describe('translation', () => {
	it('holds one meaning over all the screens of an ayah', () => {
		expect(translationGroups(base)).toEqual([
			{ first: 0, last: 1, startMs: 0, endMs: 5000, text: 'With hardship' },
			{ first: 2, last: 2, startMs: 5000, endMs: 9000, text: 'comes ease' }
		]);
	});
	it('leaves out a meaning too long to read, and says so', () => {
		const long = structuredClone(base);
		long.translation.show = true;
		long.source.translations[1].text = 'x'.repeat(TRANSLATION_MAX_CHARS + 1);
		expect(translationGroups(long).map((g) => g.text)).toEqual(['With hardship', '']);
		expect(checkReel(long).warnings.join(' ')).toMatch(/translation of ayah 6 is too long/);
	});
	it('stays on when the look changes', () => {
		const shown = normalizeReel({ ...content, translation: { show: true } });
		expect(applyLook(shown, 'phrase').translation.show).toBe(true);
	});
});

describe('phrase splitting', () => {
	it('never separates illa from what it excepts (2:255)', () => {
		const words = 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلۡحَيُّ ٱلۡقَيُّومُۚ لَا تَأۡخُذُهُۥ سِنَةٞ وَلَا نَوۡمٞۚ'.split(' ');
		for (const maxChars of [16, 22, 28]) {
			const chunks = splitAyahChunks(words.map((text, i) => ({ text, startMs: i * 1000, endMs: i * 1000 + 1000 })), { maxChars });
			for (const [first] of chunks) expect([3, 4], `${maxChars}`).not.toContain(first);
		}
	});
});

describe('sweep highlight', () => {
	const reel = normalizeReel({ text: { color: '#ffffff' }, highlight: { style: 'sweep', color: '#ff0000', glow: 0, rampMs: 100 } });
	const w = { startMs: 1000, endMs: 2000 };
	it('moves the colour through the word, then keeps it', () => {
		expect(wordCss(reel, w, 900, false)).toMatchObject({ color: 'rgb(255, 255, 255)', backgroundImage: 'none', filter: 'none' });
		const edge = (t) => Number(/rgb\(255, 0, 0\) (-?[\d.]+)%/.exec(wordCss(reel, w, t, true).backgroundImage)?.[1]);
		expect(wordCss(reel, w, 1500, true).color).toBe('transparent');
		expect(edge(1200)).toBeLessThan(edge(1500));
		expect(edge(1500)).toBeLessThan(edge(1900));
		expect(wordCss(reel, w, 2000, true)).toMatchObject({ color: 'rgb(255, 0, 0)', backgroundImage: 'none' });
	});
	it('every style sets the same keys, so none leaks into the next', () => {
		const keys = (style, t) => Object.keys(wordCss(normalizeReel({ highlight: { style } }), w, t, true)).sort();
		for (const style of ['none', 'glow', 'single', 'karaoke', 'sweep']) expect(keys(style, 1500), style).toEqual(keys('color', 1500));
	});
});

describe('removed font', () => {
	it('is replaced in older reels', () => {
		expect(FONTS.some((f) => f.family === 'QC Reem Kufi Fun')).toBe(false);
		expect(normalizeReel({ text: { font: 'QC Reem Kufi Fun' } }).text.font).toBe('QC Reem Kufi');
	});
});
