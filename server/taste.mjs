// Learns the person's taste from their own edits: when the agent finishes a Start, the reel is
// snapshotted as projects/<id>/agent-cut.json; later the current reel.json is compared with it.
// What the person changed (look, font, size, highlight, vignette…) is summarised per mood and
// handed to the next Start task, so new reels begin closer to what they would choose anyway.
// The summary is also written to library/taste.json so it can be read and checked.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIBRARY_DIR } from './library.mjs';
import { writeJsonAtomic } from './pipeline.mjs';
import { listProjects, projectDir } from './reels.mjs';

/** Style fields compared (dot paths in reel.json). */
const FIELDS = [
	'look',
	'text.font',
	'text.sizePct',
	'text.autoFit',
	'text.color',
	'text.yPct',
	'highlight.style',
	'highlight.color',
	'effects.darken',
	'effects.vignette',
	'effects.grain',
	'effects.blurPx',
	'frame.enabled',
	'split.maxChars',
	'translation.show',
	'audio.bed.type',
	'audio.bed.volume',
	'audio.reverb.type',
	'audio.reverb.mix',
	'effects.particles.type',
	'effects.lightLeak.amount',
	'effects.rays.amount',
	'effects.fog',
	'effects.bloom',
	'effects.flicker',
	'effects.letterbox'
];

/** @param {any} obj @param {string} path */
const at = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** @param {string} id Snapshot the agent's version of a reel (called when the agent finishes). */
export function agentCutPath(id) {
	return join(projectDir(id), 'agent-cut.json');
}

/**
 * Every change the person made to agent-made reels.
 * @returns {Array<{ project: string; moods: string[]; field: string; agent: unknown; person: unknown }>}
 */
export function collectEdits() {
	const edits = [];
	for (const { id } of listProjects()) {
		const cutPath = agentCutPath(id);
		const reelPath = join(projectDir(id), 'reel.json');
		if (!existsSync(cutPath) || !existsSync(reelPath)) continue;
		try {
			const cut = JSON.parse(readFileSync(cutPath, 'utf8'));
			const now = JSON.parse(readFileSync(reelPath, 'utf8'));
			const moods = now.source?.moods ?? cut.source?.moods ?? [];
			for (const field of FIELDS) {
				const a = at(cut, field);
				const b = at(now, field);
				if (JSON.stringify(a) !== JSON.stringify(b)) edits.push({ project: id, moods, field, agent: a, person: b });
			}
		} catch {
			/* unreadable project: skipped */
		}
	}
	return edits;
}

/**
 * What the person prefers, per mood and overall: the value they chose most (text), or the
 * median of what they set (numbers).
 * @param {ReturnType<typeof collectEdits>} edits
 */
export function summarise(edits) {
	/** @type {Record<string, Record<string, unknown[]>>} */
	const byMood = {};
	for (const e of edits) for (const mood of [...e.moods, 'any']) ((byMood[mood] ??= {})[e.field] ??= []).push(e.person);
	/** @type {Record<string, Record<string, { value: unknown; times: number }>>} */
	const prefs = {};
	for (const [mood, fields] of Object.entries(byMood)) {
		prefs[mood] = {};
		for (const [field, values] of Object.entries(fields)) {
			if (values.every((v) => typeof v === 'number')) {
				const sorted = /** @type {number[]} */ (values).slice().sort((a, b) => a - b);
				prefs[mood][field] = { value: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100, times: values.length };
			} else {
				const counts = new Map();
				for (const v of values) counts.set(JSON.stringify(v), (counts.get(JSON.stringify(v)) ?? 0) + 1);
				const [best, times] = [...counts].sort((a, b) => b[1] - a[1])[0];
				prefs[mood][field] = { value: JSON.parse(best), times };
			}
		}
	}
	return prefs;
}

/**
 * Taste hints for a Start task, and library/taste.json refreshed.
 * @param {string[]} moods The passage's moods, best first.
 * @returns {Promise<{ hints: string[]; edits: number }>}
 */
export async function tasteFor(moods) {
	const edits = collectEdits();
	const prefs = summarise(edits);
	await writeJsonAtomic(join(LIBRARY_DIR, 'taste.json'), { updated: new Date().toISOString(), edits: edits.length, prefs, recent: edits.slice(-40) });
	const hints = [];
	const seen = new Set();
	for (const mood of [...moods, 'any']) {
		for (const [field, { value, times }] of Object.entries(prefs[mood] ?? {})) {
			if (seen.has(field)) continue;
			seen.add(field);
			hints.push(`${field} = ${JSON.stringify(value)} (the person changed it to this in ${times} reel${times > 1 ? 's' : ''}${mood === 'any' ? '' : ` with mood ${mood}`})`);
		}
	}
	return { hints, edits: edits.length };
}
