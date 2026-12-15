<script>
	import { AMBIENCE, BED_FILTERS, REVERBS } from '../../../shared/reel.js';
	import SectionHead from '../controls/SectionHead.svelte';
	import Slider from '../controls/Slider.svelte';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	const NOISE_LABELS = /** @type {Record<string, string>} */ ({ rain: 'Rain hiss', pink: 'Soft noise', brown: 'Deep rumble', white: 'Bright hiss' });
	const noise = Object.keys(BED_FILTERS);
	/** Recorded loops by group (Rain, Wind, Water, Land, Fire). */
	const recorded = Object.entries(AMBIENCE).reduce((groups, [key, a]) => {
		(groups[a.group] ??= []).push({ key, label: a.label });
		return groups;
	}, /** @type {Record<string, Array<{ key: string; label: string }>>} */ ({}));

	/** @param {string} type */
	const pickBed = (type) => {
		reel.audio.bed.type = type;
		if (type !== 'none' && !(reel.audio.bed.volume > 0)) reel.audio.bed.volume = 0.06;
	};
</script>

<section class="group">
	<SectionHead title="Recitation" {reel} paths={['audio.volume', 'audio.fadeInMs', 'audio.fadeOutMs']} />
	<Slider label="Volume" bind:value={reel.audio.volume} min={0} max={1.5} step={0.01} digits={2} />
	<Slider label="Fade in" bind:value={reel.audio.fadeInMs} min={0} max={3000} step={50} unit=" ms" />
	<Slider label="Fade out" bind:value={reel.audio.fadeOutMs} min={0} max={3000} step={50} unit=" ms" />
	{#if reel.source?.loudness}
		<p class="hint">
			Normalised to {reel.source.loudness.target_lufs} LUFS (source {reel.source.loudness.input_lufs} LUFS).
		</p>
	{/if}
</section>

<section class="group">
	<SectionHead title="Space" {reel} paths={['audio.reverb']} />
	<div class="grid" role="radiogroup" aria-label="Reverb">
		{#each Object.entries(REVERBS) as [key, r] (key)}
			<button class="choice" class:selected={reel.audio.reverb.type === key} role="radio" aria-checked={reel.audio.reverb.type === key} onclick={() => (reel.audio.reverb.type = key)}>{r.label}</button>
		{/each}
	</div>
	{#if reel.audio.reverb.type !== 'none'}
		<Slider label="Amount" bind:value={reel.audio.reverb.mix} min={0} max={1} step={0.01} digits={2} />
		<p class="hint">Subtle is best: 0.15 to 0.3. Press play to hear it; the export uses the same reverb.</p>
	{/if}
</section>

<section class="group">
	<SectionHead title="Background sound" {reel} paths={['audio.bed']} />
	<div class="grid" role="radiogroup" aria-label="Background sound">
		<button class="choice" class:selected={reel.audio.bed.type === 'none'} role="radio" aria-checked={reel.audio.bed.type === 'none'} onclick={() => pickBed('none')}>None</button>
		{#each noise as key (key)}
			<button class="choice" class:selected={reel.audio.bed.type === key} role="radio" aria-checked={reel.audio.bed.type === key} onclick={() => pickBed(key)}>{NOISE_LABELS[key] ?? key}</button>
		{/each}
	</div>
	{#each Object.entries(recorded) as [group, items] (group)}
		<h4>{group}</h4>
		<div class="grid" role="radiogroup" aria-label="{group} sounds">
			{#each items as item (item.key)}
				<button class="choice" class:selected={reel.audio.bed.type === item.key} role="radio" aria-checked={reel.audio.bed.type === item.key} onclick={() => pickBed(item.key)}>{item.label}</button>
			{/each}
		</div>
	{/each}
	{#if reel.audio.bed.type !== 'none'}
		<Slider label="Level" bind:value={reel.audio.bed.volume} min={0} max={0.3} step={0.005} digits={3} />
	{/if}
	<p class="hint">Keep it barely audible under the voice. Generated noise or real nature recordings (CC0), never music.</p>
</section>

<style>
	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
	.grid button {
		padding: 6px 8px;
		text-align: center;
	}
	.selected {
		color: var(--accent);
	}
	h4 {
		margin: 8px 0 0;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
</style>
