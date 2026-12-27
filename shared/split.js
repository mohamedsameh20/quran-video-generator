// Splits an ayah into short screens at waqf marks and real pauses (from QuranCaption's MCP lib,
// comments still in French). Shared so the editor can re-split screens live (phrase length).

/** Diacritiques, marques coraniques et tatweel : ils n'élargissent presque pas la ligne. */
export const NON_SPACING = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]|\u0640/gu;

/** Force d'une pause selon la marque de waqf qui termine le mot (mot suivant = nouvel écran). */
const WAQF_BREAK_BONUS = {
	'\u06D8': 3, // ۘ arrêt obligatoire (lāzim)
	'\u06D6': 2, // ۖ arrêt préférable (ṣila awlā)
	'\u06D7': 2, // ۗ arrêt préférable (qalā awlā)
	'\u06DA': 2, // ۚ arrêt permis (jāʾiz)
	'\u06DB': 0.5, // ۛ arrêt sur l'un des deux points (muʿānaqa)
	'\u06D9': -3 // ۙ ne pas s'arrêter (lā)
};

/** Particules après lesquelles on ne coupe pas : elles introduisent le mot suivant. */
const BIND_FORWARD = new Set(
	[
		'من',
		'عن',
		'على',
		'إلى',
		'في',
		'ما',
		'مآ',
		'لا',
		'لآ',
		'أن',
		'إن',
		'لم',
		'لن',
		'قد',
		'ٱلذين',
		'ٱلتي',
		'ٱلذي',
		'يا',
		'يآ',
		'أو',
		'بما',
		'لما',
		'مما',
		'عما',
		'كما',
		'إذا',
		'إذ',
		'لو',
		'حتى',
		'ثم',
		'قل',
		'بل',
		'و',
		'ف',
		'أم'
	].map((word) => word.normalize('NFC'))
);

/**
 * "illā" (except) stays on the same screen as what it follows and what it excepts: "there is no
 * deity except | Him" or "there is no deity | except Him" would show a false statement.
 */
const EXCEPT = 'إلا'.normalize('NFC');

/** Débuts de proposition devant lesquels une coupure se lit naturellement. */
const CLAUSE_STARTERS = new Set(['ثم', 'قل', 'إن', 'إنما', 'إذا', 'بل', 'لكن', 'ولكن']);

/**
 * Forme de base d'un mot : lettres seules, sans diacritiques ni marques coraniques.
 * @param {string} text Mot affiché.
 * @returns {string} Lettres du mot.
 */
function baseLetters(text) {
	return text.replace(NON_SPACING, '').normalize('NFC');
}

/**
 * Largeur visuelle approximative d'un mot : nombre de lettres de base, sans les signes.
 * @param {string} text Mot affiché.
 * @returns {number} Largeur en lettres.
 */
export function visualWidth(text) {
	return [...text.replace(NON_SPACING, '')].length;
}

/**
 * Découpe un verset en écrans courts. Les coupures préfèrent les marques de waqf et les vraies
 * pauses du récitateur, chaque écran tient en `maxChars` lettres de base (environ deux lignes) et
 * les écrans d'un seul mot sont évités.
 * @param {Array<{ text: string; startMs: number; endMs: number }>} words Mots du verset (timings relatifs).
 * @param {{ maxChars?: number; minWords?: number }} [options] Largeur maximale d'un écran et nombre minimal de mots.
 * @returns {Array<[number, number]>} Plages `[premier, dernier]` (indices inclusifs) de chaque écran.
 */
export function splitAyahChunks(words, options = {}) {
	const { maxChars = 42, minWords = 2 } = options;
	const n = words.length;
	if (n === 0) return [];
	const widths = words.map((word) => visualWidth(word.text));
	const prefix = [0];
	for (const width of widths) prefix.push(prefix[prefix.length - 1] + width);
	/** @param {number} i @param {number} j */
	const span = (i, j) => prefix[j + 1] - prefix[i] + (j - i);
	if (maxChars <= 0 || span(0, n - 1) <= maxChars) return [[0, n - 1]];

	/**
	 * Qualité d'une coupure après le mot `k` : marque de waqf et vraie pause d'abord, puis indices
	 * de langue quand le récitateur enchaîne (hamzat al-waṣl, particule, début de proposition).
	 */
	const breakBonus = (/** @type {number} */ k) => {
		let bonus = 0;
		for (const [mark, value] of Object.entries(WAQF_BREAK_BONUS)) {
			if (words[k].text.includes(mark)) bonus = value;
		}
		const gap = Math.max(0, words[k + 1].startMs - words[k].endMs);
		bonus += Math.min(gap, 1200) / 400;
		if (gap >= 300) return bonus;
		const current = baseLetters(words[k].text);
		const next = baseLetters(words[k + 1].text);
		// ٱ (hamzat al-waṣl) : le mot suivant se prononce lié au précédent.
		if (next.startsWith('\u0671')) bonus -= 2;
		if (BIND_FORWARD.has(current)) bonus -= 2;
		if (current === EXCEPT || next === EXCEPT) bonus -= 8;
		if (CLAUSE_STARTERS.has(next)) bonus += 0.8;
		else if (/^[وف]/u.test(next) && next.length > 2) bonus += 0.6;
		return bonus;
	};
	const target = maxChars * 0.7;
	/** Coût d'un écran : un écran de plus coûte 1, s'écarter de la largeur cible coûte aussi. */
	const chunkCost = (/** @type {number} */ i, /** @type {number} */ j) => {
		const width = span(i, j);
		if (j > i && width > maxChars) return Infinity;
		const imbalance = (width - target) / target;
		const tooShort = j - i + 1 < minWords ? 2 : 0;
		return 1 + 1.5 * imbalance * imbalance + tooShort;
	};

	const best = Array(n + 1).fill(Infinity);
	const from = Array(n + 1).fill(0);
	best[0] = 0;
	for (let j = 0; j < n; j++) {
		for (let i = j; i >= 0; i--) {
			const cost = chunkCost(i, j);
			if (cost === Infinity) break;
			const total = best[i] + cost - (i > 0 ? 0.8 * breakBonus(i - 1) : 0);
			if (total < best[j + 1]) {
				best[j + 1] = total;
				from[j + 1] = i;
			}
		}
	}
	/** @type {Array<[number, number]>} */
	const chunks = [];
	for (let end = n; end > 0; end = from[end]) chunks.unshift([from[end], end - 1]);
	return chunks;
}
