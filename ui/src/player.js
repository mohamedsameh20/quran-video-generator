// Preview playback: the recitation through an <audio> element, fades and the noise bed through
// WebAudio (same settings as the FFmpeg export chain), and a clock that drives the renderer.
import { BED_FILTERS } from '../../shared/reel.js';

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
		if (this.playing) this.startBed();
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
			const spec = BED_FILTERS[bed.type];
			const fade = Math.min(1500, d / 4);
			const b = Math.max(0, Math.min(1, t / fade, (d - t) / fade));
			this.bedGain.gain.value = spec ? b * bed.volume * spec.gain * 0.5 : 0;
		}
	}

	startBed() {
		this.stopBed();
		const ctx = this.ctx;
		const bed = this.reel?.audio.bed;
		const spec = bed && BED_FILTERS[bed.type];
		if (!ctx || !spec || !(bed.volume > 0)) return;
		const buffer = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
		for (let c = 0; c < 2; c++) fillNoise(buffer.getChannelData(c), spec.color);
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const hp = ctx.createBiquadFilter();
		hp.type = 'highpass';
		hp.frequency.value = spec.highpass;
		const lp = ctx.createBiquadFilter();
		lp.type = 'lowpass';
		lp.frequency.value = spec.lowpass;
		this.bedGain = ctx.createGain();
		this.bedGain.gain.value = 0;
		source.connect(hp).connect(lp).connect(this.bedGain).connect(ctx.destination);
		source.start();
		this.bedSource = source;
	}

	stopBed() {
		this.bedSource?.stop();
		this.bedSource?.disconnect();
		this.bedSource = null;
		this.bedGain = null;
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
 * @param {string} color 'pink' | 'brown'.
 */
function fillNoise(out, color) {
	let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
	for (let i = 0; i < out.length; i++) {
		const white = Math.random() * 2 - 1;
		if (color === 'brown') {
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
