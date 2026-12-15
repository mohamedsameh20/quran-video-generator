<script>
	// A panel section title with a Reset button for the settings under it.
	import { isDefault, resetPaths } from '../reset.js';

	/** @type {{ title: string; reel: Record<string, any>; paths: string[]; onreset?: () => void }} */
	let { title, reel, paths, onreset } = $props();
	const clean = $derived(isDefault(reel, paths));
</script>

<div class="head">
	<h3>{title}</h3>
	<button
		class="ghost reset"
		disabled={clean}
		onclick={() => {
			resetPaths(reel, paths);
			onreset?.();
		}}
		title={reel.look ? "Back to the look's values" : 'Back to the default values'}
		aria-label="Reset {title.toLowerCase()}"
	>
		<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M4 4v5h5M4.6 9A8 8 0 1 1 4 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
		Reset
	</button>
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 4px;
	}
	h3 {
		margin: 0;
	}
	.reset {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 8px;
		font-size: 12px;
		color: var(--muted);
	}
	.reset:hover:not(:disabled) {
		color: var(--accent);
	}
	.reset:disabled {
		opacity: 0.35;
	}
</style>
