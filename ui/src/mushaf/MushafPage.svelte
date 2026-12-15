<script>
	import { arabicDigits, BASMALA, getPage, loadBasmalaFont, loadPageFont, loadSurahFont, pad3, pageFamily, textWidth } from './mushaf.js';

	/**
	 * @type {{
	 *   page: number;
	 *   width: number;
	 *   selection: { surah: number; from: number; to: number } | null;
	 *   hover: string;
	 *   ondown: (s: number, a: number, e: PointerEvent) => void;
	 *   onenter: (s: number, a: number) => void;
	 *   onleave: () => void;
	 * }}
	 */
	let { page, width, selection, hover, ondown, onenter, onleave } = $props();

	/**
	 * Line width in font sizes. QPC v2 glyphs are not pre-justified: full lines measure 13–20 em
	 * without gaps (median page maximum 17.5, measured on every 7th page), so lines are justified
	 * with word gaps and a page whose widest line needs more room gets a smaller font.
	 */
	const LINE_EM = 18.6;
	const GAP_EM = 0.12;

	/** @type {Awaited<ReturnType<typeof getPage>> | null} */
	let data = $state(null);
	let ready = $state(false);
	let error = $state('');

	$effect(() => {
		const p = page;
		ready = false;
		error = '';
		Promise.all([getPage(p), loadPageFont(p), loadBasmalaFont(), loadSurahFont()])
			.then(([d]) => {
				if (p !== page) return;
				data = d;
				ready = true;
			})
			.catch((e) => {
				if (p === page) error = String(e.message ?? e);
			});
	});

	const family = $derived(pageFamily(page));

	// Natural width of each line (glyphs only) in font sizes.
	const lineEm = $derived.by(() => {
		if (!ready || !data) return /** @type {Map<number, number>} */ (new Map());
		return new Map(
			data.lines
				.filter((l) => l.type === 'text')
				.map((l) => [l.line, textWidth(l.words.map((/** @type {any} */ w) => w.code).join(''), family, 100) / 100])
		);
	});
	const needed = $derived(
		Math.max(LINE_EM, ...(data?.lines ?? []).filter((l) => l.type === 'text').map((l) => (lineEm.get(l.line) ?? 0) + GAP_EM * (l.words.length - 1)))
	);
	const fontSize = $derived(width / needed);
	const lineHeight = $derived(width / 9.2);

	/** Pages 1–2 and short closing lines are centred, like the printed page. @param {any} line */
	const centred = (line) => page <= 2 || (lineEm.get(line.line) ?? LINE_EM) < LINE_EM * 0.6;

	/** @param {any} w */
	const selected = (w) => selection !== null && w.s === selection.surah && w.a >= selection.from && w.a <= selection.to;
</script>

<div class="page" style="--w:{width}px; --fs:{fontSize}px; --lh:{lineHeight}px" class:loading={!ready}>
	<div class="running">
		<span>{data?.surahs.map((s) => s.arabic).join('  ') ?? ''}</span>
		<span>{data ? `الجزء ${arabicDigits(data.juz)}` : ''}</span>
	</div>

	<div class="lines" style="font-family: '{family}'" class:first={page <= 2}>
		{#if error}
			<p class="error">{error}</p>
		{:else if data}
			{#each data.lines as line (line.line)}
				{#if line.type === 'surah'}
					<div class="line surah">
						<span class="frame"><span class="name">{pad3(line.surah)}</span></span>
					</div>
				{:else if line.type === 'basmala'}
					<div class="line basmala">{BASMALA}</div>
				{:else}
					<div class="line text" class:centred={centred(line)}>
						{#each line.words as w (`${w.s}:${w.a}:${w.w}`)}
							<span
								class="w"
								class:end={w.end}
								class:sel={selected(w)}
								class:edge={selected(w) && (w.a === selection?.from || w.a === selection?.to)}
								class:hov={hover === `${w.s}:${w.a}`}
								onpointerdown={(e) => ondown(w.s, w.a, e)}
								onpointerenter={() => onenter(w.s, w.a)}
								onpointerleave={onleave}
								role="button"
								tabindex="-1"
								aria-label="{w.s}:{w.a}">{w.code}</span
							>
						{/each}
					</div>
				{/if}
			{/each}
		{/if}
	</div>

	<div class="folio">{arabicDigits(page)}</div>
</div>

<style>
	.page {
		--ink: #1f1a12;
		--paper: #fbf6e9;
		--gold: #b48a3c;
		width: calc(var(--w) * 1.16);
		padding: calc(var(--w) * 0.05) calc(var(--w) * 0.08) calc(var(--w) * 0.04);
		display: grid;
		grid-template-rows: auto auto auto;
		gap: calc(var(--w) * 0.012);
		color: var(--ink);
		background: var(--paper);
		border-radius: 3px;
		box-shadow:
			0 0 0 1px rgba(180, 138, 60, 0.35),
			var(--shadow);
		user-select: none;
		touch-action: none;
	}
	.running {
		display: flex;
		justify-content: space-between;
		direction: rtl;
		font-family: 'Scheherazade UI', 'Noto Naskh Arabic', serif;
		font-size: calc(var(--w) * 0.032);
		color: #7a6440;
		border-bottom: 1px solid rgba(180, 138, 60, 0.45);
		padding-bottom: calc(var(--w) * 0.006);
		min-height: 1.6em;
	}
	.lines {
		direction: rtl;
		font-size: var(--fs);
		transition: opacity 160ms ease;
	}
	.loading .lines {
		opacity: 0;
	}
	.lines.first {
		padding-block: calc(var(--lh) * 1.2);
	}
	.line {
		height: var(--lh);
		display: flex;
		align-items: center;
		white-space: nowrap;
	}
	.line.text .w {
		flex-grow: 1;
		text-align: center;
		line-height: var(--lh);
		cursor: pointer;
		transition:
			background-color 90ms ease,
			color 90ms ease;
	}
	.line.text .w:first-child {
		text-align: start;
	}
	.line.text .w:last-child {
		text-align: end;
	}
	.line.text.centred {
		justify-content: center;
	}
	.line.text.centred .w {
		flex-grow: 0;
		padding-inline: calc(var(--fs) * 0.12);
	}
	.w.hov {
		background: var(--mushaf-hover, rgba(180, 138, 60, 0.13));
	}
	.w.sel {
		background: var(--mushaf-sel, rgba(222, 164, 48, 0.3));
		color: var(--mushaf-sel-ink, #3d2604);
	}
	.w.sel.edge,
	.w.sel.hov {
		background: var(--mushaf-sel-edge, rgba(222, 164, 48, 0.42));
	}
	.line.basmala {
		justify-content: center;
		font-family: 'qpc-basmala';
		font-size: calc(var(--fs) * 0.95);
	}
	.line.surah {
		justify-content: center;
	}
	.frame {
		width: 100%;
		height: calc(var(--lh) * 0.82);
		display: grid;
		place-items: center;
		border: 1.5px solid var(--gold);
		border-radius: calc(var(--lh) * 0.41);
		box-shadow:
			inset 0 0 0 3px var(--paper),
			inset 0 0 0 4px rgba(180, 138, 60, 0.6);
		background: linear-gradient(90deg, rgba(180, 138, 60, 0.12), rgba(180, 138, 60, 0.03) 30%, rgba(180, 138, 60, 0.03) 70%, rgba(180, 138, 60, 0.12));
	}
	.name {
		font-family: 'qpc-surahs';
		font-size: calc(var(--lh) * 0.78);
		line-height: 1;
		color: #3a2a0c;
	}
	.folio {
		text-align: center;
		font-family: 'Scheherazade UI', 'Noto Naskh Arabic', serif;
		font-size: calc(var(--w) * 0.034);
		color: #7a6440;
	}
	.error {
		direction: ltr;
		font-family: system-ui, sans-serif;
		font-size: 13px;
		color: #9b2c22;
	}
</style>
