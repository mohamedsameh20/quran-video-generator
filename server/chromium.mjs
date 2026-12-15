// Finds a Chromium or Chrome for previews, stills and export. Order: $QR_CHROMIUM, the browser
// Playwright downloads (`npx playwright install chromium`), then common install places and PATH.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { chromium } from 'playwright-core';

const NAMES = ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome'];

/** @returns {string[]} Places to look, most specific first. */
function candidates() {
	let bundled = '';
	try {
		bundled = chromium.executablePath();
	} catch {
		// playwright-core without a downloaded browser
	}
	const user = process.env.USER ?? process.env.USERNAME ?? '';
	const fixed = [
		process.env.QR_CHROMIUM,
		bundled,
		`/etc/profiles/per-user/${user}/bin/chromium`,
		join(homedir(), '.nix-profile', 'bin', 'chromium'),
		'/run/current-system/sw/bin/chromium',
		'/usr/bin/chromium',
		'/usr/bin/chromium-browser',
		'/usr/bin/google-chrome',
		'/usr/bin/google-chrome-stable',
		'/snap/bin/chromium',
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/Applications/Chromium.app/Contents/MacOS/Chromium',
		'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
		'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
	];
	const onPath = (process.env.PATH ?? '').split(delimiter).flatMap((dir) => NAMES.map((n) => join(dir, n)));
	return [...fixed, ...onPath].filter((p) => typeof p === 'string' && p.length > 0);
}

/** @returns {string | null} Path of a Chromium/Chrome executable, or null. */
export function findChromium() {
	return candidates().find((p) => existsSync(p)) ?? null;
}
