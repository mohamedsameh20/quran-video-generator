<script>
	import { FONTS, resplitScreens } from '../../../shared/reel.js';
	import Color from '../controls/Color.svelte';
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

	const sample = $derived(
		reel.screens[0]?.words
			.slice(0, 3)
			.map((/** @type {any} */ w) => w.text)
			.join(' ') || 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ'
	);
</script>

<section class="group">
	<h3>Font</h3>
	<div class="fonts" role="radiogroup" aria-label="Font">
		{#each FONTS as font (font.family)}
			<button
				class="font"
				class:selected={reel.text.font === font.family}
				role="radio"
				aria-checked={reel.text.font === font.family}
				onclick={() => (reel.text.font = font.family)}
			>
				<span class="sample" dir="rtl" style:font-family={`"${font.family}"`}>{sample}</span>
				<span class="name">
					{font.family.replace(/^QC /, '')}
					{#if !font.marks}<span class="warn" title="Drops waqf signs and small silah letters">no waqf marks</span>{/if}
				</span>
			</button>
		{/each}
	</div>
</section>

<section class="group">
	<h3>Size and position</h3>
	<Slider label="Size" bind:value={reel.text.sizePct} min={3} max={12} step={0.1} digits={1} unit="%" />
	<Slider label="Vertical" bind:value={reel.text.yPct} min={15} max={85} step={0.5} digits={1} unit="%" />
	<Slider label="Width" bind:value={reel.text.widthPct} min={50} max={98} step={1} unit="%" />
	<Slider label="Line height" bind:value={reel.text.lineHeight} min={1.2} max={2.6} step={0.05} digits={2} />
	<Slider label="Word gap" bind:value={reel.text.wordSpacingEm} min={0} max={0.6} step={0.02} digits={2} unit="em" />
	<p class="hint">Reels set the Arabic at 5–7% of the height, centred around 45–52%.</p>
</section>

<section class="group">
	<h3>Colour and shadow</h3>
	<Color label="Text" bind:value={reel.text.color} />
	<Color label="Shadow" bind:value={reel.text.shadow.color} />
	<Slider label="Shadow blur" bind:value={reel.text.shadow.blur} min={0} max={60} step={1} unit="px" />
	<Slider label="Shadow" bind:value={reel.text.shadow.opacity} min={0} max={1} step={0.05} digits={2} />
</section>

<section class="group">
	<h3>Phrases</h3>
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
	<h3>Labels</h3>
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
		gap: 2px;
		text-align: right;
		padding: 8px 12px;
		background: var(--bg);
	}
	.font.selected {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.sample {
		font-size: 26px;
		line-height: 1.6;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name {
		text-align: left;
		font-size: 11px;
		color: var(--muted);
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.warn {
		color: var(--danger);
	}
	input:not([type]) {
		min-width: 0;
	}
	.value {
		min-width: 48px;
		text-align: right;
	}
</style>
