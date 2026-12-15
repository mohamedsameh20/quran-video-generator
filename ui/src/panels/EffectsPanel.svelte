<script>
	// Moving effects over the picture: particles (weather, light), light leaks, sun rays, mist,
	// glow, film flicker and cinema bars. All drawn by the renderer as a function of time.
	import { PARTICLES } from '../../../shared/reel.js';
	import Color from '../controls/Color.svelte';
	import SectionHead from '../controls/SectionHead.svelte';
	import Slider from '../controls/Slider.svelte';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	const fx = $derived(reel.effects);

	/** @param {string} type */
	function setParticles(type) {
		reel.effects.particles.type = type;
		reel.effects.particles.color = /** @type {any} */ (PARTICLES)[type].color;
		if (type !== 'none' && !(reel.effects.particles.amount > 0)) reel.effects.particles.amount = 0.5;
	}
</script>

<section class="group">
	<SectionHead title="Particles" {reel} paths={['effects.particles']} />
	<div class="chips" role="radiogroup" aria-label="Particles">
		{#each Object.entries(PARTICLES) as [key, p] (key)}
			<button class="choice chip" class:selected={fx.particles.type === key} role="radio" aria-checked={fx.particles.type === key} onclick={() => setParticles(key)}>
				{#if key !== 'none'}<span class="dot" style:background={p.color}></span>{/if}
				{p.label}
			</button>
		{/each}
	</div>
	{#if fx.particles.type !== 'none'}
		<Slider label="Amount" bind:value={reel.effects.particles.amount} min={0.05} max={1} step={0.05} digits={2} />
		<Slider label="Size" bind:value={reel.effects.particles.size} min={0.3} max={3} step={0.05} digits={2} unit="×" />
		<Slider label="Speed" bind:value={reel.effects.particles.speed} min={0} max={3} step={0.05} digits={2} unit="×" />
		<Color label="Colour" bind:value={reel.effects.particles.color} />
	{/if}
	<p class="hint">Drawn over the photo and under the words. Keep them sparse behind the text.</p>
</section>

<section class="group">
	<SectionHead title="Light" {reel} paths={['effects.lightLeak', 'effects.rays', 'effects.bloom', 'effects.fog']} />
	<Slider label="Light leak" bind:value={reel.effects.lightLeak.amount} min={0} max={1} step={0.05} digits={2} />
	{#if fx.lightLeak.amount > 0}
		<Color label="Leak colour" bind:value={reel.effects.lightLeak.color} />
		<Slider label="Leak speed" bind:value={reel.effects.lightLeak.speed} min={0.1} max={3} step={0.05} digits={2} unit="×" />
	{/if}
	<Slider label="Sun rays" bind:value={reel.effects.rays.amount} min={0} max={1} step={0.05} digits={2} />
	{#if fx.rays.amount > 0}
		<Slider label="Ray angle" bind:value={reel.effects.rays.angle} min={-40} max={60} step={1} unit="°" />
	{/if}
	<Slider label="Glow" bind:value={reel.effects.bloom} min={0} max={1} step={0.05} digits={2} />
	<Slider label="Mist" bind:value={reel.effects.fog} min={0} max={1} step={0.05} digits={2} />
</section>

<section class="group">
	<SectionHead title="Film" {reel} paths={['effects.flicker', 'effects.letterbox']} />
	<Slider label="Flicker" bind:value={reel.effects.flicker} min={0} max={1} step={0.05} digits={2} />
	<Slider label="Cinema bars" bind:value={reel.effects.letterbox} min={0} max={1} step={0.05} digits={2} />
	<p class="hint">Film grain, vignette and blur are in the Picture tab.</p>
</section>

<style>
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: 4px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 5px 11px;
		border-radius: 999px;
	}
	.chip.selected {
		color: var(--accent);
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 25%, transparent);
	}
</style>
