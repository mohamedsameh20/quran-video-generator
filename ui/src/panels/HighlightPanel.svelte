<script>
	import { onMount } from 'svelte';
	import { HIGHLIGHT_STYLES } from '../../../shared/reel.js';
	import { wordCss } from '../../../shared/renderer.js';
	import Color from '../controls/Color.svelte';
	import SectionHead from '../controls/SectionHead.svelte';
	import Slider from '../controls/Slider.svelte';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	const LABELS = {
		none: 'None',
		color: 'Colour',
		glow: 'Glow',
		sweep: 'Sweep',
		karaoke: 'Karaoke',
		spotlight: 'Spotlight',
		reveal: 'Reveal',
		single: 'One word'
	};

	// Three words of the reel's first screen on a looping 3 s clock: the cards use the render's
	// own wordCss, so what you pick is what you get.
	const SPAN = 800;
	const LOOP = 3 * SPAN + 600;
	const words = $derived(
		(reel.screens[0]?.words.slice(0, 3) ?? []).map((/** @type {any} */ w, i) => ({
			text: w.text,
			startMs: 200 + i * SPAN,
			endMs: 200 + (i + 1) * SPAN - 60
		}))
	);
	let clock = $state(0);
	onMount(() => {
		let raf = 0;
		const start = performance.now();
		const tick = () => {
			clock = (performance.now() - start) % LOOP;
			raf = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(raf);
	});

	/** @param {string} style */
	function previewReel(style) {
		return {
			...reel,
			format: { ...reel.format, height: 1920 * 0.25 },
			highlight: { ...reel.highlight, style }
		};
	}

	/** @param {number} t */
	function currentIndex(t) {
		let index = 0;
		words.forEach((w, i) => {
			if (w.startMs <= t) index = i;
		});
		return index;
	}

	/** @param {Record<string, string>} css */
	const styleString = (css) =>
		Object.entries(css)
			.map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value}`)
			.join(';');
</script>

<section class="group">
	<SectionHead title="Highlight style" {reel} paths={['highlight.style']} />
	<div class="styles" role="radiogroup" aria-label="Highlight style">
		{#each HIGHLIGHT_STYLES as style (style)}
			{@const r = previewReel(style)}
			{@const cur = currentIndex(clock)}
			<button
				class="choice card"
				class:selected={reel.highlight.style === style}
				role="radio"
				aria-checked={reel.highlight.style === style}
				onclick={() => (reel.highlight.style = style)}
			>
				<span class="sample" dir="rtl" style:font-family={`"${reel.text.font}"`}>
					{#each words as word, i (i)}
						{#if style !== 'single' || i === cur}
							<span class="w" style={styleString(wordCss(r, word, clock, i === cur))}>{word.text}</span>{' '}
						{/if}
					{/each}
				</span>
				<span class="name">{LABELS[/** @type {keyof typeof LABELS} */ (style)]}</span>
			</button>
		{/each}
	</div>
</section>

<section class="group">
	<SectionHead title="Settings" {reel} paths={['highlight.color', 'highlight.scale', 'highlight.glow', 'highlight.dim', 'highlight.rampMs']} />
	<Color label="Colour" bind:value={reel.highlight.color} />
	{#if ['glow', 'spotlight'].includes(reel.highlight.style)}
		<Slider label="Grow" bind:value={reel.highlight.scale} min={1} max={1.4} step={0.01} digits={2} unit="×" />
	{/if}
	{#if ['glow', 'sweep', 'spotlight', 'reveal', 'single'].includes(reel.highlight.style)}
		<Slider label="Glow" bind:value={reel.highlight.glow} min={0} max={40} step={1} unit="px" />
	{/if}
	{#if ['karaoke', 'spotlight'].includes(reel.highlight.style)}
		<Slider label="Dim others" bind:value={reel.highlight.dim} min={0} max={1} step={0.05} digits={2} />
	{/if}
	<Slider label="Ramp" bind:value={reel.highlight.rampMs} min={0} max={400} step={10} unit=" ms" />
</section>

<style>
	.styles {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.card {
		display: grid;
		gap: 6px;
		padding: 6px 6px 8px;
		text-align: center;
	}
	.sample {
		font-size: 21px;
		line-height: 1.7;
		height: 2.4em;
		display: flex;
		justify-content: center;
		align-items: center;
		flex-wrap: nowrap;
		gap: 0.25em;
		color: #fff;
		white-space: nowrap;
		overflow: hidden;
		border-radius: calc(var(--r-panel) - 4px);
		background: #0f1115;
	}
	.w {
		display: inline-block;
		-webkit-background-clip: text;
		background-clip: text;
	}
	.name {
		font-size: 12px;
		color: var(--muted);
	}
</style>
