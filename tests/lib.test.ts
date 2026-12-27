import { describe, expect, it } from 'vitest';
import {
	BACKGROUND_MOTIONS,
	BACKGROUND_TRANSITIONS,
	buildPostCaption,
	buildSegmentation,
	contentHash,
	mentionsPeople,
	planBackgroundMotion,
	planClips,
	planSilenceTrim,
	quranAlignToWords,
	readSegmentationWords,
	sceneLayout,
	shiftWordTimings,
	slicePcmWithFades,
	splitAyahChunks,
	splitMushafWords,
	trimPausesInLongWords,
	validateWordTimings,
	wavHeader,
	zoompanExpressions
} from '../server/lib.mjs';

/**
 * Construit des timings contigus à partir de durées de mots.
 * @param {number[]} spansMs Durée de chaque mot.
 * @returns {{ startMs: number; endMs: number }[]} Timings.
 */
function contiguous(spansMs: number[]): { startMs: number; endMs: number }[] {
	let cursor = 500;
	return spansMs.map((span) => {
		const word = { startMs: cursor, endMs: cursor + span };
		cursor += span + 10;
		return word;
	});
}

describe('mcp lib', () => {
	it('ignores standalone waqf and hizb marks when counting Tanzil words', () => {
		expect(splitMushafWords('وَرَسُولَهُۥ ۚ سَيُصِيبُ')).toEqual(['وَرَسُولَهُۥ', 'سَيُصِيبُ']);
		expect(splitMushafWords('۞ إِنَّمَا ٱلسَّبِيلُ')).toEqual(['إِنَّمَا', 'ٱلسَّبِيلُ']);
	});

	it('maps quran-align segments to words, splitting multi-word and repairing swapped bounds', () => {
		const words = quranAlignToWords(
			[
				[0, 1, 1000, 2000],
				[1, 3, 2010, 4010],
				[3, 4, 6000, 4020]
			],
			5,
			26
		);
		expect(words[0]).toEqual({ startMs: 1026, endMs: 2026 });
		expect(words[1]).toEqual({ startMs: 2036, endMs: 3036 });
		expect(words[2]).toEqual({ startMs: 3036, endMs: 4036 });
		expect(words[3]).toEqual({ startMs: 4046, endMs: 6026 });
		expect(words[4]).toBeNull();
	});

	it('accepts plausible recitation timings, including a long madd', () => {
		const result = validateWordTimings(contiguous([1400, 1500, 4100, 1300, 1600, 1450]), {
			expectedCount: 6,
			durationMs: 20000
		});
		expect(result).toMatchObject({ ok: true, errors: [], maxSpanMs: 4100 });
	});

	it('rejects an ASR hallucination spanning many seconds on one word', () => {
		const result = validateWordTimings(contiguous([1300, 1400, 10740, 1350, 1360, 1380]), {
			expectedCount: 6,
			durationMs: 30000
		});
		expect(result.ok).toBe(false);
		expect(result.errors.join(' ')).toContain('word 3 spans 10.74s');
	});

	it('allows the elongated final word of an ayah but still caps it', () => {
		// Alafasy 1:7 : ٱلضَّآلِّينَ dure 5,68 s, soit 6x la médiane, en fin de verset.
		const spans = [710, 950, 910, 960, 610, 1070, 1020, 300];
		expect(
			validateWordTimings(contiguous([...spans, 5680]), { expectedCount: 9, durationMs: 20000 }).ok
		).toBe(true);
		expect(
			validateWordTimings(contiguous([...spans, 9000]), { expectedCount: 9, durationMs: 20000 }).ok
		).toBe(false);
		expect(
			validateWordTimings(contiguous([...spans.slice(0, 7), 5680, 300]), {
				expectedCount: 9,
				durationMs: 20000
			}).ok
		).toBe(false);
	});

	it('cuts a pause out of a long word, but not a repeated word', () => {
		// 8 kHz: voice, with silence where asked (ms).
		const recording = (totalMs: number, silent: [number, number][]) =>
			Int16Array.from({ length: totalMs * 8 }, (_, i) =>
				silent.some(([a, b]) => i / 8 >= a && i / 8 < b) ? 0 : 8000 * Math.sin(i / 3)
			);
		const words = [
			{ startMs: 0, endMs: 800 },
			{ startMs: 800, endMs: 1600 },
			{ startMs: 1600, endMs: 5400 },
			{ startMs: 5400, endMs: 6200 }
		];
		// Like Husary 2:255: the end of the word before, a long pause, then the word.
		expect(trimPausesInLongWords(words, recording(6200, [[1900, 4800]]), 8000)[2]).toEqual({ startMs: 4800, endMs: 5400 });
		// The reciter stops after the word.
		expect(trimPausesInLongWords(words, recording(6200, [[4600, 5400]]), 8000)[2]).toEqual({ startMs: 1600, endMs: 4600 });
		// Real voice on both sides, or no pause: unchanged.
		expect(trimPausesInLongWords(words, recording(6200, [[3000, 4000]]), 8000)).toEqual(words);
		expect(trimPausesInLongWords(words, recording(6200, []), 8000)).toEqual(words);
	});

	it('rejects missing, overlapping and out-of-range words', () => {
		const words = contiguous([1000, 1000, 1000]);
		words[2] = { startMs: words[1].startMs + 200, endMs: 99999 };
		const result = validateWordTimings([...words, null], { expectedCount: 4, durationMs: 5000 });
		expect(result.ok).toBe(false);
		expect(result.errors).toEqual(
			expect.arrayContaining([
				'word 4 has no timing',
				'word 3 overlaps the previous word (not monotonic)',
				expect.stringContaining('word 3 ends after the ayah audio')
			])
		);
	});

	it('builds QuranCaption segmentation JSON with segment-relative word seconds', () => {
		const segmentation = buildSegmentation(9, [
			{ ayah: 90, offsetMs: 0, durationMs: 3000, words: contiguous([1000, 1000]) },
			{ ayah: 91, offsetMs: 3000, durationMs: 2500, words: contiguous([800]) }
		]);
		expect(segmentation.segments[1]).toEqual({
			segment: 2,
			time_from: 3,
			time_to: 5.5,
			ref_from: '9:91:1',
			ref_to: '9:91:1',
			matched_text: '',
			confidence: 1,
			words: [['9:91:1', 0.5, 1.3]]
		});
		const roundTrip = readSegmentationWords(
			segmentation as Parameters<typeof readSegmentationWords>[0]
		);
		expect(roundTrip[0]).toMatchObject({ ref: '9:90:1', offsetMs: 0, durationMs: 3000 });
		expect(roundTrip[0].words).toEqual(contiguous([1000, 1000]));
	});

	it('splits a long ayah into phrase screens at waqf marks and away from joined words', () => {
		// 9:94 (QPC), timings contigus sauf les pauses réelles après les deux marques ۚ.
		const texts =
			'يَعۡتَذِرُونَ إِلَيۡكُمۡ إِذَا رَجَعۡتُمۡ إِلَيۡهِمۡۚ قُل لَّا تَعۡتَذِرُواْ لَن نُّؤۡمِنَ لَكُمۡ قَدۡ نَبَّأَنَا ٱللَّهُ مِنۡ أَخۡبَارِكُمۡۚ وَسَيَرَى ٱللَّهُ عَمَلَكُمۡ وَرَسُولُهُۥ ثُمَّ تُرَدُّونَ إِلَىٰ عَٰلِمِ ٱلۡغَيۡبِ وَٱلشَّهَٰدَةِ فَيُنَبِّئُكُم بِمَا كُنتُمۡ تَعۡمَلُونَ'.split(
				' '
			);
		let cursor = 0;
		const words = texts.map((text, index) => {
			const word = { text, startMs: cursor, endMs: cursor + 700 };
			cursor += 700 + (index === 4 || index === 15 ? 1500 : 0);
			return word;
		});
		const chunks = splitAyahChunks(words, { maxChars: 42 });
		const screens = chunks.map(([first, last]) => texts.slice(first, last + 1).join(' '));
		// Coupure sur les deux waqf, jamais devant un mot en hamzat al-waṣl (ٱ) ni après « إِلَىٰ ».
		expect(chunks.some(([, last]) => last === 4)).toBe(true);
		expect(chunks.some(([, last]) => last === 15)).toBe(true);
		for (const [first] of chunks.slice(1)) expect(texts[first].startsWith('ٱ')).toBe(false);
		expect(screens.some((screen) => screen.endsWith('عَٰلِمِ'))).toBe(false);
		expect(chunks.flatMap(([first, last]) => [first, last])).toEqual(
			chunks.flatMap(([first, last]) => [first, last]).sort((a, b) => a - b)
		);
		expect(chunks[0][0]).toBe(0);
		expect(chunks.at(-1)?.[1]).toBe(texts.length - 1);
		// Un verset court reste sur un seul écran.
		expect(splitAyahChunks(words.slice(0, 3), { maxChars: 42 })).toEqual([[0, 2]]);
	});

	it('emits one segment per screen and regroups them per ayah when read back', () => {
		const words = contiguous([600, 600, 600, 600]);
		const segmentation = buildSegmentation(
			2,
			[
				{
					ayah: 5,
					offsetMs: 10000,
					durationMs: 3500,
					words,
					texts: ['ٱلَّذِينَ', 'يُؤۡمِنُونَۚ', 'وَبِٱلۡأٓخِرَةِ', 'يُوقِنُونَ']
				}
			],
			{ maxChars: 20 }
		);
		expect(segmentation.segments.map((segment) => segment.ref_from)).toEqual(['2:5:1', '2:5:3']);
		const [first, second] = segmentation.segments as Array<{
			time_from: number;
			time_to: number;
			words: Array<[string, number, number]>;
		}>;
		// Changement d'écran dans la pause, au plus tard au début du mot suivant.
		expect(first.time_to).toBe(second.time_from);
		expect(second.time_from * 1000).toBeLessThanOrEqual(10000 + words[2].startMs);
		expect(second.time_from * 1000).toBeGreaterThanOrEqual(10000 + words[1].endMs);
		expect(second.words[0][1]).toBeGreaterThanOrEqual(0);
		const [ayah] = readSegmentationWords(
			segmentation as Parameters<typeof readSegmentationWords>[0]
		);
		expect(ayah).toMatchObject({ ref: '2:5:1', offsetMs: 10000, durationMs: 3500 });
		expect(ayah.words).toEqual(words);
	});

	it('plans varied but deterministic background motion per video', () => {
		const plan = planBackgroundMotion(9, 1234);
		expect(plan).toEqual(planBackgroundMotion(9, 1234));
		expect(BACKGROUND_TRANSITIONS).toContain(plan.transition);
		expect(plan.motions).toHaveLength(9);
		for (let i = 1; i < plan.motions.length; i++) {
			expect(plan.motions[i]).not.toBe(plan.motions[i - 1]);
		}
		// Les six premiers plans utilisent chaque mouvement une fois.
		expect(new Set(plan.motions.slice(0, 6))).toEqual(new Set(BACKGROUND_MOTIONS));
		const others = Array.from({ length: 20 }, (_, seed) => planBackgroundMotion(6, seed));
		expect(new Set(others.map((other) => other.motions.join())).size).toBeGreaterThan(1);
		expect(new Set(others.map((other) => other.transition)).size).toBeGreaterThan(1);
	});

	it('keeps every zoompan window inside the enlarged frame', () => {
		for (const motion of BACKGROUND_MOTIONS) {
			const { z, x, y } = zoompanExpressions(motion, 300);
			for (const on of [0, 150, 299, 400]) {
				const evaluate = (expression: string, zoom = 1) =>
					Function(
						'on',
						'zoom',
						'iw',
						'ih',
						'min',
						`return ${expression}`
					)(on, zoom, 1350, 2400, Math.min) as number;
				const zoom = evaluate(z);
				expect(zoom).toBeGreaterThanOrEqual(1);
				expect(zoom).toBeLessThanOrEqual(1.15);
				const left = evaluate(x, zoom);
				const top = evaluate(y, zoom);
				expect(left).toBeGreaterThanOrEqual(-1e-9);
				expect(top).toBeGreaterThanOrEqual(-1e-9);
				expect(left + 1350 / zoom).toBeLessThanOrEqual(1350 + 1e-6);
				expect(top + 2400 / zoom).toBeLessThanOrEqual(2400 + 1e-6);
			}
		}
	});

	it('lays out crossfaded scenes so the background lasts exactly the recitation', () => {
		const starts = [0, 36571, 82390, 130926, 167602];
		const total = 223399;
		const fade = 800;
		const { lengthsMs, offsetsMs } = sceneLayout(starts, total, fade);
		const sum = lengthsMs.reduce((a, b) => a + b, 0);
		expect(sum - (starts.length - 1) * fade).toBe(total);
		expect(offsetsMs).toEqual(starts.slice(1).map((start) => start - fade / 2));
		expect(sceneLayout([0], 5000, fade).lengthsMs).toEqual([5000]);
	});

	it('trims long silences at ayah edges but keeps a breath around the voice', () => {
		const rate = 1000; // 1 échantillon par ms
		// 1,5 s de silence (bruit à -60 dBFS), 2 s de voix, 4 s de silence.
		const samples = new Int16Array(7500);
		samples.forEach((_, index) => (samples[index] = index % 2 ? 30 : -30));
		for (let index = 1500; index < 3500; index++) samples[index] = index % 2 ? 8000 : -8000;
		expect(planSilenceTrim(samples, rate, { keepLeadMs: 300, keepTrailMs: 500 })).toEqual({
			start: 1200,
			end: 4000
		});
		// Pas de silence à couper : le fichier reste entier.
		expect(planSilenceTrim(samples.subarray(1500, 3500), rate)).toEqual({ start: 0, end: 2000 });
		// Fichier muet : rien n'est coupé.
		expect(planSilenceTrim(new Int16Array(500), rate)).toEqual({ start: 0, end: 500 });
	});

	it('fades only the edges that were cut', () => {
		const samples = new Int16Array(100).fill(1000);
		const middle = slicePcmWithFades(samples, { start: 10, end: 90 }, 10);
		expect(middle.length).toBe(80);
		expect([middle[0], middle[5], middle[40], middle[74], middle[79]]).toEqual([
			0, 500, 1000, 500, 0
		]);
		const head = slicePcmWithFades(samples, { start: 0, end: 50 }, 10);
		expect([head[0], head[49]]).toEqual([1000, 0]);
	});

	it('shifts word timings onto the trimmed ayah', () => {
		const words = [
			{ start_ms: 0, end_ms: 1900 },
			{ start_ms: 1900, end_ms: 2600 },
			{ start_ms: 2600, end_ms: 9000 }
		];
		expect(shiftWordTimings(words, 1500, 6000)).toEqual([
			{ startMs: 0, endMs: 400 },
			{ startMs: 400, endMs: 1100 },
			{ startMs: 1100, endMs: 6000 }
		]);
		expect(shiftWordTimings(words, 0, 9000)[2]).toEqual({ startMs: 2600, endMs: 9000 });
	});

	it('plans reel-length clips at ayah boundaries with balanced durations', () => {
		// 9:90-94 Husary après coupe des silences.
		const durations = [31160, 44460, 47210, 34430, 53720];
		const clips = planClips(durations, 89500);
		expect(clips.map((c) => [c.first, c.last])).toEqual([
			[0, 1],
			[2, 3],
			[4, 4]
		]);
		expect(clips.every((c) => c.durationMs <= 89500)).toBe(true);
		// Équilibre : deux clips égaux plutôt qu'un plein et un court.
		expect(planClips([45000, 45000, 45000, 45000], 100000).map((c) => c.durationMs)).toEqual([
			90000, 90000
		]);
		expect(planClips([30000, 30000, 30000], 90000)).toEqual([
			{ first: 0, last: 2, durationMs: 90000 }
		]);
		expect(planClips([10000, 10000, 10000, 10000, 10000], 40000).map((c) => c.durationMs)).toEqual([
			30000, 20000
		]);
		// Un verset plus long que la limite reste seul, et ses voisins restent sous la limite.
		expect(planClips([5000, 200000, 5000], 90000).map((c) => [c.first, c.last])).toEqual([
			[0, 0],
			[1, 1],
			[2, 2]
		]);
		expect(planClips([50000, 50000, 200000], 90000).map((c) => c.durationMs)).toEqual([
			50000, 50000, 200000
		]);
		expect(planClips([], 90000)).toEqual([]);
	});

	it('writes a post caption with the range, reciter, translation and hashtags', () => {
		const caption = buildPostCaption({
			surah: 1,
			from: 1,
			to: 2,
			surahName: 'Al-Faatiha',
			surahNameArabic: 'سُورَةُ ٱلْفَاتِحَةِ',
			reciterName: 'Mishary Alafasi',
			translations: [
				{ ayah: 1, text: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.' },
				{ ayah: 2, text: null }
			],
			translationName: 'Saheeh International',
			credits: ['Audio: EveryAyah', 'Word timings: quran-align (CC BY 4.0)']
		});
		expect(caption).toBe(
			[
				'Surah Al-Faatiha (سورة الفاتحة) 1:1-2',
				'Recitation: Mishary Alafasi',
				'',
				'(1) In the name of Allah, the Entirely Merciful, the Especially Merciful.',
				'— Saheeh International',
				'',
				'Credits: Audio: EveryAyah · Word timings: quran-align (CC BY 4.0)',
				'',
				'#Quran #القرآن_الكريم #QuranRecitation #AlFaatiha #سورة_الفاتحة',
				''
			].join('\n')
		);
		expect(
			buildPostCaption({ surah: 9, from: 90, to: 90, surahName: 'At-Tawba', reciterName: 'X' })
		).toBe(
			'Surah At-Tawba 9:90\nRecitation: X\n\n#Quran #القرآن_الكريم #QuranRecitation #AtTawba\n'
		);
	});

	it('writes a valid PCM WAV header', () => {
		const header = wavHeader(88200, 44100, 1);
		expect(header.length).toBe(44);
		expect(header.toString('ascii', 0, 4)).toBe('RIFF');
		expect(header.readUInt32LE(40)).toBe(88200);
		expect(header.readUInt32LE(28)).toBe(88200);
	});

	it('hashes JSON independently of key order and filters people from backgrounds', () => {
		expect(contentHash({ a: 1, b: [2, { c: 3, d: 4 }] })).toBe(
			contentHash({ b: [2, { d: 4, c: 3 }], a: 1 })
		);
		expect(mentionsPeople('green forest, mountain lake')).toBe(false);
		expect(mentionsPeople('Woman walking in a forest')).toBe(true);
	});
});
