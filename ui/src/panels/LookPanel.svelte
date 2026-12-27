<script>
	import { FONTS, LOOKS, applyLook } from '../../../shared/reel.js';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

	const colourFonts = new Set(FONTS.filter((f) => f.color).map((f) => f.family));

	/** @param {string} name */
	function apply(name) {
		const next = applyLook($state.snapshot(reel), name);
		for (const key of ['text', 'highlight', 'effects', 'frame', 'split', 'screens', 'backgrounds', 'look']) reel[key] = next[key];
	}
</script>

<section class="group">
	<h3>Looks</h3>
	<p class="hint">A look sets the font, size, highlight, grade and frame in one click. Text and timing stay.</p>
	<div class="looks">
		{#each Object.entries(LOOKS) as [name, look] (name)}
			<button class="choice look" class:selected={reel.look === name} aria-pressed={reel.look === name} onclick={() => apply(name)}>
				<span class="sample" class:ondark={colourFonts.has(look.text?.font)} dir="rtl" style:font-family={`"${look.text?.font ?? 'QC Scheherazade'}"`}>
					{reel.screens[0]?.words[0]?.text ?? 'بِسۡمِ'}
				</span>
				<span class="name">{look.label}</span>
			</button>
		{/each}
	</div>
	<p class="hint">Some looks also change how the ayahs split into screens (Phrase length, in the Text tab).</p>
</section>

<style>
	.looks {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.look {
		display: grid;
		gap: 2px;
		padding: 10px 8px 9px;
		text-align: center;
	}
	.sample {
		font-size: 26px;
		line-height: 1.8;
		height: 47px;
		overflow: hidden;
	}
	/* Colour fonts are light, made for photos: show them on dark. */
	.sample.ondark {
		background: #1b1f24;
		border-radius: var(--r-control);
		padding-inline: 8px;
	}
	.name {
		font-size: 12px;
		color: var(--muted);
	}
</style>
