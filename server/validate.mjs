// Checks an exported reel: streams, size, duration, loudness, and one frame per screen taken in
// the middle of a word so the agent (or a person) can see that the right word is highlighted.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkReel } from '../shared/reel.js';
import { measureLoudness, run } from './pipeline.mjs';
import { loadReel, projectDir } from './reels.mjs';

/**
 * @param {string} id Project id.
 * @param {{ maxFrames?: number }} [options] Number of check frames (default 6).
 * @returns {Promise<Record<string, any>>} Report; `images` holds base64 JPEGs of the check frames.
 */
export async function validateExport(id, options = {}) {
	const reel = await loadReel(id);
	const path = join(projectDir(id), 'out', 'reel.mp4');
	const errors = [...checkReel(reel).errors];
	const warnings = [...checkReel(reel).warnings];
	if (!existsSync(path)) return { ok: false, errors: [...errors, 'not exported yet (out/reel.mp4 missing)'], warnings };

	const probe = JSON.parse((await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', path])).stdout.toString());
	const video = probe.streams.find((/** @type {any} */ s) => s.codec_type === 'video');
	const audio = probe.streams.find((/** @type {any} */ s) => s.codec_type === 'audio');
	const durationMs = Math.round(Number(probe.format.duration) * 1000);
	const { width, height } = reel.format;
	if (!video) errors.push('no video stream');
	else if (video.width !== width || video.height !== height) errors.push(`resolution ${video.width}x${video.height}, expected ${width}x${height}`);
	if (!audio) errors.push('no audio stream');
	if (Math.abs(durationMs - reel.durationMs) > 200) errors.push(`duration ${durationMs} ms, expected ${reel.durationMs} ms`);
	const loudness = audio ? await measureLoudness(path) : null;
	if (loudness !== null && (loudness < -18 || loudness > -10)) warnings.push(`loudness ${loudness} LUFS (reels sit around -14)`);

	// One frame per screen, in the middle of its middle word, spread over the reel.
	const maxFrames = options.maxFrames ?? 6;
	const step = Math.max(1, reel.screens.length / maxFrames);
	/** @type {Array<{ ms: number; label: string }>} */
	const points = [];
	for (let k = 0; k < reel.screens.length && points.length < maxFrames; k += step) {
		const screen = reel.screens[Math.floor(k)];
		const index = Math.floor(screen.words.length / 2);
		const word = screen.words[index];
		const expect = reel.highlight.style === 'none' ? 'screen text visible' : `"${word.text}" (word ${index + 1}/${screen.words.length}) is the current word`;
		points.push({ ms: Math.round((word.startMs + word.endMs) / 2), label: `screen ${Math.floor(k) + 1}: ${expect}` });
	}
	const dir = join(projectDir(id), 'out', 'check');
	await mkdir(dir, { recursive: true });
	const frames = [];
	for (const point of points) {
		const out = join(dir, `${String(point.ms).padStart(6, '0')}.jpg`);
		await run('ffmpeg', ['-v', 'error', '-y', '-ss', (point.ms / 1000).toFixed(3), '-i', path, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', out]);
		frames.push({ ...point, path: out, data: (await readFile(out)).toString('base64') });
	}
	return {
		ok: errors.length === 0,
		errors,
		warnings,
		specs: {
			width: video?.width,
			height: video?.height,
			video_codec: video?.codec_name,
			audio_codec: audio?.codec_name,
			duration_ms: durationMs,
			loudness_lufs: loudness,
			size_mb: +(Number(probe.format.size) / 1e6).toFixed(1)
		},
		frames: frames.map(({ ms, label, path: p }) => ({ ms, label, path: p })),
		images: frames.map((f) => f.data)
	};
}
