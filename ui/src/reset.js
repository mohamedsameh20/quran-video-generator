// "Reset" for a panel section: puts the given reel paths back to the defaults of the reel's look
// (or the plain defaults without a look), so a reset never undoes the look the person chose.
import { applyLook, defaultReel, LOOKS } from '../../shared/reel.js';

/** @param {Record<string, any>} reel @returns {Record<string, any>} */
export function baseline(reel) {
	const plain = defaultReel();
	return reel.look && reel.look in LOOKS ? applyLook(plain, reel.look) : plain;
}

/** @param {any} obj @param {string} path */
const get = (obj, path) => path.split('.').reduce((v, k) => v?.[k], obj);

/** @param {Record<string, any>} reel @param {string[]} paths @returns {boolean} */
export function isDefault(reel, paths) {
	const base = baseline(reel);
	return paths.every((p) => JSON.stringify(get(reel, p)) === JSON.stringify(get(base, p)));
}

/** Sets each path of `reel` (a Svelte state proxy is fine) to its baseline value. @param {Record<string, any>} reel @param {string[]} paths */
export function resetPaths(reel, paths) {
	const base = baseline(reel);
	for (const path of paths) {
		const keys = path.split('.');
		const last = /** @type {string} */ (keys.pop());
		const parent = keys.reduce((v, k) => v[k], reel);
		parent[last] = structuredClone(get(base, path));
	}
}
