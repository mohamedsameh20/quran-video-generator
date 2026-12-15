<script>
	import { LOOKS, applyLook } from '../../../shared/reel.js';

	/** @type {{ reel: Record<string, any> }} */
	let { reel = $bindable() } = $props();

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
			<button class:selected={reel.look === name} onclick={() => apply(name)}>
				<span class="sample" dir="rtl" style:font-family={`"${look.text?.font ?? 'QC Scheherazade'}"`}>
					{reel.screens[0]?.words[0]?.text ?? 'بِسۡمِ'}
				</span>
				<span class="name">{look.label}</span>
			</button>
		{/each}
	</div>
	<p class="hint">Some looks also change how the ayahs split into screens (Text → Phrase length).</p>
</section>

<style>
	.looks {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
	.looks button {
		display: grid;
		gap: 6px;
		padding: 6px 8px 8px;
		background: var(--bg);
	}
	.selected {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.sample {
		font-size: 24px;
		line-height: 2;
		height: 48px;
		overflow: hidden;
	}
	.name {
		font-size: 11px;
		color: var(--muted);
	}
</style>
