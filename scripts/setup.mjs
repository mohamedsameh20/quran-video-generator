#!/usr/bin/env node
// One-time setup, safe to run again: checks Node, FFmpeg and a browser, downloads the 604 mushaf
// page fonts (quran.com, ~95 MB, for offline use) and builds the editor.
//   npm run setup      do it
//   npm run doctor     only check, change nothing
// Prints one line per check ("ok", "fix: …") and exits 1 if something must be fixed by hand.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const checkOnly = process.argv.includes('--check');
let problems = 0;

const ok = (/** @type {string} */ what) => console.log(`ok    ${what}`);
const fix = (/** @type {string} */ what, /** @type {string} */ how) => {
	problems++;
	console.log(`fix   ${what}: ${how}`);
};

// Node
const major = Number(process.versions.node.split('.')[0]);
if (major >= 20) ok(`Node ${process.versions.node}`);
else fix(`Node ${process.versions.node}`, 'install Node 20 or newer');

// Dependencies
if (existsSync(join(APP, 'node_modules', 'vite'))) ok('npm dependencies');
else fix('npm dependencies', 'run npm install');

// FFmpeg (with the filters the export uses)
for (const tool of ['ffmpeg', 'ffprobe']) {
	const r = spawnSync(tool, ['-version'], { encoding: 'utf8' });
	if (r.status === 0) ok(`${tool} ${r.stdout.split(' ')[2] ?? ''}`);
	else fix(tool, 'install FFmpeg and put ffmpeg/ffprobe on the PATH (https://ffmpeg.org/download.html)');
}
const filters = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? '';
const missing = ['afir', 'anoisesrc', 'loudnorm', 'ebur128'].filter((f) => !new RegExp(`\\s${f}\\s`).test(filters));
if (filters && missing.length) fix('FFmpeg filters', `this FFmpeg lacks ${missing.join(', ')}; install a full build`);

// Browser
if (existsSync(join(APP, 'node_modules', 'playwright-core'))) {
	const { findChromium } = await import('../server/chromium.mjs');
	const browser = findChromium();
	if (browser) ok(`browser ${browser}`);
	else fix('Chromium or Chrome', 'run "npx playwright install chromium", or set QR_CHROMIUM to a Chrome/Chromium path');
}

// Mushaf page fonts
const fontDir = join(APP, 'assets', 'mushaf', 'fonts');
const have = existsSync(fontDir) ? readdirSync(fontDir).filter((f) => /^QPC2_p\d{3}\.woff2$/.test(f)).length : 0;
if (have === 604) ok('mushaf page fonts (604)');
else if (checkOnly) console.log(`note  mushaf page fonts: ${have} of 604 (missing pages are fetched from quran.com when opened; npm run setup gets all)`);
else {
	const { fetchMushafFont } = await import('../server/mushaf.mjs');
	const pages = Array.from({ length: 604 }, (_, i) => `QPC2_p${String(i + 1).padStart(3, '0')}.woff2`);
	let done = 0;
	let failed = 0;
	process.stdout.write(`get   mushaf page fonts from quran.com (${604 - have} to download) `);
	const queue = [...pages];
	await Promise.all(
		Array.from({ length: 8 }, async () => {
			for (let name = queue.shift(); name; name = queue.shift()) {
				try {
					await fetchMushafFont(name);
				} catch {
					failed++;
				}
				if (++done % 60 === 0) process.stdout.write('.');
			}
		})
	);
	console.log('');
	if (failed) fix('mushaf page fonts', `${failed} downloads failed; run npm run setup again when online`);
	else ok('mushaf page fonts (604)');
}

// Editor build
if (existsSync(join(APP, 'dist', 'index.html'))) ok('editor built');
else if (checkOnly) console.log('note  editor not built yet (npm run up builds it)');
else {
	const r = spawnSync(process.execPath, [join(APP, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: APP, stdio: 'ignore' });
	if (r.status === 0) ok('editor built');
	else fix('editor build', 'run npx vite build and read the error');
}

console.log(problems ? `\n${problems} thing(s) to fix, then run this again.` : '\nReady. Start with: npm run up');
process.exit(problems ? 1 : 0);
