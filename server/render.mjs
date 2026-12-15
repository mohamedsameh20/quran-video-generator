// Headless export: steps the render page (the same renderer as the editor preview) frame by frame
// in Chromium, pipes JPEG frames to FFmpeg with the audio chain, then writes the post kit
// (cover.jpg + caption.txt).
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { setPriority } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { checkReel } from '../shared/reel.js';
import { buildAudioFilter, writeImpulse } from './audio.mjs';
import { findChromium } from './chromium.mjs';
import { buildPostCaption } from './lib.mjs';
import { loadReel, projectDir } from './reels.mjs';



const CAPTURE_PAGES = Number(process.env.QR_CAPTURE_PAGES ?? 2);
// veryfast at CRF 18 matches medium at CRF 20 (SSIM 20.1 vs 20.3 dB on a grainy reel) with ~2.6×
// less CPU and a ~5% bigger file.
const X264_PRESET = process.env.QR_X264_PRESET || 'veryfast';
// Export runs at low priority (nice 10) so the computer stays responsive; 0 turns this off.
const NICE = Math.max(0, Math.min(19, Number(process.env.QR_NICE ?? 10) || 0));

/**
 * Lowers the CPU priority of the export's processes. Only lowers: an unprivileged process cannot
 * raise it back, so stills after an export also run at low priority (harmless: they are short).
 * @param {number[]} pids
 */
function lowerPriority(pids) {
	if (!NICE) return;
	for (const pid of pids) {
		try {
			setPriority(pid, NICE);
		} catch {
			// Gone already, or not ours: ignore.
		}
	}
}

/**
 * The headless Chromium that Playwright started from this process, with all its helper processes
 * (GPU, renderers, zygote). Matched by Playwright's --remote-debugging-pipe flag so a browser the
 * app opened for the person is never included. Empty where `ps` is missing (Windows).
 * @returns {number[]}
 */
function chromiumProcesses() {
	const r = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,args='], { encoding: 'utf8' });
	if (r.status !== 0) return [];
	/** @type {Map<number, number[]>} */
	const children = new Map();
	/** @type {number[]} */
	const roots = [];
	for (const line of r.stdout.split('\n')) {
		const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
		if (!m) continue;
		const [pid, ppid] = [Number(m[1]), Number(m[2])];
		children.set(ppid, [...(children.get(ppid) ?? []), pid]);
		if (ppid === process.pid && m[3].includes('--remote-debugging-pipe')) roots.push(pid);
	}
	const all = [];
	for (let pid = roots.pop(); pid !== undefined; pid = roots.pop()) {
		all.push(pid);
		roots.push(...(children.get(pid) ?? []));
	}
	return all;
}

/** @type {import('playwright-core').Browser | null} */
let browser = null;

async function getBrowser() {
	if (browser?.isConnected()) return browser;
	const executablePath = findChromium();
	if (!executablePath) throw new Error('No Chromium or Chrome found. Run "npx playwright install chromium" or set QR_CHROMIUM to the browser path.');
	const args = ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb', '--hide-scrollbars'];
	// GPU compositing makes frame capture 2–3× faster (Iris Xe: ~95 ms instead of ~230 ms per frame).
	if (process.env.QR_GPU !== '0') args.push('--enable-gpu', '--use-angle=vulkan', '--ignore-gpu-blocklist');
	browser = await chromium.launch({ executablePath, args });
	return browser;
}

export async function closeBrowser() {
	await browser?.close().catch(() => undefined);
	browser = null;
}

/**
 * Opens the render page of a project, ready to draw any time.
 * @param {string} baseUrl Server URL.
 * @param {string} id Project id.
 * @param {{ width: number; height: number }} size Frame size.
 */
async function openRenderPage(baseUrl, id, size) {
	const context = await (await getBrowser()).newContext({ viewport: size, deviceScaleFactor: 1 });
	const page = await context.newPage();
	/** @type {string[]} */
	const errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await page.goto(`${baseUrl}/render.html?project=${encodeURIComponent(id)}`);
	await page.waitForFunction(() => /** @type {any} */ (window).__ready === true || /** @type {any} */ (window).__error, null, {
		timeout: 60_000
	});
	const error = await page.evaluate(() => /** @type {any} */ (window).__error);
	if (error || errors.length) throw new Error(`Render page failed: ${error ?? errors.join('; ')}`);
	const cdp = await context.newCDPSession(page);
	return {
		page,
		/** @param {number} t @param {number} quality */
		async frame(t, quality = 92) {
			await page.evaluate((time) => /** @type {any} */ (window).__renderAt(time), t);
			const { data } = await cdp.send('Page.captureScreenshot', {
				format: 'jpeg',
				quality,
				optimizeForSpeed: true,
				captureBeyondViewport: false
			});
			return Buffer.from(data, 'base64');
		},
		close: () => context.close()
	};
}

/**
 * Renders single frames (stills) of a project, e.g. for the agent to look at.
 * @param {string} baseUrl Server URL.
 * @param {string} id Project id.
 * @param {number[]} times Times in ms.
 * @returns {Promise<string[]>} Paths of the JPEG files (out/frame-<t>.jpg).
 */
export async function renderStills(baseUrl, id, times) {
	const reel = await loadReel(id);
	const out = join(projectDir(id), 'out');
	await mkdir(out, { recursive: true });
	const page = await openRenderPage(baseUrl, id, reel.format);
	try {
		const paths = [];
		for (const t of times) {
			const path = join(out, `frame-${Math.round(t)}.jpg`);
			await writeFile(path, await page.frame(t, 90));
			paths.push(path);
		}
		return paths;
	} finally {
		await page.close();
	}
}

/**
 * Exports a project to out/reel.mp4 (+ cover.jpg, caption.txt).
 * @param {string} baseUrl Server URL.
 * @param {string} id Project id.
 * @param {{ onProgress?: (p: { frame: number; frames: number; fps: number }) => void; signal?: AbortSignal }} [options] Progress and cancel.
 * @returns {Promise<{ video: string; cover: string; caption: string; seconds: number; frames: number }>} Output files.
 */
export async function renderReel(baseUrl, id, options = {}) {
	const reel = await loadReel(id);
	const check = checkReel(reel);
	if (!check.ok) throw new Error(`Reel is not valid: ${check.errors.join('; ')}`);
	const dir = projectDir(id);
	const out = join(dir, 'out');
	await mkdir(out, { recursive: true });
	const { width, height, fps } = reel.format;
	const frames = Math.ceil((reel.durationMs / 1000) * fps);
	const video = join(out, 'reel.mp4');
	const tmpVideo = join(out, `reel.${process.pid}.tmp.mp4`);
	const irPath = await writeImpulse(reel.audio.reverb?.type ?? 'none', join(out, 'reverb-ir.wav'));
	const audio = buildAudioFilter(reel, 1, { irPath: irPath ?? undefined });
	const started = Date.now();

	// Two pages capture alternate frames: capture waits on the GPU readback, so they overlap.
	const pages = await Promise.all(
		Array.from({ length: CAPTURE_PAGES }, () => openRenderPage(baseUrl, id, { width, height }))
	);
	const page = pages[0];
	const ffmpeg = spawn(
		'ffmpeg',
		[
			'-v', 'error', '-y',
			'-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
			'-i', join(dir, reel.audio.src),
			...audio.inputs.flat(),
			'-filter_complex', audio.filter,
			'-map', '0:v', '-map', `[${audio.label}]`,
			// CRF 20 with a 12 Mbit/s cap: grain alone would push it past 25 Mbit/s.
			'-c:v', 'libx264', '-preset', X264_PRESET, '-crf', '18', '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p',
			'-g', String(fps * 2), '-r', String(fps),
			'-c:a', 'aac', '-b:a', '192k',
			'-movflags', '+faststart',
			'-t', String(reel.durationMs / 1000),
			tmpVideo
		],
		{ stdio: ['pipe', 'ignore', 'pipe'] }
	);
	// After the pages are open, so their renderer processes exist; later ones inherit it.
	lowerPriority([...(ffmpeg.pid ? [ffmpeg.pid] : []), ...chromiumProcesses()]);
	let stderr = '';
	ffmpeg.stderr.on('data', (c) => (stderr = (stderr + c).slice(-4000)));
	const done = new Promise((res, rej) => {
		ffmpeg.on('error', rej);
		ffmpeg.on('close', (code) => (code === 0 ? res(undefined) : rej(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`))));
	});
	// Keep the rejection handled while frames are still being written.
	done.catch(() => undefined);

	try {
		for (let i = 0; i < frames; i += pages.length) {
			if (options.signal?.aborted) throw new Error('Render cancelled');
			const batch = await Promise.all(
				pages.slice(0, Math.min(pages.length, frames - i)).map((p, k) => p.frame(((i + k) * 1000) / fps))
			);
			for (const jpeg of batch) {
				if (!ffmpeg.stdin.write(jpeg)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
			}
			const written = Math.min(frames, i + batch.length);
			if (i % 16 === 0 || written === frames)
				options.onProgress?.({ frame: written, frames, fps: written / ((Date.now() - started) / 1000) });
		}
		ffmpeg.stdin.end();
		await done;
		await rename(tmpVideo, video);

		const first = reel.screens[0];
		const coverT = first ? Math.min(first.endMs - 1, (first.words[0]?.startMs ?? first.startMs) + 350) : 0;
		const cover = join(out, 'cover.jpg');
		await writeFile(cover, await page.frame(coverT, 95));
	} catch (error) {
		ffmpeg.kill('SIGKILL');
		throw error;
	} finally {
		await Promise.all(pages.map((p) => p.close()));
	}

	const caption = join(out, 'caption.txt');
	const src = reel.source;
	if (src) {
		await writeFile(
			caption,
			buildPostCaption({
				surah: src.surah,
				from: src.from,
				to: src.to,
				surahName: src.surahName,
				surahNameArabic: src.surahNameArabic,
				reciterName: src.reciterName,
				translations: src.translations,
				translationName: src.translationName
			})
		);
	}
	return { video, cover: join(out, 'cover.jpg'), caption, seconds: (Date.now() - started) / 1000, frames };
}
