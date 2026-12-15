<script>
	import { AUDIO_BEDS } from '../../../shared/reel.js';
	import Slider from '../controls/Slider.svelte';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	const BED_LABELS = { none: 'None', rain: 'Rain hiss', pink: 'Soft noise', brown: 'Deep wind' };
</script>

<section class="group">
	<h3>Recitation</h3>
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
	<h3>Background noise</h3>
	<div class="beds" role="radiogroup" aria-label="Background noise">
		{#each AUDIO_BEDS as bed (bed)}
			<button
				class:selected={reel.audio.bed.type === bed}
				role="radio"
				aria-checked={reel.audio.bed.type === bed}
				onclick={() => (reel.audio.bed.type = bed)}>{BED_LABELS[/** @type {keyof typeof BED_LABELS} */ (bed)]}</button
			>
		{/each}
	</div>
	{#if reel.audio.bed.type !== 'none'}
		<Slider label="Level" bind:value={reel.audio.bed.volume} min={0} max={0.3} step={0.005} digits={3} />
		<p class="hint">Keep it barely audible under the voice. Generated noise only, no music.</p>
	{/if}
</section>

<style>
	.beds {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
	.selected {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
</style>
