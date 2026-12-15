// Hand-off between the browser's Start button and the coding agent (OpenCode, Claude Code…) that
// is connected through MCP. The agent long-polls `wait_for_start`; Start queues a task once the
// recitation, timings and screens exist; the agent picks photos and the look, reports progress
// and finishes the task; the browser follows it all through the Start job.

import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { projectDir } from './reels.mjs';

/** @typedef {{ id: string; project: string; surah: number; from: number; to: number; reciter: string; look: string | null; passage: string; moods: Array<{ mood: string; queries: string[] }>; library: Array<Record<string, any>>; taste: string[]; job: Record<string, any>; taken: number | null; touched: number; resolve: (r: any) => void; reject: (e: Error) => void }} Task */

/** Agent polls older than this mean no agent is listening. */
const ALIVE_MS = 75_000;
/** A taken task with no news for this long is given up. */
const STALE_MS = 12 * 60_000;

let lastPoll = 0;
let polling = 0;
/** @type {Task[]} */
const queue = [];
/** @type {Map<string, Task>} */
const active = new Map();
/** @type {Array<(t: Task) => void>} */
const waiters = [];
let counter = 0;

/** Whether an agent is waiting for Start (polling now or a moment ago). */
export const agentConnected = () => polling > 0 || Date.now() - lastPoll < ALIVE_MS;

/** Liveness details for the status route. */
export const agentStatus = () => ({ connected: agentConnected(), waiting: polling, last_poll_s: lastPoll ? Math.round((Date.now() - lastPoll) / 1000) : null });

/**
 * Queues a task for the agent and resolves when it finishes it.
 * @param {Omit<Task, 'id' | 'taken' | 'touched' | 'resolve' | 'reject'>} fields
 * @returns {Promise<{ summary: string }>}
 */
export function queueTask(fields) {
	return new Promise((resolve, reject) => {
		const task = /** @type {Task} */ ({ ...fields, id: `task-${Date.now().toString(36)}-${++counter}`, taken: null, touched: Date.now(), resolve, reject });
		fields.job.log = [];
		const waiter = waiters.shift();
		if (waiter) waiter(task);
		else queue.push(task);
	});
}

/** @param {Task} task */
function take(task) {
	task.taken = Date.now();
	task.touched = Date.now();
	active.set(task.id, task);
	task.job.progress = { step: 'agent', label: 'The agent started' };
	return task;
}

/**
 * The agent asks for the next task, waiting up to `seconds` (or until `signal` aborts: the
 * agent's connection closed, so no task may be handed to it).
 * @param {number} seconds
 * @param {AbortSignal} [signal]
 * @returns {Promise<Task | null>}
 */
export async function nextTask(seconds, signal) {
	lastPoll = Date.now();
	const ready = queue.shift();
	if (ready) return take(ready);
	polling++;
	try {
		const task = await new Promise((resolve) => {
			const waiter = (/** @type {Task} */ t) => {
				clearTimeout(timer);
				resolve(t);
			};
			const stop = () => {
				clearTimeout(timer);
				const i = waiters.indexOf(waiter);
				if (i >= 0) waiters.splice(i, 1);
				resolve(null);
			};
			const timer = setTimeout(stop, seconds * 1000);
			signal?.addEventListener('abort', stop, { once: true });
			waiters.push(waiter);
		});
		return task ? take(task) : null;
	} finally {
		polling--;
		lastPoll = Date.now();
	}
}

/** @param {string} id */
function get(id) {
	const task = active.get(id);
	if (!task) throw Object.assign(new Error(`No active task "${id}" (finished, cancelled or unknown)`), { status: 404 });
	task.touched = Date.now();
	return task;
}

/** The agent reports a step; the browser shows it. @param {string} id @param {string} message */
export function reportProgress(id, message) {
	const task = get(id);
	const text = String(message).slice(0, 200);
	task.job.log.push({ at: Date.now(), text });
	task.job.progress = { step: 'agent', label: text };
	return { ok: true };
}

/**
 * The agent is done. Its version of the reel is kept as agent-cut.json: the person's later edits
 * are compared with it to learn their taste (server/taste.mjs).
 * @param {string} id @param {string} summary
 */
export async function finishTask(id, summary) {
	const task = get(id);
	await copyFile(join(projectDir(task.project), 'reel.json'), join(projectDir(task.project), 'agent-cut.json'));
	active.delete(id);
	task.resolve({ summary: String(summary ?? '').slice(0, 1000) });
	return { ok: true };
}

/** @param {string} id @param {string} reason */
export function failTask(id, reason) {
	const task = get(id);
	active.delete(id);
	task.reject(new Error(`The agent stopped: ${reason}`));
	return { ok: true };
}

/** Cancels the task of a job (the browser's Cancel), wherever it is. @param {Record<string, any>} job */
export function cancelTaskOf(job) {
	const queued = queue.findIndex((t) => t.job === job);
	const task = queued >= 0 ? queue.splice(queued, 1)[0] : [...active.values()].find((t) => t.job === job);
	if (!task) return;
	active.delete(task.id);
	task.reject(new Error('Cancelled'));
}

// Tasks whose agent went quiet fail, so the browser is not left waiting forever.
setInterval(() => {
	for (const task of active.values()) {
		if (Date.now() - task.touched > STALE_MS) {
			active.delete(task.id);
			task.reject(new Error('The agent stopped answering. The reel is saved: open it and finish it by hand.'));
		}
	}
}, 30_000).unref();
