// Reel renderer: draws a reel at time t into a DOM element. The editor preview and the headless
// export use this same code, so the exported video looks exactly like the preview in Chrome.
// Everything on screen is a pure function of (reel, t): no CSS transitions, no timers.

import {
	AYAH_NUMBER_FONT,
	FONTS,
	LABEL_FONT,
	arabicDigits,
	backgroundsAt,
	currentWordIndex,
	motionTransform,
	normalizeReel,
	screenAt,
	seededRandom,
	wordState
} from './reel.js';

const GRAIN_TILES = 6;
const GRAIN_TILE_SIZE = 256;

/**
 * Creates a renderer inside `container`. The stage is laid out at the reel's real pixel size
 * (e.g. 1080×1920); scale it with CSS on a parent to preview it smaller.
 * @param {HTMLElement} container Parent element.
 * @param {{ mediaUrl: (src: string) => string; fontBase: string }} options How to resolve media and fonts.
 */
export function createRenderer(container, options) {
	injectFontFaces(options.fontBase);
	const doc = container.ownerDocument;
	const el = (/** @type {string} */ tag, /** @type {string} */ cls) => {
		const node = doc.createElement(tag);
		node.className = cls;
		return node;
	};

	const stage = el('div', 'qr-stage');
	const picture = el('div', 'qr-picture');
	const bgLayer = el('div', 'qr-bg');
	const tint = el('div', 'qr-tint');
	const darken = el('div', 'qr-darken');
	const bloom = el('div', 'qr-bloom');
	const leak = el('div', 'qr-leak');
	const rays = el('div', 'qr-rays');
	const fog = el('div', 'qr-fog');
	const particles = /** @type {HTMLCanvasElement} */ (el('canvas', 'qr-particles'));
	const vignette = el('div', 'qr-vignette');
	const grain = /** @type {HTMLCanvasElement} */ (el('canvas', 'qr-grain'));
	const flicker = el('div', 'qr-flicker');
	const barTop = el('div', 'qr-bar qr-bar-top');
	const barBottom = el('div', 'qr-bar qr-bar-bottom');
	const textLayer = el('div', 'qr-text');
	const screenEl = el('div', 'qr-screen');
	const labelsLayer = el('div', 'qr-labels');
	const overlaysLayer = el('div', 'qr-overlays');
	picture.append(bgLayer, tint, darken, bloom, leak, rays, fog, particles, vignette, grain, flicker, barTop, barBottom);
	textLayer.append(screenEl);
	stage.append(picture, textLayer, labelsLayer, overlaysLayer);
	container.append(stage);
	injectBaseStyles(doc);

	/** @type {Record<string, any>} */
	let reel = normalizeReel({});
	/** @type {HTMLImageElement[]} */
	let bgImages = [];
	/** @type {HTMLImageElement[]} */
	let overlayImages = [];
	/** @type {HTMLSpanElement[]} */
	let wordEls = [];
	let shownKey = '';
	let grainReady = false;
	/** @type {HTMLCanvasElement[]} */
	let grainTileCanvases = [];

	/**
	 * Loads a reel: builds layers, waits for its fonts and images. Call again after any edit;
	 * media already loaded is reused.
	 * @param {Record<string, any>} next Reel (normalized or not).
	 * @returns {Promise<void>}
	 */
	async function setReel(next) {
		reel = normalizeReel(next);
		const { width, height } = reel.format;
		Object.assign(stage.style, { width: `${width}px`, height: `${height}px` });
		applyStaticStyles();
		bgImages = await syncImages(bgLayer, bgImages, reel.backgrounds, 'qr-bg-img');
		overlayImages = await syncImages(overlaysLayer, overlayImages, reel.overlays, 'qr-overlay');
		buildLabels();
		shownKey = '';
		const fonts = [reel.text.font, LABEL_FONT.family];
		if (reel.text.ayahNumber) fonts.push(AYAH_NUMBER_FONT);
		const sample = reel.screens[0]?.words.map((/** @type {any} */ w) => w.text).join(' ') || 'بِسۡمِ';
		await Promise.all(fonts.map((f) => doc.fonts.load(`64px "${f}"`, sample)));
		await doc.fonts.ready;
	}

	/**
	 * Keeps one <img> per item, reusing elements whose src did not change.
	 * @param {HTMLElement} parent Layer.
	 * @param {HTMLImageElement[]} current Existing elements.
	 * @param {Array<{ src: string }>} items Items with a media src.
	 * @param {string} cls Class name.
	 * @returns {Promise<HTMLImageElement[]>} Elements in item order.
	 */
	async function syncImages(parent, current, items, cls) {
		const pool = new Map(current.map((img) => [img.dataset.src, img]));
		const next = items.map((item) => {
			const reused = pool.get(item.src);
			if (reused) {
				pool.delete(item.src);
				return reused;
			}
			const img = /** @type {HTMLImageElement} */ (el('img', cls));
			img.dataset.src = item.src;
			img.decoding = 'sync';
			img.src = options.mediaUrl(item.src);
			return img;
		});
		for (const img of pool.values()) img.remove();
		parent.replaceChildren(...next);
		await Promise.all(next.map((img) => img.decode().catch(() => undefined)));
		return next;
	}

	function applyStaticStyles() {
		const { width, height } = reel.format;
		const { frame, effects, text } = reel;
		stage.style.background = frame.color;
		const inset = frame.enabled ? (Math.min(width, height) * frame.insetPct) / 100 : 0;
		Object.assign(picture.style, {
			inset: `${inset}px`,
			borderRadius: frame.enabled ? `${(height * frame.radiusPct) / 100}px` : '0'
		});
		const g = effects.grade;
		bgLayer.style.filter = [
			`brightness(${g.brightness})`,
			`contrast(${g.contrast})`,
			`saturate(${g.saturation})`,
			effects.blurPx > 0 ? `blur(${effects.blurPx}px)` : ''
		].join(' ');
		// Blur shows the transparent edges: grow the layer a little so they stay off-frame.
		bgLayer.style.inset = effects.blurPx > 0 ? `-${effects.blurPx * 2}px` : '0';
		const warm = g.warmth >= 0;
		Object.assign(tint.style, {
			background: warm ? '#ff9a3c' : '#3c7bff',
			opacity: String(Math.min(1, Math.abs(g.warmth)) * 0.35)
		});
		darken.style.opacity = String(effects.darken);
		vignette.style.background = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${
			60 - effects.vignette * 25
		}%, rgba(0,0,0,${Math.min(0.95, effects.vignette * 1.4)}) 100%)`;
		bloom.style.display = effects.bloom > 0 ? 'block' : 'none';
		bloom.style.opacity = String(Math.min(1, effects.bloom));
		bloom.style.backdropFilter = `blur(${Math.round(height / 80)}px) brightness(1.15)`;
		leak.style.display = effects.lightLeak.amount > 0 ? 'block' : 'none';
		rays.style.display = effects.rays.amount > 0 ? 'block' : 'none';
		fog.style.display = effects.fog > 0 ? 'block' : 'none';
		particles.style.display = effects.particles.type !== 'none' && effects.particles.amount > 0 ? 'block' : 'none';
		flicker.style.display = effects.flicker > 0 ? 'block' : 'none';
		const bar = `${(effects.letterbox * 12).toFixed(2)}%`;
		barTop.style.height = barBottom.style.height = bar;
		barTop.style.display = barBottom.style.display = effects.letterbox > 0 ? 'block' : 'none';
		grain.style.display = effects.grain > 0 ? 'block' : 'none';
		grain.style.opacity = String(Math.min(1, effects.grain));
		if (effects.grain > 0) ensureGrain();

		const fontPx = (height * text.sizePct) / 100;
		Object.assign(screenEl.style, {
			fontFamily: `"${text.font}", "QPC Hafs", serif`,
			fontSize: `${fontPx}px`,
			lineHeight: String(text.lineHeight),
			width: `${text.widthPct}%`,
			wordSpacing: `${text.wordSpacingEm}em`,
			color: text.color
		});
		textLayer.style.top = `${text.yPct}%`;
	}

	function buildLabels() {
		const { height } = reel.format;
		labelsLayer.replaceChildren();
		for (const [key, label] of Object.entries(reel.labels)) {
			if (!label?.show || !label.text) continue;
			const node = el('div', `qr-label qr-label-${key}`);
			node.textContent = label.text;
			const arabic = /[؀-ۿ]/.test(label.text);
			Object.assign(node.style, {
				top: `${label.yPct}%`,
				fontSize: `${(height * label.sizePct) / 100}px`,
				color: label.color,
				opacity: String(label.opacity),
				fontFamily: arabic ? `"${reel.text.font}", serif` : '',
				letterSpacing: arabic ? '0' : '0.22em',
				textTransform: arabic ? 'none' : 'uppercase'
			});
			labelsLayer.append(node);
		}
	}

	function ensureGrain() {
		if (grainReady) return;
		grainReady = true;
		const rand = seededRandom(1234567);
		for (let k = 0; k < GRAIN_TILES; k++) {
			const canvas = doc.createElement('canvas');
			canvas.width = canvas.height = GRAIN_TILE_SIZE;
			const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
			const data = ctx.createImageData(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
			for (let i = 0; i < data.data.length; i += 4) {
				const v = 128 + (rand() + rand() + rand() - 1.5) * 150;
				data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
				data.data[i + 3] = 255;
			}
			ctx.putImageData(data, 0, 0);
			grainTileCanvases.push(canvas);
		}
	}

	/** @param {number} frame Frame number (selects the noise tile and its offset). */
	function drawGrain(frame) {
		const { width, height } = reel.format;
		// Half resolution, scaled up by CSS: grain about 2 px wide, cheap to draw.
		const w = Math.ceil(width / 2);
		const h = Math.ceil(height / 2);
		if (grain.width !== w || grain.height !== h) {
			grain.width = w;
			grain.height = h;
		}
		const ctx = /** @type {CanvasRenderingContext2D} */ (grain.getContext('2d'));
		const tile = grainTileCanvases[frame % GRAIN_TILES];
		const ox = (frame * 97) % GRAIN_TILE_SIZE;
		const oy = (frame * 61) % GRAIN_TILE_SIZE;
		for (let y = -oy; y < h; y += GRAIN_TILE_SIZE) {
			for (let x = -ox; x < w; x += GRAIN_TILE_SIZE) ctx.drawImage(tile, x, y);
		}
	}

	/**
	 * Moving light and weather over the picture at time t (all deterministic in t).
	 * @param {number} t Time in ms.
	 * @param {number} frame Frame number.
	 */
	function drawEffects(t, frame) {
		const fx = reel.effects;
		const s = t / 1000;
		if (fx.lightLeak.amount > 0) {
			const v = fx.lightLeak.speed;
			const x1 = 50 + 45 * Math.sin(s * 0.23 * v + 1.3);
			const y1 = 30 + 35 * Math.sin(s * 0.17 * v);
			const x2 = 50 + 45 * Math.cos(s * 0.19 * v + 0.4);
			const y2 = 70 + 25 * Math.cos(s * 0.29 * v + 2);
			const c = fx.lightLeak.color;
			leak.style.background = `radial-gradient(circle at ${x1.toFixed(1)}% ${y1.toFixed(1)}%, ${c} 0%, transparent 45%), radial-gradient(circle at ${x2.toFixed(1)}% ${y2.toFixed(1)}%, ${c}cc 0%, transparent 38%)`;
			leak.style.opacity = String(Math.min(1, fx.lightLeak.amount * (0.75 + 0.25 * Math.sin(s * 0.9 * v))));
		}
		if (fx.rays.amount > 0) {
			const from = fx.rays.angle + 4 * Math.sin(s * 0.15);
			rays.style.background = `repeating-conic-gradient(from ${(150 + from).toFixed(2)}deg at 18% -12%, rgba(255,244,214,0) 0deg, rgba(255,244,214,0.55) 1.6deg, rgba(255,244,214,0) 3.4deg, rgba(255,244,214,0) 7deg)`;
			rays.style.opacity = String(Math.min(1, fx.rays.amount * (0.8 + 0.2 * Math.sin(s * 0.6))));
		}
		if (fx.fog > 0) {
			const d = (s * 1.6) % 200;
			fog.style.background = `radial-gradient(ellipse 60% 22% at ${(d - 50).toFixed(1)}% 72%, rgba(235,240,245,0.55), transparent 70%), radial-gradient(ellipse 55% 18% at ${(150 - d).toFixed(1)}% 58%, rgba(235,240,245,0.4), transparent 70%), radial-gradient(ellipse 70% 25% at ${((d * 0.6 + 30) % 200 - 50).toFixed(1)}% 88%, rgba(235,240,245,0.5), transparent 70%)`;
			fog.style.opacity = String(Math.min(1, fx.fog));
		}
		if (fx.flicker > 0) {
			const r = seededRandom(frame * 2654435761 + 17)();
			flicker.style.opacity = String((fx.flicker * (0.08 + 0.22 * r * r)).toFixed(3));
		}
		if (fx.particles.type !== 'none' && fx.particles.amount > 0) drawParticles(s);
	}

	/** @param {number} s Time in seconds. */
	function drawParticles(s) {
		const { width, height } = reel.format;
		if (particles.width !== width || particles.height !== height) {
			particles.width = width;
			particles.height = height;
		}
		const ctx = /** @type {CanvasRenderingContext2D} */ (particles.getContext('2d'));
		ctx.clearRect(0, 0, width, height);
		const p = reel.effects.particles;
		const u = height / 1920; // sizes are given for a 1080×1920 frame
		const sp = p.speed;
		const sz = p.size * u;
		const rgb = hexToRgb(p.color);
		const col = (/** @type {number} */ a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
		const BASE = { dust: 90, snow: 140, rain: 220, bokeh: 22, fireflies: 40, stars: 120, petals: 30, embers: 60, bubbles: 30 };
		const n = Math.round((/** @type {any} */ (BASE)[p.type] ?? 50) * p.amount * 2);
		const rand = seededRandom(4242 + p.type.length * 101);
		const wrap = (/** @type {number} */ v, /** @type {number} */ m) => ((v % m) + m) % m;
		ctx.save();
		ctx.filter = 'none';
		ctx.shadowBlur = 0;
		for (let i = 0; i < n; i++) {
			const x0 = rand() * width;
			const y0 = rand() * height;
			const r1 = rand();
			const r2 = rand();
			const ph = rand() * Math.PI * 2;
			switch (p.type) {
				case 'dust': {
					const x = wrap(x0 + (r1 - 0.5) * 30 * sp * s * u + 14 * u * Math.sin(s * 0.5 * sp + ph), width);
					const y = wrap(y0 - 12 * sp * s * u * (0.4 + r2) + 10 * u * Math.cos(s * 0.4 * sp + ph), height);
					ctx.fillStyle = col((0.25 + 0.5 * r2) * (0.6 + 0.4 * Math.sin(s * 1.3 + ph)));
					ctx.beginPath();
					ctx.arc(x, y, (1.5 + 3 * r1) * sz, 0, 7);
					ctx.fill();
					break;
				}
				case 'snow': {
					const r = (2 + 6 * r1 * r1) * sz;
					const y = wrap(y0 + (50 + 90 * r1) * sp * s * u, height + 20) - 10;
					const x = wrap(x0 + 30 * u * Math.sin(s * (0.6 + r2) + ph) + 15 * sp * s * u, width);
					ctx.fillStyle = col(0.45 + 0.45 * r1);
					ctx.beginPath();
					ctx.arc(x, y, r, 0, 7);
					ctx.fill();
					break;
				}
				case 'rain': {
					const len = (40 + 50 * r1) * sz;
					const vy = (1500 + 900 * r1) * sp * u;
					const y = wrap(y0 + vy * s, height + len) - len;
					const x = wrap(x0 + vy * s * 0.12, width);
					ctx.strokeStyle = col(0.18 + 0.3 * r2);
					ctx.lineWidth = (1 + r2) * sz;
					ctx.beginPath();
					ctx.moveTo(x, y);
					ctx.lineTo(x + len * 0.12, y + len);
					ctx.stroke();
					break;
				}
				case 'bokeh': {
					const r = (30 + 90 * r1) * sz;
					const x = wrap(x0 + 25 * u * Math.sin(s * 0.2 * sp + ph), width);
					const y = wrap(y0 - 10 * sp * s * u * (0.5 + r2), height + 2 * r) - r;
					const g = ctx.createRadialGradient(x, y, 0, x, y, r);
					g.addColorStop(0, col(0.16 + 0.12 * r2));
					g.addColorStop(0.75, col(0.1 + 0.08 * r2));
					g.addColorStop(1, col(0));
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.arc(x, y, r, 0, 7);
					ctx.fill();
					break;
				}
				case 'fireflies':
				case 'embers': {
					const rising = p.type === 'embers';
					const x = wrap(x0 + 40 * u * Math.sin(s * 0.7 * sp + ph) + (rising ? 20 * u * Math.sin(s * 2 + ph) : 0), width);
					const y = rising
						? wrap(y0 - (60 + 120 * r1) * sp * s * u, height + 20) - 10
						: wrap(y0 + 35 * u * Math.cos(s * 0.5 * sp + ph * 1.3), height);
					const a = rising ? 0.5 + 0.5 * Math.sin(s * 6 + ph) : Math.max(0, Math.sin(s * (0.8 + r2) * sp + ph));
					const r = (rising ? 2 + 2.5 * r1 : 3 + 2 * r1) * sz;
					const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
					g.addColorStop(0, col(a));
					g.addColorStop(0.25, col(a * 0.6));
					g.addColorStop(1, col(0));
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.arc(x, y, r * 4, 0, 7);
					ctx.fill();
					break;
				}
				case 'stars': {
					const y = y0 * 0.65;
					const a = 0.35 + 0.65 * Math.max(0, Math.sin(s * (1 + 2 * r2) * sp + ph));
					ctx.fillStyle = col(a);
					ctx.beginPath();
					ctx.arc(x0, y, (1 + 2.2 * r1 * r1) * sz, 0, 7);
					ctx.fill();
					break;
				}
				case 'petals': {
					const y = wrap(y0 + (70 + 80 * r1) * sp * s * u, height + 40) - 20;
					const x = wrap(x0 + 60 * u * Math.sin(s * (0.5 + 0.5 * r2) + ph) + 25 * sp * s * u, width);
					const rot = s * (1 + r2 * 2) * sp + ph;
					ctx.save();
					ctx.translate(x, y);
					ctx.rotate(rot);
					ctx.scale(1, 0.45 + 0.4 * Math.abs(Math.sin(rot * 1.7)));
					ctx.fillStyle = col(0.75 + 0.2 * r1);
					ctx.beginPath();
					ctx.ellipse(0, 0, (8 + 8 * r1) * sz, (4 + 3 * r1) * sz, 0, 0, 7);
					ctx.fill();
					ctx.restore();
					break;
				}
				case 'bubbles': {
					const r = (6 + 22 * r1) * sz;
					const y = wrap(y0 - (40 + 70 * r1) * sp * s * u, height + 2 * r) - r;
					const x = wrap(x0 + 18 * u * Math.sin(s * (0.8 + r2) + ph), width);
					ctx.strokeStyle = col(0.35 + 0.25 * r2);
					ctx.lineWidth = 1.6 * sz;
					ctx.beginPath();
					ctx.arc(x, y, r, 0, 7);
					ctx.stroke();
					ctx.fillStyle = col(0.35);
					ctx.beginPath();
					ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.18, 0, 7);
					ctx.fill();
					break;
				}
				default:
					break;
			}
		}
		ctx.restore();
	}

	/**
	 * Builds the DOM of the words shown (one screen, or one word in the single style).
	 * @param {Array<Record<string, any>>} words Words to show.
	 * @param {Record<string, any> | null} screen Their screen.
	 */
	function buildWords(words, screen) {
		screenEl.replaceChildren();
		wordEls = words.map((word) => {
			const span = /** @type {HTMLSpanElement} */ (el('span', 'qr-word'));
			span.textContent = word.text;
			screenEl.append(span, doc.createTextNode(' '));
			return span;
		});
		const lastWord = words[words.length - 1];
		if (reel.text.ayahNumber && screen?.endsAyah && lastWord === screen.words[screen.words.length - 1]) {
			const num = el('span', 'qr-ayah-number');
			num.textContent = arabicDigits(screen.ayah);
			num.style.fontFamily = `"${AYAH_NUMBER_FONT}"`;
			screenEl.append(num);
		}
	}

	/**
	 * Draws the reel at time `t`.
	 * @param {number} t Time in ms.
	 */
	function renderAt(t) {
		const { fps } = reel.format;
		const frame = Math.round((t / 1000) * fps);

		// Backgrounds: crossfade centred on cuts, slow camera move on each.
		const visible = backgroundsAt(reel.backgrounds, t, reel.transition.durationMs);
		const shown = new Set(visible.map((v) => v.index));
		bgImages.forEach((img, index) => {
			if (!shown.has(index)) img.style.opacity = '0';
		});
		visible.forEach(({ index, opacity, progress }, order) => {
			const img = bgImages[index];
			if (!img) return;
			const m = motionTransform(reel.backgrounds[index].motion ?? 'none', progress);
			img.style.opacity = String(opacity);
			img.style.zIndex = String(order);
			img.style.transform = `translate(${m.x * 100}%, ${m.y * 100}%) scale(${m.scale})`;
		});
		if (reel.effects.grain > 0) drawGrain(frame);
		drawEffects(t, frame);

		// Text.
		const hl = reel.highlight;
		const screenIndex = screenAt(reel.screens, t);
		const screen = screenIndex >= 0 ? reel.screens[screenIndex] : null;
		let words = screen ? screen.words : [];
		let shownStart = screen?.startMs ?? 0;
		let key = String(screenIndex);
		if (screen && hl.style === 'single') {
			const current = currentWordIndex(words, t);
			words = [words[current]];
			shownStart = current === 0 ? screen.startMs : words[0].startMs;
			key = `${screenIndex}:${current}`;
		}
		if (key !== shownKey) {
			buildWords(words, screen);
			shownKey = key;
		}
		if (!screen) {
			screenEl.style.opacity = '0';
		} else {
			const fade = Math.max(1, reel.text.fadeMs);
			// The first screen is on screen at 0 s (no fade): reels start on the first word.
			let opacity = shownStart <= 0 ? 1 : Math.min(1, (t - shownStart) / fade);
			if (screenIndex < reel.screens.length - 1) {
				const next = reel.screens[screenIndex + 1];
				const gapAfter = next.startMs > screen.endMs + 50;
				const out = gapAfter ? Math.max(fade, reel.text.fadeOutMs) : reel.text.fadeOutMs;
				// In "single" mode only the last word of a screen fades out with it.
				const lastShown = hl.style !== 'single' || key.endsWith(`:${screen.words.length - 1}`);
				if (out > 0 && lastShown) opacity = Math.min(opacity, (screen.endMs - t) / out);
			}
			screenEl.style.opacity = String(Math.max(0, opacity));
			styleWords(words, t);
		}

		// Overlays with a time window.
		reel.overlays.forEach((/** @type {any} */ ov, i) => {
			const img = overlayImages[i];
			if (!img) return;
			const on = t >= (ov.startMs ?? 0) && (ov.endMs == null || t < ov.endMs);
			Object.assign(img.style, {
				left: `${ov.xPct}%`,
				top: `${ov.yPct}%`,
				width: `${ov.widthPct}%`,
				opacity: on ? String(ov.opacity ?? 1) : '0'
			});
		});
	}

	/**
	 * Applies the highlight style to each word at `t`.
	 * @param {Array<Record<string, any>>} words Words shown.
	 * @param {number} t Time in ms.
	 */
	function styleWords(words, t) {
		const current = currentWordIndex(words, t);
		words.forEach((word, i) => {
			const span = wordEls[i];
			if (span) Object.assign(span.style, wordCss(reel, word, t, i === current));
		});
	}

	return {
		setReel,
		renderAt,
		get reel() {
			return reel;
		},
		destroy() {
			stage.remove();
		}
	};
}

/**
 * CSS of one word at time `t` for the reel's highlight style. Pure: the editor uses it for the
 * highlight previews, so they match the render exactly.
 * @param {Record<string, any>} reel Normalized reel (uses text, highlight, format).
 * @param {{ startMs: number; endMs: number }} word Word timing.
 * @param {number} t Time in ms.
 * @param {boolean} isCurrent Whether it is the current word of its screen.
 * @returns {{ color: string; opacity: string; transform: string; textShadow: string }} Inline styles.
 */
export function wordCss(reel, word, t, isCurrent) {
	const { text, highlight: hl } = reel;
	const base = hexToRgb(text.color);
	const accent = hexToRgb(hl.color);
	const s = wordState(word, t, hl.rampMs);
	let mix = 0;
	let opacity = 1;
	let scale = 1;
	let glow = 0;
	switch (hl.style) {
		case 'color':
			mix = s.active;
			break;
		case 'glow':
			mix = s.active;
			glow = s.active;
			scale = 1 + (hl.scale - 1) * s.active;
			break;
		case 'karaoke':
			mix = s.recited ? 1 : s.active;
			opacity = s.started ? 1 : hl.dim;
			break;
		case 'spotlight': {
			const lit = isCurrent ? Math.max(s.active, s.started ? 1 : 0) : s.active;
			mix = lit;
			glow = lit;
			opacity = hl.dim + (1 - hl.dim) * lit;
			scale = 1 + (hl.scale - 1) * lit;
			break;
		}
		case 'reveal':
			opacity = s.started ? Math.min(1, (t - word.startMs) / Math.max(1, hl.rampMs * 2)) : 0;
			mix = s.active;
			glow = s.active;
			break;
		case 'single':
			mix = 1;
			glow = 1;
			break;
		default:
			break;
	}
	const glowCss =
		glow > 0 && hl.glow > 0 ? `, 0 0 ${(hl.glow * glow).toFixed(1)}px ${rgbaCss(accent, 0.85 * glow)}` : '';
	return {
		color: rgbCss(lerpRgb(base, accent, mix)),
		opacity: String(opacity),
		transform: scale !== 1 ? `scale(${scale.toFixed(4)})` : '',
		textShadow: shadowCss(text.shadow, reel.format.height) + glowCss
	};
}

/** @param {{ color: string; blur: number; opacity: number }} shadow @param {number} height */
function shadowCss(shadow, height) {
	if (!shadow || shadow.opacity <= 0) return '0 0 0 transparent';
	const scale = height / 1920;
	const rgb = hexToRgb(shadow.color);
	return `0 ${(shadow.blur * 0.2 * scale).toFixed(1)}px ${(shadow.blur * scale).toFixed(1)}px ${rgbaCss(rgb, shadow.opacity)}`;
}

/** @param {string} hex @returns {[number, number, number]} */
function hexToRgb(hex) {
	const h = String(hex || '#ffffff').replace('#', '');
	const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.padEnd(6, 'f');
	return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
}

/** @param {number[]} a @param {number[]} b @param {number} k */
function lerpRgb(a, b, k) {
	return a.map((v, i) => Math.round(v + (b[i] - v) * k));
}

/** @param {number[]} c */
const rgbCss = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
/** @param {number[]} c @param {number} a */
const rgbaCss = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;

let fontFacesInjected = false;

/** @param {string} fontBase URL prefix of the font files. */
export function injectFontFaces(fontBase) {
	if (fontFacesInjected || typeof document === 'undefined') return;
	fontFacesInjected = true;
	const css = [
		...FONTS.map(
			(f) =>
				`@font-face{font-family:"${f.family}";src:url("${fontBase}${f.file}") format("truetype");font-display:block;}`
		),
		`@font-face{font-family:"${LABEL_FONT.family}";src:url("${fontBase}${LABEL_FONT.file}") format("truetype");font-weight:300 700;font-display:block;}`
	].join('\n');
	const style = document.createElement('style');
	style.dataset.qr = 'fonts';
	style.textContent = css;
	document.head.append(style);
}

let baseStylesInjected = false;

/** @param {Document} doc */
function injectBaseStyles(doc) {
	if (baseStylesInjected) return;
	baseStylesInjected = true;
	const style = doc.createElement('style');
	style.dataset.qr = 'base';
	style.textContent = `
.qr-stage{position:relative;overflow:hidden;background:#000;contain:strict;}
.qr-picture{position:absolute;overflow:hidden;background:#000;isolation:isolate;}
.qr-bg{position:absolute;inset:0;}
.qr-bg-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform-origin:50% 50%;will-change:transform,opacity;}
.qr-tint{position:absolute;inset:0;mix-blend-mode:soft-light;pointer-events:none;}
.qr-darken{position:absolute;inset:0;background:#000;pointer-events:none;}
.qr-vignette{position:absolute;inset:0;pointer-events:none;}
.qr-grain{position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:overlay;pointer-events:none;}
.qr-bloom{position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;}
.qr-leak,.qr-rays,.qr-fog{position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;}
.qr-rays{-webkit-mask-image:radial-gradient(ellipse 120% 90% at 18% 0%,#000 0%,transparent 75%);mask-image:radial-gradient(ellipse 120% 90% at 18% 0%,#000 0%,transparent 75%);}
.qr-particles{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;}
.qr-flicker{position:absolute;inset:0;background:#000;pointer-events:none;}
.qr-bar{position:absolute;left:0;right:0;background:#000;pointer-events:none;}
.qr-bar-top{top:0;}
.qr-bar-bottom{bottom:0;}
.qr-text{position:absolute;left:0;right:0;transform:translateY(-50%);display:flex;justify-content:center;pointer-events:none;}
.qr-screen{direction:rtl;text-align:center;text-wrap:balance;font-feature-settings:normal;}
.qr-word{display:inline-block;transform-origin:50% 55%;white-space:nowrap;}
.qr-ayah-number{display:inline-block;margin-inline-start:0.15em;}
.qr-labels{position:absolute;inset:0;pointer-events:none;}
.qr-label{position:absolute;left:0;right:0;transform:translateY(-50%);text-align:center;font-family:"Cormorant Garamond",serif;font-weight:600;text-shadow:0 1px 8px rgba(0,0,0,.6);}
.qr-overlays{position:absolute;inset:0;pointer-events:none;}
.qr-overlay{position:absolute;transform:translate(-50%,-50%);height:auto;}
`;
	doc.head.append(style);
}
