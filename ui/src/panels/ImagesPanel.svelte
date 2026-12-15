<script>
	import { api, mediaUrl } from '../api.js';
	import Slider from '../controls/Slider.svelte';

	/** @type {{ reel: Record<string, any>; projectId: string }} */
	let { reel = $bindable(), projectId } = $props();
	let error = $state('');

	/** @param {FileList | null} files */
	async function add(files) {
		const file = files?.[0];
		if (!file) return;
		error = '';
		try {
			const { src } = await api.upload(projectId, file);
			reel.overlays.push({ type: 'image', src, xPct: 50, yPct: 8, widthPct: 22, opacity: 0.9, startMs: 0, endMs: null });
		} catch (e) {
			error = String(/** @type {Error} */ (e).message);
		}
	}
</script>

<section class="group">
	<h3>Images and logo</h3>
	<label class="button">
		Add image
		<input type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => add(e.currentTarget.files)} />
	</label>
	<p class="hint">A PNG with transparency works best for a logo or channel mark.</p>
	{#if error}<p class="error">{error}</p>{/if}
</section>

{#each reel.overlays as ov, i (i)}
	<section class="group">
		<div class="head">
			<img src={mediaUrl(projectId, ov.src)} alt="Image {i + 1}" />
			<span>Image {i + 1}</span>
			<button class="ghost" onclick={() => reel.overlays.splice(i, 1)}>Remove</button>
		</div>
		<Slider label="X" bind:value={ov.xPct} min={0} max={100} step={0.5} digits={1} unit="%" />
		<Slider label="Y" bind:value={ov.yPct} min={0} max={100} step={0.5} digits={1} unit="%" />
		<Slider label="Width" bind:value={ov.widthPct} min={3} max={100} step={0.5} digits={1} unit="%" />
		<Slider label="Opacity" bind:value={ov.opacity} min={0} max={1} step={0.05} digits={2} />
	</section>
{/each}

<style>
	label.button {
		position: relative;
		overflow: hidden;
		cursor: pointer;
		justify-self: start;
		border: 1px solid var(--line);
		border-radius: 6px;
		padding: 6px 10px;
		background: var(--panel-2);
	}
	label input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	label:focus-within {
		outline: 2px solid var(--accent);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.head img {
		width: 40px;
		height: 40px;
		object-fit: contain;
		background: repeating-conic-gradient(#222 0 25%, #2c2c2c 0 50%) 0 0 / 10px 10px;
		border-radius: 4px;
	}
	.head span {
		flex: 1;
	}
	.error {
		color: var(--danger);
		margin: 0;
	}
</style>
