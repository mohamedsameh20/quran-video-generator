// Audio chain of the export: recitation with fades and volume, plus an optional generated noise
// bed (rain/pink/brown) under it. The editor mirrors the same settings with WebAudio.

import { BED_FILTERS } from '../shared/reel.js';

/**
 * FFmpeg filter graph for the audio of a reel. Input 0 must be the recitation.
 * @param {Record<string, any>} reel Normalized reel.
 * @param {number} inputIndex FFmpeg input index of the recitation.
 * @returns {{ filter: string; label: string }} Filter graph and its output label.
 */
export function buildAudioFilter(reel, inputIndex) {
	const d = reel.durationMs / 1000;
	const { volume, fadeInMs, fadeOutMs, bed } = reel.audio;
	const voice = [`[${inputIndex}:a]aresample=44100`, `aformat=channel_layouts=stereo`, `volume=${num(volume)}`];
	if (fadeInMs > 0) voice.push(`afade=t=in:st=0:d=${num(fadeInMs / 1000)}`);
	if (fadeOutMs > 0) voice.push(`afade=t=out:st=${num(Math.max(0, d - fadeOutMs / 1000))}:d=${num(fadeOutMs / 1000)}`);
	voice.push(`apad`, `atrim=0:${num(d)}`);
	const parts = [`${voice.join(',')}[voice]`];
	const spec = BED_FILTERS[/** @type {keyof typeof BED_FILTERS} */ (bed?.type)];
	if (!spec || !(bed.volume > 0)) return { filter: parts[0].replace('[voice]', '[aout]'), label: 'aout' };
	const fade = Math.min(1.5, d / 4);
	parts.push(
		[
			`anoisesrc=d=${num(d)}:c=${spec.color}:r=44100:a=0.5:s=7`,
			`highpass=f=${spec.highpass}`,
			`lowpass=f=${spec.lowpass}`,
			`aformat=channel_layouts=stereo`,
			`volume=${num(bed.volume * spec.gain)}`,
			`afade=t=in:st=0:d=${num(fade)}`,
			`afade=t=out:st=${num(d - fade)}:d=${num(fade)}`
		].join(',') + '[bed]',
		`[voice][bed]amix=inputs=2:normalize=0:duration=first[aout]`
	);
	return { filter: parts.join(';'), label: 'aout' };
}

/** @param {number} v */
function num(v) {
	return String(Math.round(v * 1000) / 1000);
}
