// One-time builder of assets/mushaf/layout.json: which words sit on which of the 15 lines of each
// page of the Madinah mushaf (KFGQPC, QPC v2 layout), from the quran.com API v4. Only line numbers
// and word ranges are kept; the glyphs come from the QPC v2 page fonts and qpc-v2.json.
// Run: node scripts/build-mushaf-layout.mjs  (about 3 minutes, one request per page)
//
// The API answers in the layout of the font fields it is asked for: without code_v2/v2_page it
// uses another edition whose page breaks differ (e.g. 94:3–8 on page 596 instead of 597), so
// code_v2 and v2_page are always requested. `verses/by_page/N` also returns some verses of page
// N+1, so every word is placed by its own v2_page and line_number, and the result is checked
// against qpc-v2.json (same glyph code, every word exactly once, in order, 15 lines per page).
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(APP, 'assets', 'mushaf', 'layout.json');
const API = 'https://api.quran.com/api/v4/verses/by_page';
const PAGES = 604;
const LINES = 15;

/** @param {number} page */
async function fetchPage(page) {
	/** @type {any[]} */
	const verses = [];
	for (let p = 1; ; p++) {
		const params = new URLSearchParams({ words: 'true', word_fields: 'line_number,page_number,v2_page,code_v2', per_page: '50', page: String(p), mushaf: '1' });
		let response;
		for (let attempt = 0; attempt < 4; attempt++) {
			response = await fetch(`${API}/${page}?${params}`, { headers: { 'user-agent': 'quran-reels/0.1 (local tool)' } });
			if (response.ok) break;
			await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
		}
		if (!response?.ok) throw new Error(`page ${page}: HTTP ${response?.status}`);
		const data = await response.json();
		verses.push(...data.verses);
		if (!data.pagination.next_page) break;
	}
	return verses;
}

/** @type {Record<string, string>} */
const glyphs = JSON.parse(readFileSync(join(APP, 'assets', 'mushaf', 'qpc-v2.json'), 'utf8'));
// qpc-v2.json is not stored in mushaf order: sort by surah, ayah, word.
const order = Object.keys(glyphs)
	.map((k) => k.split(':').map(Number))
	.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
	.map((k) => k.join(':'));

// Raw placements are cached (pass a path as the first argument) so a rerun needs no requests.
const RAW = process.argv[2];
/** @type {Map<string, { page: number; line: number; code: string }>} */
let placed = new Map();
if (RAW && existsSync(RAW)) placed = new Map(Object.entries(JSON.parse(readFileSync(RAW, 'utf8'))));
else {
	for (let page = 1; page <= PAGES; page++) {
		for (const verse of await fetchPage(page)) {
			for (const word of verse.words) placed.set(`${verse.verse_key}:${word.position}`, { page: word.v2_page, line: word.line_number, code: word.code_v2 });
		}
		if (page % 50 === 0) console.log(`page ${page}/${PAGES}`);
		await new Promise((r) => setTimeout(r, 120));
	}
	if (RAW) await writeFile(RAW, JSON.stringify(Object.fromEntries(placed)));
}

const problems = [];
// quran.com puts a space between a hizb-quarter mark (۞) and its word; the glyphs are the same.
const wrongGlyph = order.filter((k) => placed.has(k) && placed.get(k)?.code.replace(/ /g, '') !== glyphs[k]);
if (wrongGlyph.length) problems.push(`${wrongGlyph.length} glyph codes differ from qpc-v2.json, first: ${wrongGlyph.slice(0, 5).join(' ')}`);
const missing = order.filter((k) => !placed.has(k));
if (missing.length) problems.push(`${missing.length} words missing, first: ${missing.slice(0, 5).join(' ')}`);

// Words in order → lines per page.
/** @type {Map<number, Map<number, string[]>>} */
const pageLines = new Map();
let previous = { page: 1, line: 1 };
for (const key of order) {
	const at = placed.get(key);
	if (!at) continue;
	if (at.page < previous.page || (at.page === previous.page && at.line < previous.line)) problems.push(`${key} goes back to ${at.page}:${at.line}`);
	previous = at;
	if (!pageLines.has(at.page)) pageLines.set(at.page, new Map());
	const lines = /** @type {Map<number, string[]>} */ (pageLines.get(at.page));
	if (!lines.has(at.line)) lines.set(at.line, []);
	/** @type {string[]} */ (lines.get(at.line)).push(key);
}

/** @type {Record<number, Array<Array<string | number>>>} */
const pages = {};
for (let page = 1; page <= PAGES; page++) pages[page] = [];
for (let page = 1; page <= PAGES; page++) {
	for (const [line, keys] of /** @type {Map<number, string[]>} */ (pageLines.get(page))) {
		pages[page].push([line, keys[0], keys[keys.length - 1]]);
		const [surah, ayah, word] = keys[0].split(':').map(Number);
		if (ayah !== 1 || word !== 1) continue;
		// A surah starts here: its header (and basmala, except Al-Fatihah and At-Tawbah) sit just
		// above, on the previous page's last lines when the surah starts at the top of a page.
		const above = surah !== 1 && surah !== 9 ? ['basmala', 'surah'] : ['surah'];
		above.forEach((kind, i) => {
			let p = page;
			let l = line - 1 - i;
			if (l < 1) {
				p = page - 1;
				l += LINES;
			}
			pages[p].push(kind === 'surah' ? [l, 'surah', surah] : [l, 'basmala']);
		});
	}
}
for (let page = 1; page <= PAGES; page++) {
	pages[page].sort((a, b) => Number(a[0]) - Number(b[0]));
	const used = pages[page].map((l) => Number(l[0]));
	const expected = page <= 2 ? 8 : LINES;
	if (used.length !== expected || used.some((l, i) => l !== i + 1)) problems.push(`page ${page}: lines ${used.join(',')}`);
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(
	OUT,
	JSON.stringify({
		source: 'quran.com API v4 (verses/by_page, mushaf=1, word page_number + line_number), Madinah mushaf QPC v2 layout (KFGQPC)',
		format: 'pages[n] = list of [line, firstWordKey, lastWordKey] | [line, "surah", n] | [line, "basmala"]',
		pages
	})
);
console.log(`wrote ${OUT}`);
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'all words placed once, in order; every page has its 15 lines');
