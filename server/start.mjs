// "Start" from the mushaf picker: the whole first cut of a reel from an ayah range. The app makes
// the recitation, word timings and screens; then, when a coding agent is connected through MCP
// (waiting in `wait_for_start`), it hands the reel over: the agent picks and reviews photos,
// chooses the font, highlight and effects, checks preview frames and finishes. Without an agent
// the browser lets the person pick photos.
import { DEFAULT_RECITER } from '../shared/reel.js';
import { agentConnected, queueTask } from './agent.mjs';
import { libraryFor, photoSummary, suggestMoods } from './library.mjs';
import { passage } from './mushaf.mjs';
import { fetchRecitation, getWordTimings } from './pipeline.mjs';
import { createReel } from './reels.mjs';
import { tasteFor } from './taste.mjs';

/** Look used for the first build when the agent will choose the look. */
const BASE_LOOK = 'phrase';

/**
 * @param {{ surah: number; from: number; to: number; reciter?: string; look?: string }} args look "auto": the agent chooses.
 * @param {Record<string, any>} job The Start job (progress and log are shown in the browser).
 * @returns {Promise<{ id: string; check: unknown; agent: boolean; continueWith?: () => Promise<Record<string, unknown>> }>}
 */
export async function startReel(args, job) {
	const range = { surah: Number(args.surah), from: Number(args.from), to: Number(args.to) };
	const reciter = args.reciter ?? DEFAULT_RECITER;
	const auto = !args.look || args.look === 'auto';
	job.progress = { step: 'recitation', label: 'Downloading the recitation' };
	await fetchRecitation({ ...range, reciter, gap_ms: 0 });
	job.progress = { step: 'timings', label: 'Word timings' };
	const timings = await getWordTimings({ ...range, reciter });
	if (!timings.all_valid) {
		const bad = timings.ayahs.filter((a) => !a.valid);
		const repeats = bad.some((a) => a.attempts.some((/** @type {any} */ x) => x.errors?.includes('the reciter repeats part of this ayah')));
		throw new Error(
			`No reliable word timings for ayah ${bad.map((a) => a.ayah).join(', ')} with this reciter${repeats ? ' (he repeats part of it)' : ''}. Try another reciter, for example Al-Hussary`
		);
	}
	const text = passage(range);
	const translation = text.ayahs.map((a) => `(${a.ayah}) ${a.translation}`).join(' ');
	const moods = suggestMoods(translation);
	job.progress = { step: 'screens', label: 'Building the screens' };
	const created = await createReel({ ...range, reciter, look: auto ? BASE_LOOK : args.look, moods: moods.map((m) => m.mood) });
	job.project = created.id;

	if (!agentConnected()) return { id: created.id, check: created.check, agent: false };

	job.progress = { step: 'agent', label: 'Handing over to the agent' };
	const library = libraryFor(moods.map((m) => m.mood), 12).map(photoSummary);
	const taste = await tasteFor(moods.map((m) => m.mood)).catch(() => ({ hints: [], edits: 0 }));
	return {
		id: created.id,
		check: created.check,
		agent: true,
		continueWith: async () => {
			const { summary } = await queueTask({
				project: created.id,
				...range,
				reciter,
				look: auto ? null : String(args.look),
				passage: `${text.surah.name} ${range.surah}:${range.from}-${range.to}: ${translation}`,
				moods,
				library,
				taste: taste.hints,
				job
			});
			return { summary };
		}
	};
}
