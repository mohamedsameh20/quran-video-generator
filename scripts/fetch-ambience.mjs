// Fetches CC0 nature recordings from Openverse (free, no key) and turns each into a seamless
// 60 s loop at the same loudness: assets/ambience/<key>.ogg + credits.json. Run once, then listen
// to every loop before using it (the filter below reads titles and tags, not the sound).
//   node scripts/fetch-ambience.mjs [key ...]      (no keys = all)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(import.meta.dirname, '..', 'assets', 'ambience');
const TMP = join(OUT, '.tmp');
const LOOP_S = 60;
const XFADE_S = 3;
const TARGET_LUFS = -20;

/** key, search words, at least one of these words in the title or tags */
export const SOUNDS = [
	['rain-light', 'light rain', ['rain', 'drizzle']],
	['rain-heavy', 'heavy rain', ['rain', 'downpour']],
	['rain-window', 'rain on window', ['rain']],
	['rain-roof', 'rain on roof', ['rain']],
	['thunder', 'thunderstorm rain', ['thunder']],
	['wind', 'strong wind', ['wind']],
	['wind-desert', 'desert wind', ['wind', 'desert']],
	['blizzard', 'blizzard snow wind', ['blizzard', 'snow', 'wind']],
	['waves', 'ocean waves', ['wave', 'waves', 'ocean', 'sea']],
	['shore', 'calm sea shore', ['sea', 'shore', 'beach', 'waves']],
	['stream', 'stream water', ['stream', 'brook', 'creek']],
	['river', 'river flowing', ['river']],
	['waterfall', 'waterfall', ['waterfall']],
	['birds', 'birds morning forest', ['bird', 'birds', 'birdsong']],
	['forest', 'forest ambience', ['forest', 'woods']],
	['night', 'night crickets', ['cricket', 'crickets', 'insects']],
	['fire', 'fireplace crackling', ['fire', 'fireplace']],
	['campfire', 'campfire', ['campfire', 'fire']],
	['cave', 'cave water drip', ['drip', 'dripping', 'cave']]
];

// Anything with music, voices, people or machines is refused.
const FORBIDDEN = /music|song|sing|voice|speech|talk|people|crowd|child|kid|city|traffic|car\b|cars|engine|road|train|plane|synth|piano|guitar|melod|drone|remix|mix\b|bell|church|radio|tv\b|dog|baby|footstep|meditation|chill|beat|loop music|ambient music/i;

function run(args) {
	const r = spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { encoding: 'utf8' });
	if (r.status !== 0) throw new Error(r.stderr.slice(-800));
	return r.stderr;
}

async function search(words) {
	const url = `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(words)}&license=cc0&page_size=20`;
	const res = await fetch(url, { headers: { 'User-Agent': 'quran-reels (local app)' } });
	if (!res.ok) throw new Error(`Openverse ${res.status}`);
	return (await res.json()).results;
}

function pick(results, need) {
	return results.filter((r) => {
		const tags = r.tags.map((t) => t.name).join(' ');
		const text = `${r.title} ${tags}`;
		return (
			r.duration >= (LOOP_S + XFADE_S + 6) * 1000 &&
			r.duration <= 3 * 3600 * 1000 &&
			!r.mature &&
			r.license === 'cc0' &&
			!FORBIDDEN.test(text) &&
			need.some((w) => new RegExp(`\\b${w}`, 'i').test(text))
		);
	});
}

function loudness(file) {
	const log = run(['-i', file, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-']);
	const m = log.match(/I:\s+(-?[\d.]+) LUFS/);
	return m ? Number(m[1]) : null;
}

async function make([key, words, need], credits) {
	const results = pick(await search(words), need);
	for (const r of results.slice(0, 4)) {
		const raw = join(TMP, `${key}.mp3`);
		const res = await fetch(r.url, { headers: { 'User-Agent': 'quran-reels (local app)' } });
		if (!res.ok) continue;
		writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
		// Skip the first seconds (handling noise), take LOOP + XFADE seconds.
		const start = Math.min(10, Math.max(0, r.duration / 1000 - LOOP_S - XFADE_S - 1) / 2);
		const cut = join(TMP, `${key}.wav`);
		// Seamless loop: the tail after LOOP_S is crossfaded (equal power) into the head.
		const L = LOOP_S, X = XFADE_S;
		run([
			'-ss', String(start), '-t', String(L + X), '-i', raw,
			'-filter_complex',
			`[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=3[a][b][c];` +
				`[a]atrim=0:${X},asetpts=PTS-STARTPTS,afade=t=in:d=${X}:curve=qsin[head];` +
				`[b]atrim=${X}:${L},asetpts=PTS-STARTPTS[body];` +
				`[c]atrim=${L}:${L + X},asetpts=PTS-STARTPTS,afade=t=out:d=${X}:curve=qsin[tail];` +
				`[head][tail]amix=inputs=2:normalize=0[join];[join][body]concat=n=2:v=0:a=1[out]`,
			'-map', '[out]', cut
		]);
		const lufs = loudness(cut);
		if (lufs === null || lufs < -60) continue; // silence
		const gain = TARGET_LUFS - lufs;
		run(['-i', cut, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:level=false`, '-c:a', 'libopus', '-b:a', '64k', join(OUT, `${key}.ogg`)]);
		credits[key] = {
			title: r.title,
			creator: r.creator,
			source: r.foreign_landing_url,
			license: 'CC0 1.0',
			startS: Number(start.toFixed(1)),
			loopS: L,
			sourceLufs: lufs
		};
		console.log(`${key}: ${r.title} by ${r.creator} (${Math.round(r.duration / 1000)} s, ${lufs} LUFS)`);
		return;
	}
	console.log(`${key}: nothing suitable for "${words}"`);
}

mkdirSync(TMP, { recursive: true });
const creditsFile = join(OUT, 'credits.json');
const credits = existsSync(creditsFile) ? JSON.parse(readFileSync(creditsFile, 'utf8')) : {};
const wanted = process.argv.slice(2);
for (const sound of SOUNDS.filter(([key]) => !wanted.length || wanted.includes(key))) {
	try {
		await new Promise((r) => setTimeout(r, 4000)); // Openverse allows few anonymous requests a minute
		await make(sound, credits);
	} catch (e) {
		console.log(`${sound[0]}: failed: ${e.message.split('\n').slice(-2).join(' ')}`);
	}
}
writeFileSync(creditsFile, JSON.stringify(credits, null, '\t') + '\n');
rmSync(TMP, { recursive: true, force: true });
