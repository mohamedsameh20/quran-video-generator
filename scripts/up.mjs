// `npm run up`: starts the app in the background (if it is not running), waits until it answers,
// opens the browser and returns. Made for agents: the command ends in seconds.
// Log: .server.log in the app folder.
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const URL_ = `http://127.0.0.1:${process.env.QR_PORT ?? 5177}`;
const up = async () => {
	try {
		return (await fetch(`${URL_}/api/meta`, { signal: AbortSignal.timeout(1500) })).ok;
	} catch {
		return false;
	}
};

if (!(await up())) {
	const log = openSync(join(APP, '.server.log'), 'a');
	spawn(process.execPath, [join(APP, 'server', 'index.mjs'), '--no-open'], { cwd: APP, detached: true, stdio: ['ignore', log, log] }).unref();
	process.stdout.write('Starting Quran Reels (the first start builds the editor)');
	let ok = false;
	for (let i = 0; i < 240 && !ok; i++) {
		await new Promise((r) => setTimeout(r, 500));
		ok = await up();
		if (i % 4 === 3) process.stdout.write('.');
	}
	console.log('');
	if (!ok) {
		console.error(`It did not start. See ${join(APP, '.server.log')}`);
		process.exit(1);
	}
}
if (process.env.QR_NO_OPEN === '1' || process.argv.includes('--no-open')) {
	console.log(`Quran Reels is running: ${URL_}`);
	process.exit(0);
}
const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
spawn(opener, [URL_], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
console.log(`Quran Reels is running: ${URL_} (opened in the browser)`);
console.log('Agent: now call the MCP tool wait_for_start and keep calling it.');
