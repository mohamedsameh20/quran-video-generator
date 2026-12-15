// Preview playback: the recitation through an <audio> element; fades, reverb and the bed (noise
// or a recorded ambience loop) through WebAudio with the same settings as the FFmpeg export chain
// (server/audio.mjs); and a clock that drives the renderer.
import { AMBIENCE_GAIN, BED_FILTERS, ambienceFile, reverbImpulse } from '../../shared/reel.js';

/** Decoded ambience loops, by URL (shared by every player on the page). */
const ambienceCache = new Map();

export class Player {
	/** @param {(t: number) => void} onTime Called every animation frame with the time in ms. */
	constructor(onTime) {
		this.onTime = onTime;
		this.audio = new Audio();
		this.audio.preload = 'auto';
		/** @type {AudioContext | null} */
		this.ctx = null;
		/** @type {GainNode | null} */
		this.voiceGain = null;
		/** @type {AudioBufferSourceNode | null} */
		this.bedSource = null;
		/** @type {GainNode | null} */
		this.bedGain = null;
		/** @type {ConvolverNode | null} */
		this.convolver = null;
		/** @type {GainNode | null} */
		this.wetGain = null;
		this.reverbType = 'none';
		this.bedKey = '';
		/** @type {Record<string, any> | null} */
		this.reel = null;
		this.playing = false;
		this.raf = 0;
		this.audio.addEventListener('ended', () => this.pause());
	}

	/** @param {Record<string, any>} reel @param {string} url Audio URL. */
	setReel(reel, url) {
		this.reel = reel;
		if (this.audio.dataset.url !== url) {
			this.audio.dataset.url = url;
			this.audio.src = url;
		}
		if (this.ctx) this.applyReverb();
		const bed = reel.audio.bed;
		const key = `${bed.type}`;
		if (this.playing && key !== this.bedKey) this.startBed();
	}

	get time() {
		return this.audio.currentTime * 1000;
	}

	/** @param {number} t Time in ms. */
	seek(t) {
		this.audio.currentTime = Math.max(0, t / 1000);
		this.onTime(t);
	}

	ensureGraph() {
		if (this.ctx) return;
		this.ctx = new AudioContext();
		const source = this.ctx.createMediaElementSource(this.audio);
		this.voiceGain = this.ctx.createGain();
		source.connect(this.voiceGain).connect(this.ctx.destination);
		// Reverb send: voice → convolver (unit-energy impulse, not normalised again) → mix.
		this.convolver = this.ctx.createConvolver();
		this.convolver.normalize = false;
		this.wetGain = this.ctx.createGain();
		this.wetGain.gain.value = 0;
		this.voiceGain.connect(this.convolver).connect(this.wetGain).connect(this.ctx.destination);
		this.applyReverb();
	}

	applyReverb() {
		if (!this.ctx || !this.convolver || !this.wetGain || !this.reel) return;
		const { type, mix } = this.reel.audio.reverb ?? { type: 'none', mix: 0 };
		if (type !== this.reverbType) {
			this.reverbType = type;
			const ir = reverbImpulse(type, this.ctx.sampleRate);
			if (ir) {
				const buffer = this.ctx.createBuffer(2, ir[0].length, this.ctx.sampleRate);
				buffer.copyToChannel(/** @type {Float32Array<ArrayBuffer>} */ (ir[0]), 0);
				buffer.copyToChannel(/** @type {Float32Array<ArrayBuffer>} */ (ir[1]), 1);
				this.convolver.buffer = buffer;
			}
		}
		this.wetGain.gain.value = type !== 'none' ? mix : 0;
	}

	async play() {
		if (!this.reel) return;
		this.ensureGraph();
		await this.ctx?.resume();
		if (this.time >= this.reel.durationMs - 50) this.audio.currentTime = 0;
		await this.audio.play();
		this.playing = true;
		this.startBed();
		const tick = () => {
			if (!this.playing) return;
			const t = this.time;
			this.applyGains(t);
			this.onTime(t);
			this.raf = requestAnimationFrame(tick);
		};
		tick();
	}

	pause() {
		this.playing = false;
		this.audio.pause();
		cancelAnimationFrame(this.raf);
		this.stopBed();
		this.onTime(this.time);
	}

	toggle() {
		return this.playing ? this.pause() : this.play();
	}

	/** Volume and fades of the voice and the bed at time t (mirrors server/audio.mjs). */
	applyGains(/** @type {number} */ t) {
		if (!this.reel || !this.voiceGain) return;
		const { volume, fadeInMs, fadeOutMs, bed } = this.reel.audio;
		const d = this.reel.durationMs;
		let k = 1;
		if (fadeInMs > 0) k = Math.min(k, t / fadeInMs);
		if (fadeOutMs > 0) k = Math.min(k, (d - t) / fadeOutMs);
		this.voiceGain.gain.value = Math.max(0, k) * volume;
		if (this.bedGain) {
			const spec = BED_FILTERS[/** @type {keyof typeof BED_FILTERS} */ (bed.type)];
			const fade = Math.min(1500, d / 4);
			const b = Math.max(0, Math.min(1, t / fade, (d - t) / fade));
			// Generated noise peaks near ±1 here and at amplitude 0.5 in FFmpeg, hence the 0.5.
			const gain = spec ? spec.gain * 0.5 : ambienceFile(bed.type) ? AMBIENCE_GAIN : 0;
			this.bedGain.gain.value = b * bed.volume * gain;
		}
	}

	async startBed() {
		this.stopBed();
		const ctx = this.ctx;
		const bed = this.reel?.audio.bed;
		if (!ctx || !bed) return;
		this.bedKey = bed.type;
		const spec = BED_FILTERS[/** @type {keyof typeof BED_FILTERS} */ (bed.type)];
		const file = ambienceFile(bed.type);
		const source = ctx.createBufferSource();
		source.loop = true;
		/** @type {AudioNode} */
		let last = source;
		if (spec) {
			const buffer = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
			for (let c = 0; c < 2; c++) fillNoise(buffer.getChannelData(c), spec.color);
			source.buffer = buffer;
			const hp = ctx.createBiquadFilter();
			hp.type = 'highpass';
			hp.frequency.value = spec.highpass;
			const lp = ctx.createBiquadFilter();
			lp.type = 'lowpass';
			lp.frequency.value = spec.lowpass;
			last = source.connect(hp).connect(lp);
		} else if (file) {
			let buffer = ambienceCache.get(file);
			if (!buffer) {
				const data = await (await fetch(file)).arrayBuffer();
				buffer = await ctx.decodeAudioData(data);
				ambienceCache.set(file, buffer);
			}
			// The bed may have changed or playback stopped while the file loaded.
			if (!this.playing || this.reel?.audio.bed.type !== bed.type) return;
			source.buffer = buffer;
		} else {
			return;
		}
		this.bedGain = ctx.createGain();
		this.bedGain.gain.value = 0;
		last.connect(this.bedGain).connect(ctx.destination);
		// Start the loop where the reel is, like the export (which starts the file at 0 s).
		source.start(0, (this.time / 1000) % /** @type {AudioBuffer} */ (source.buffer).duration);
		this.bedSource = source;
	}

	stopBed() {
		this.bedSource?.stop();
		this.bedSource?.disconnect();
		this.bedSource = null;
		this.bedGain = null;
		this.bedKey = '';
	}

	destroy() {
		this.pause();
		this.audio.src = '';
		this.ctx?.close();
	}
}

/**
 * Pink (Paul Kellet filter) or brown (integrated) noise, peak around ±1.
 * @param {Float32Array} out Samples.
 * @param {string} color 'white' | 'pink' | 'brown'.
 */
function fillNoise(out, color) {
	let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
	for (let i = 0; i < out.length; i++) {
		const white = Math.random() * 2 - 1;
		if (color === 'white') {
			out[i] = white;
		} else if (color === 'brown') {
			last = (last + 0.02 * white) / 1.02;
			out[i] = last * 3.5;
		} else {
			b0 = 0.99886 * b0 + white * 0.0555179;
			b1 = 0.99332 * b1 + white * 0.0750759;
			b2 = 0.969 * b2 + white * 0.153852;
			b3 = 0.8665 * b3 + white * 0.3104856;
			b4 = 0.55 * b4 + white * 0.5329522;
			b5 = -0.7616 * b5 - white * 0.016898;
			out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
			b6 = white * 0.115926;
		}
	}
}
