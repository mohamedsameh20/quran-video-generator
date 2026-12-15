// Audio chain of the export: recitation with fades, volume and an optional reverb (convolution
// with the impulse response from shared/reel.js), plus an optional bed under it: generated noise
// or a recorded ambience loop. The editor mirrors the same settings with WebAudio (ui/src/player.js).

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AMBIENCE, AMBIENCE_GAIN, BED_FILTERS, reverbImpulse } from '../shared/reel.js';

export const AMBIENCE_DIR = join(import.meta.dirname, '..', 'assets', 'ambience');
const RATE = 44100;

/**
 * FFmpeg filter graph for the audio of a reel. Input `inputIndex` must be the recitation; the
 * extra inputs it needs (ambience loop, impulse response) follow it, in the order of `inputs`.
 * @param {Record<string, any>} reel Normalized reel.
 * @param {number} inputIndex FFmpeg input index of the recitation.
 * @param {{ irPath?: string }} [files] Impulse response WAV (see writeImpulse) when a reverb is on.
 * @returns {{ filter: string; label: string; inputs: string[][] }} Filter graph, its output label
 *   and the FFmpeg arguments of the extra inputs.
 */
export function buildAudioFilter(reel, inputIndex, files = {}) {
	const d = reel.durationMs / 1000;
	const { volume, fadeInMs, fadeOutMs, bed, reverb } = reel.audio;
	/** @type {string[][]} */
	const inputs = [];
	const next = () => inputIndex + inputs.length;
	const parts = [];

	const voice = [`[${inputIndex}:a]aresample=${RATE}`, `aformat=channel_layouts=stereo`, `volume=${num(volume)}`];
	if (fadeInMs > 0) voice.push(`afade=t=in:st=0:d=${num(fadeInMs / 1000)}`);
	voice.push(`apad`, `atrim=0:${num(d)}`);
	const wet = reverb && reverb.type !== 'none' && reverb.mix > 0 && files.irPath;
	if (wet) {
		inputs.push(['-i', /** @type {string} */ (files.irPath)]);
		const ir = next();
		parts.push(
			`${voice.join(',')},asplit=2[vdry][vsend]`,
			// afir's "dry" scales the input of the convolution (0 would silence it), not a dry mix.
			`[vsend][${ir}:a]afir=dry=1:wet=1:gtype=-1:irnorm=-1:maxir=12,volume=${num(reverb.mix)}[vwet]`,
			`[vdry][vwet]amix=inputs=2:normalize=0:duration=first${fadeOut(fadeOutMs, d)}[voice]`
		);
	} else {
		parts.push(`${voice.join(',')}${fadeOut(fadeOutMs, d)}[voice]`);
	}

	const fade = Math.min(1.5, d / 4);
	const bedFades = `afade=t=in:st=0:d=${num(fade)},afade=t=out:st=${num(d - fade)}:d=${num(fade)}`;
	const spec = BED_FILTERS[/** @type {keyof typeof BED_FILTERS} */ (bed?.type)];
	if (bed?.volume > 0 && spec) {
		parts.push(
			[
				`anoisesrc=d=${num(d)}:c=${spec.color}:r=${RATE}:a=0.5:s=7`,
				`highpass=f=${spec.highpass}`,
				`lowpass=f=${spec.lowpass}`,
				`aformat=channel_layouts=stereo`,
				`volume=${num(bed.volume * spec.gain)}`,
				bedFades
			].join(',') + '[bed]'
		);
	} else if (bed?.volume > 0 && bed.type in AMBIENCE) {
		inputs.push(['-stream_loop', '-1', '-i', join(AMBIENCE_DIR, `${bed.type}.ogg`)]);
		parts.push(
			[`[${next()}:a]aresample=${RATE}`, `aformat=channel_layouts=stereo`, `atrim=0:${num(d)}`, `asetpts=PTS-STARTPTS`, `volume=${num(bed.volume * AMBIENCE_GAIN)}`, bedFades].join(',') +
				'[bed]'
		);
	} else {
		return { filter: parts.join(';').replace(/\[voice\]$/, '[aout]'), label: 'aout', inputs };
	}
	parts.push(`[voice][bed]amix=inputs=2:normalize=0:duration=first[aout]`);
	return { filter: parts.join(';'), label: 'aout', inputs };
}

/** @param {number} fadeOutMs @param {number} d */
function fadeOut(fadeOutMs, d) {
	return fadeOutMs > 0 ? `,afade=t=out:st=${num(Math.max(0, d - fadeOutMs / 1000))}:d=${num(fadeOutMs / 1000)}` : '';
}

/**
 * Writes the reverb's impulse response as a 32-bit float stereo WAV.
 * @param {string} name Key of REVERBS.
 * @param {string} path Output file.
 * @returns {Promise<string | null>} The path, or null when the reverb is none.
 */
export async function writeImpulse(name, path) {
	const ir = reverbImpulse(name, RATE);
	if (!ir) return null;
	const [l, r] = ir;
	const data = Buffer.alloc(l.length * 8);
	for (let i = 0; i < l.length; i++) {
		data.writeFloatLE(l[i], i * 8);
		data.writeFloatLE(r[i], i * 8 + 4);
	}
	const head = Buffer.alloc(44);
	head.write('RIFF', 0);
	head.writeUInt32LE(36 + data.length, 4);
	head.write('WAVE', 8);
	head.write('fmt ', 12);
	head.writeUInt32LE(16, 16);
	head.writeUInt16LE(3, 20); // IEEE float
	head.writeUInt16LE(2, 22);
	head.writeUInt32LE(RATE, 24);
	head.writeUInt32LE(RATE * 8, 28);
	head.writeUInt16LE(8, 32);
	head.writeUInt16LE(32, 34);
	head.write('data', 36);
	head.writeUInt32LE(data.length, 40);
	await writeFile(path, Buffer.concat([head, data]));
	return path;
}

/** @param {number} v */
function num(v) {
	return String(Math.round(v * 1000) / 1000);
}
