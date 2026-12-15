// Mushaf data and fonts for the picker. Each page is drawn with its own QPC v2 font (the printed
// Madinah page, glyph for glyph); fonts load on demand and stay loaded.

export const PAGE_COUNT = 604;
export const BASMALA = 'ﭑﭒﭓ';

/** @type {Map<string, Promise<string>>} */
const fonts = new Map();

/**
 * Loads a font once and resolves with its family name.
 * @param {string} family
 * @param {string} url
 */
function loadFont(family, url) {
	if (!fonts.has(family)) {
		const face = new FontFace(family, `url(${url})`, { display: 'block' });
		fonts.set(
			family,
			face.load().then((f) => {
				document.fonts.add(f);
				return family;
			})
		);
	}
	return /** @type {Promise<string>} */ (fonts.get(family));
}

export const pad3 = (/** @type {number} */ n) => String(n).padStart(3, '0');
export const pageFamily = (/** @type {number} */ page) => `qpc-p${pad3(page)}`;
export const loadPageFont = (/** @type {number} */ page) => loadFont(pageFamily(page), `/mushaf/fonts/QPC2_p${pad3(page)}.woff2`);
export const loadBasmalaFont = () => loadFont('qpc-basmala', '/mushaf/fonts/QPC2BSML.ttf');
export const loadSurahFont = () => loadFont('qpc-surahs', '/assets/fonts/Surahs.ttf');

/** @type {Map<number, Promise<any>>} */
const pages = new Map();

/** @param {number} page @returns {Promise<{ page: number; juz: number; hizb: number; surahs: Array<{ id: number; name: string; arabic: string }>; lines: any[] }>} */
export function getPage(page) {
	if (!pages.has(page)) {
		pages.set(
			page,
			fetch(`/api/mushaf/page/${page}`).then((r) => {
				if (!r.ok) throw new Error(`page ${page}: HTTP ${r.status}`);
				return r.json();
			})
		);
	}
	return /** @type {Promise<any>} */ (pages.get(page));
}

/** Pages shown together, right page first (page 1 sits on the right, as in a printed mushaf). */
export const spreadOf = (/** @type {number} */ page) => (page % 2 ? [page, Math.min(page + 1, PAGE_COUNT)] : [page - 1, page]);

/** Arabic-Indic digits. @param {number} n */
export const arabicDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

/** Lowercase Latin/Arabic without diacritics, hyphens or apostrophes (surah search). @param {string} s */
export const searchKey = (s) =>
	s
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ًͯ-ٰٟۖ-ۭ'’`\-\s]/g, '')
		.replace(/[أإآٱ]/g, 'ا')
		.replace(/^(al|an|ash|as|at|ad|ar|az)(?=[a-z])/, '');

/** "0:22" style duration. @param {number} ms */
export const seconds = (ms) => `${Math.round(ms / 1000)} s`;

/** Width of glyph text in a loaded font (canvas), for line justification. */
const canvas = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
/** @param {string} text @param {string} family @param {number} size */
export function textWidth(text, family, size) {
	if (!canvas) return 0;
	canvas.font = `${size}px "${family}"`;
	return canvas.measureText(text).width;
}
