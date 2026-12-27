<script>
	import { FONT_KINDS, FONTS, resplitScreens } from '../../../shared/reel.js';
	import Color from '../controls/Color.svelte';
	import SectionHead from '../controls/SectionHead.svelte';
	import Slider from '../controls/Slider.svelte';
	import Toggle from '../controls/Toggle.svelte';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	// Live sample: the reel's own first screen, so each font shows the real text and its marks.
	/** @param {number} maxChars */
	function resplit(maxChars) {
		const next = resplitScreens($state.snapshot(reel), { maxChars });
		reel.split = next.split;
		reel.screens = next.screens;
		reel.backgrounds = next.backgrounds;
	}

	const groups = Object.entries(FONT_KINDS)
		.map(([kind, label]) => ({ kind, label, fonts: FONTS.filter((f) => f.kind === kind) }))
		.filter((g) => g.fonts.length);

	const hasTranslation = $derived((reel.source?.translations ?? []).some((/** @type {any} */ x) => x.text));

	const sample = $derived(
		reel.screens[0]?.words
			.slice(0, 3)
			.map((/** @type {any} */ w) => w.text)
			.join(' ') || 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ'
	);
</script>

<section class="group">
	<SectionHead title="Font" {reel} paths={['text.font']} />
	<p class="hint">{FONTS.length} fonts. Fonts marked "no waqf marks" hide the small stop signs and silah letters; use a naskh font when those matter.</p>
	<div class="fonts" role="radiogroup" aria-label="Font">
		{#each groups as g (g.kind)}
			<h4>{g.label}</h4>
			{#each g.fonts as font (font.family)}
				<button
					class="choice font"
					class:selected={reel.text.font === font.family}
					role="radio"
					aria-checked={reel.text.font === font.family}
					onclick={() => (reel.text.font = font.family)}
				>
					<span class="name">
						{font.family.replace(/^QC /, '')}
						{#if font.color}<em class="note" title="A colour font: its own colours replace the text colour">colour font</em>{/if}
						{#if !font.marks}<em title="Drops waqf signs and small silah letters">no waqf marks</em>{/if}
					</span>
					<span class="sample" class:ondark={font.color} dir="rtl" style:font-family={`"${font.family}"`}>{sample}</span>
				</button>
			{/each}
		{/each}
	</div>
</section>

<section class="group">
	<SectionHead title="Size and position" {reel} paths={['text.sizePct', 'text.autoFit', 'text.yPct', 'text.widthPct', 'text.lineHeight', 'text.wordSpacingEm']} />
	<Slider label="Size" bind:value={reel.text.sizePct} min={3} max={12} step={0.1} digits={1} unit="%" />
	<Toggle label="Auto-fit" bind:checked={reel.text.autoFit} />
	<p class="hint">Makes each phrase as large as the width allows, up to one and a half times Size, and shrinks a long one that would not fit.</p>
	<Slider label="Vertical" bind:value={reel.text.yPct} min={15} max={85} step={0.5} digits={1} unit="%" />
	<Slider label="Width" bind:value={reel.text.widthPct} min={50} max={98} step={1} unit="%" />
	<Slider label="Line height" bind:value={reel.text.lineHeight} min={1.2} max={2.6} step={0.05} digits={2} />
	<Slider label="Word gap" bind:value={reel.text.wordSpacingEm} min={0} max={0.6} step={0.02} digits={2} unit="em" />
	<p class="hint">Reels set the Arabic at 5–7% of the height, centred around 45–52%.</p>
</section>

<section class="group">
	<SectionHead title="Colour and shadow" {reel} paths={['text.color', 'text.shadow']} />
	<Color label="Text" bind:value={reel.text.color} />
	<Color label="Shadow" bind:value={reel.text.shadow.color} />
	<Slider label="Shadow blur" bind:value={reel.text.shadow.blur} min={0} max={60} step={1} unit="px" />
	<Slider label="Shadow" bind:value={reel.text.shadow.opacity} min={0} max={1} step={0.05} digits={2} />
</section>

<section class="group">
	<SectionHead title="Phrases" {reel} paths={['split.maxChars', 'text.fadeMs', 'text.fadeOutMs', 'text.ayahNumber']} onreset={() => resplit(reel.split.maxChars)} />
	<div class="field">
		<label for="phrase-length">Phrase length</label>
		<input
			id="phrase-length"
			type="range"
			min="0"
			max="60"
			step="2"
			value={reel.split.maxChars}
			oninput={(e) => resplit(Number(e.currentTarget.value))}
		/>
		<span class="mono value">{reel.split.maxChars ? `${reel.split.maxChars} letters` : 'ayah'}</span>
	</div>
	<p class="hint">
		{reel.screens.length} screens. Splits fall on waqf marks and the reciter's pauses; about 20 letters gives
		2–5 word phrases, 0 shows one ayah per screen.
	</p>
	<Slider label="Fade in" bind:value={reel.text.fadeMs} min={0} max={600} step={10} unit=" ms" />
	<Slider label="Fade out" bind:value={reel.text.fadeOutMs} min={0} max={600} step={10} unit=" ms" />
	<Toggle label="Ayah number" bind:checked={reel.text.ayahNumber} />
</section>

<section class="group">
	<SectionHead title="Translation" {reel} paths={['translation']} />
	{#if hasTranslation}
		<Toggle label="Show" bind:checked={reel.translation.show} />
		{#if reel.translation.show}
			<Slider label="Size" bind:value={reel.translation.sizePct} min={1.4} max={4} step={0.1} digits={1} unit="%" />
			<Slider label="Distance" bind:value={reel.translation.gapPct} min={-6} max={15} step={0.5} digits={1} unit="%" />
			<Slider label="Width" bind:value={reel.translation.widthPct} min={50} max={92} step={1} unit="%" />
			<Slider label="Opacity" bind:value={reel.translation.opacity} min={0.3} max={1} step={0.05} digits={2} />
			<Color label="Colour" bind:value={reel.translation.color} />
		{/if}
		<p class="hint">{reel.source.translationName ?? 'Saheeh International'}, the whole ayah under its phrases. Very long ayahs are left out: they would be too small to read.</p>
	{:else}
		<p class="hint">This reel has no saved translation. Make it again from the mushaf to get one.</p>
	{/if}
</section>

<section class="group">
	<SectionHead title="Labels" {reel} paths={['labels.reciter.show', 'labels.reciter.sizePct', 'labels.reciter.yPct', 'labels.surah.show', 'labels.surah.sizePct', 'labels.surah.yPct']} />
	<Toggle label="Reciter" bind:checked={reel.labels.reciter.show} />
	{#if reel.labels.reciter.show}
		<div class="field">
			<label for="reciter-text">Text</label>
			<input id="reciter-text" bind:value={reel.labels.reciter.text} />
			<span></span>
		</div>
		<Slider label="Size" bind:value={reel.labels.reciter.sizePct} min={1} max={4} step={0.1} digits={1} unit="%" />
		<Slider label="Vertical" bind:value={reel.labels.reciter.yPct} min={3} max={97} step={0.5} digits={1} unit="%" />
	{/if}
	<Toggle label="Surah name" bind:checked={reel.labels.surah.show} />
	{#if reel.labels.surah.show}
		<div class="field">
			<label for="surah-text">Text</label>
			<input id="surah-text" dir="auto" bind:value={reel.labels.surah.text} />
			<span></span>
		</div>
		<Slider label="Size" bind:value={reel.labels.surah.sizePct} min={1} max={6} step={0.1} digits={1} unit="%" />
		<Slider label="Vertical" bind:value={reel.labels.surah.yPct} min={3} max={97} step={0.5} digits={1} unit="%" />
	{/if}
</section>

<style>
	.fonts {
		display: grid;
		gap: 6px;
	}
	.font {
		display: grid;
		grid-template-columns: 104px minmax(0, 1fr);
		align-items: center;
		gap: 10px;
		padding: 6px 12px;
		text-align: left;
	}
	.font.selected {
		box-shadow: none;
		background: var(--accent-soft);
	}
	.sample {
		font-size: 24px;
		line-height: 1.7;
		text-align: right;
		white-space: nowrap;
		overflow: hidden;
	}
	/* Colour fonts are light, made for photos: show them on dark. */
	.sample.ondark {
		background: #1b1f24;
		border-radius: var(--r-control);
		padding-inline: 8px;
	}
	.name {
		display: grid;
		font-size: 12.5px;
		color: var(--muted);
	}
	h4 {
		margin: 10px 0 2px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	h4:first-child {
		margin-top: 0;
	}
	.name em.note {
		color: var(--accent);
	}
	.name em {
		font-style: normal;
		font-size: 11.5px;
		color: var(--warn);
	}
	input:not([type]) {
		min-width: 0;
	}
	.value {
		min-width: 48px;
		text-align: right;
	}
</style>
