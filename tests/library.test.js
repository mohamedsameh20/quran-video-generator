import { describe, expect, it } from 'vitest';
import { hamming, slugify, suggestMoods } from '../server/library.mjs';
import { summarise } from '../server/taste.mjs';

describe('photo library', () => {
	it('names files from the meaningful words of a description', () => {
		expect(slugify('dark storm clouds over green hills and a red dirt road')).toBe('dark-storm-clouds-over-green-hills-red-dirt-road');
		expect(slugify('A lamp, on the window — at night!')).toBe('lamp-window-night');
		expect(slugify('')).toBe('photo');
		expect(slugify('word '.repeat(40)).length).toBeLessThanOrEqual(64);
	});

	it('measures perceptual-hash distance in bits', () => {
		expect(hamming('0000000000000000', '0000000000000000')).toBe(0);
		expect(hamming('0000000000000000', '000000000000000f')).toBe(4);
		expect(hamming('ffffffffffffffff', '0000000000000000')).toBe(64);
	});

	it('finds moods from the translation, best first, never none', () => {
		expect(suggestMoods('For indeed, with hardship will be ease. Ease and relief.')[0].mood).toBe('hope');
		expect(suggestMoods('The fire and the punishment of those who denied')[0].mood).toBe('warning');
		expect(suggestMoods('Say: He is Allah, the One')).toEqual([expect.objectContaining({ mood: 'calm', score: 0 })]);
	});
});

describe('taste', () => {
	it('keeps the person’s most frequent choice and the median of numbers, per mood', () => {
		const prefs = summarise([
			{ project: 'a', moods: ['hope'], field: 'text.sizePct', agent: 5.6, person: 6.4 },
			{ project: 'b', moods: ['hope'], field: 'text.sizePct', agent: 5.6, person: 6 },
			{ project: 'c', moods: ['hope'], field: 'text.sizePct', agent: 5.6, person: 7 },
			{ project: 'a', moods: ['hope'], field: 'look', agent: 'pop', person: 'phrase' },
			{ project: 'b', moods: ['warning'], field: 'look', agent: 'pop', person: 'phrase' },
			{ project: 'c', moods: ['warning'], field: 'look', agent: 'pop', person: 'cinematic-word' },
			{ project: 'd', moods: ['warning'], field: 'look', agent: 'pop', person: 'phrase' }
		]);
		expect(prefs.hope['text.sizePct']).toEqual({ value: 6.4, times: 3 });
		expect(prefs.warning.look).toEqual({ value: 'phrase', times: 2 });
		expect(prefs.any.look).toEqual({ value: 'phrase', times: 3 });
	});
});
