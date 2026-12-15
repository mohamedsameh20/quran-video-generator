<script>
	// Light/dark and the accent pigment, remembered in localStorage (qr.theme, qr.accent) and set on
	// <html> (data-theme, data-accent); index.html applies them before the first paint.
	const ACCENTS = [
		{ key: 'lapis', name: 'Lapis blue', swatch: '#2443b5' },
		{ key: 'malachite', name: 'Malachite green', swatch: '#146c52' },
		{ key: 'carnelian', name: 'Carnelian red', swatch: '#a8341f' }
	];

	let dark = $state(document.documentElement.dataset.theme === 'dark');
	let accent = $state(document.documentElement.dataset.accent ?? 'lapis');

	function toggle() {
		dark = !dark;
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		localStorage.setItem('qr.theme', dark ? 'dark' : 'light');
	}

	/** @param {string} key */
	function pick(key) {
		accent = key;
		document.documentElement.dataset.accent = key;
		localStorage.setItem('qr.accent', key);
	}
</script>

<div class="appearance">
	<div class="swatches" role="radiogroup" aria-label="Accent colour">
		{#each ACCENTS as a (a.key)}
			<button
				role="radio"
				aria-checked={accent === a.key}
				aria-label={a.name}
				title={a.name}
				class:on={accent === a.key}
				style:--swatch={a.swatch}
				onclick={() => pick(a.key)}
			></button>
		{/each}
	</div>
	<button class="icon ghost" onclick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>
		{#if dark}
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></g></svg>
		{:else}
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor" /></svg>
		{/if}
	</button>
</div>

<style>
	.appearance {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.swatches {
		display: inline-flex;
		gap: 2px;
	}
	.swatches button {
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		display: grid;
		place-items: center;
	}
	.swatches button::after {
		content: '';
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--swatch);
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 15%, transparent);
	}
	.swatches button:hover:not(:disabled) {
		background: var(--hover);
	}
	.swatches button.on::after {
		box-shadow:
			0 0 0 2px var(--panel),
			0 0 0 3.5px var(--swatch);
	}
</style>
