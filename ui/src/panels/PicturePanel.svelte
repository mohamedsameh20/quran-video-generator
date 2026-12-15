<script>
	import { GRADES, MOTIONS, planShots } from '../../../shared/reel.js';
	import { api, mediaUrl } from '../api.js';
	import Color from '../controls/Color.svelte';
	import SectionHead from '../controls/SectionHead.svelte';
	import Slider from '../controls/Slider.svelte';
	import Toggle from '../controls/Toggle.svelte';

	/** @type {{ reel: Record<string, any>; projectId: string }} */
	let { reel = $bindable(), projectId } = $props();

	let busy = $state(false);
	let error = $state('');

	/** Images in the pool: every distinct background source, in first-use order. */
	const pool = $derived([...new Set(reel.backgrounds.map((/** @type {any} */ b) => b.src))]);

	/** @param {string[]} sources */
	function recut(sources) {
		reel.backgrounds = planShots(reel.screens, reel.durationMs, sources, {
			minShotMs: reel.split.minShotMs,
			seed: Math.floor(Math.random() * 1e9)
		});
	}

	/** @param {FileList | null} files */
	async function addImages(files) {
		if (!files?.length) return;
		busy = true;
		error = '';
		try {
			const added = [];
			for (const file of files) added.push((await api.upload(projectId, file)).src);
			recut([...pool, ...added]);
		} catch (e) {
			error = String(/** @type {Error} */ (e).message);
		} finally {
			busy = false;
		}
	}

	/** @param {number} index @param {FileList | null} files */
	async function replaceImage(index, files) {
		const file = files?.[0];
		if (!file) return;
		try {
			reel.backgrounds[index].src = (await api.upload(projectId, file)).src;
		} catch (e) {
			error = String(/** @type {Error} */ (e).message);
		}
	}

	/** @param {string} src */
	function removeFromPool(src) {
		const rest = pool.filter((s) => s !== src);
		if (rest.length) recut(rest);
	}

	/** @param {keyof typeof GRADES} name */
	function setGrade(name) {
		reel.effects.grade = { ...GRADES[name] };
	}
</script>

<section class="group">
	<SectionHead title="Shots" {reel} paths={['split.minShotMs', 'transition.durationMs']} />
	<div class="shots">
		{#each reel.backgrounds as bg, i (i)}
			<div class="shot">
				<img src={mediaUrl(projectId, bg.src)} alt="Shot {i + 1}" />
				<div class="meta">
					<span class="mono">{(bg.startMs / 1000).toFixed(1)}–{(bg.endMs / 1000).toFixed(1)} s</span>
					<select bind:value={bg.motion} aria-label="Camera move of shot {i + 1}">
						{#each MOTIONS as m (m)}<option value={m}>{m === 'none' ? 'Still' : m[0].toUpperCase() + m.slice(1).replace('-', ' ')}</option>{/each}
					</select>
					<label class="filebutton small">
						Replace
						<input type="file" accept="image/jpeg,image/png,image/webp" onchange={(e) => replaceImage(i, e.currentTarget.files)} />
					</label>
				</div>
			</div>
		{/each}
	</div>
	<div class="row">
		<label class="filebutton">
			{busy ? 'Uploading' : 'Add images'}
			<input type="file" multiple accept="image/jpeg,image/png,image/webp" onchange={(e) => addImages(e.currentTarget.files)} />
		</label>
		<button onclick={() => recut(pool)} disabled={!pool.length}>Re-cut</button>
	</div>
	<Slider label="Min shot" bind:value={reel.split.minShotMs} min={1000} max={10000} step={250} unit=" ms" />
	<Slider label="Crossfade" bind:value={reel.transition.durationMs} min={0} max={1500} step={50} unit=" ms" />
	{#if pool.length > 1}
		<div class="pool">
			{#each pool as src (src)}
				<button class="chip" title="Remove this image and re-cut" aria-label="Remove this image and re-cut" onclick={() => removeFromPool(src)}>
					<img src={mediaUrl(projectId, src)} alt="" />
					<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
				</button>
			{/each}
		</div>
	{/if}
	<p class="hint">Cuts land on screen changes. Nature and objects only, no people.</p>
	{#if error}<p class="error">Could not use the image: {error}. Try a JPEG, PNG or WebP file.</p>{/if}
</section>

<section class="group">
	<SectionHead title="Grade" {reel} paths={['effects.grade']} />
	<div class="grades">
		{#each Object.keys(GRADES) as name (name)}
			<button class="grade" onclick={() => setGrade(/** @type {any} */ (name))}>{name}</button>
		{/each}
	</div>
	<Slider label="Brightness" bind:value={reel.effects.grade.brightness} min={0.5} max={1.4} step={0.01} digits={2} />
	<Slider label="Contrast" bind:value={reel.effects.grade.contrast} min={0.6} max={1.5} step={0.01} digits={2} />
	<Slider label="Saturation" bind:value={reel.effects.grade.saturation} min={0} max={1.6} step={0.01} digits={2} />
	<Slider label="Warmth" bind:value={reel.effects.grade.warmth} min={-1} max={1} step={0.05} digits={2} />
</section>

<section class="group">
	<SectionHead title="Light and focus" {reel} paths={['effects.darken', 'effects.vignette', 'effects.grain', 'effects.blurPx']} />
	<Slider label="Darken" bind:value={reel.effects.darken} min={0} max={0.85} step={0.01} digits={2} />
	<Slider label="Vignette" bind:value={reel.effects.vignette} min={0} max={1} step={0.01} digits={2} />
	<Slider label="Grain" bind:value={reel.effects.grain} min={0} max={0.6} step={0.01} digits={2} />
	<Slider label="Blur" bind:value={reel.effects.blurPx} min={0} max={30} step={1} unit="px" />
</section>

<section class="group">
	<SectionHead title="Frame" {reel} paths={['frame']} />
	<Toggle label="Rounded inset" bind:checked={reel.frame.enabled} />
	{#if reel.frame.enabled}
		<Slider label="Margin" bind:value={reel.frame.insetPct} min={1} max={15} step={0.5} digits={1} unit="%" />
		<Slider label="Corners" bind:value={reel.frame.radiusPct} min={0} max={10} step={0.25} digits={2} unit="%" />
		<Color label="Around" bind:value={reel.frame.color} />
	{/if}
</section>

<style>
	.shots {
		display: grid;
		gap: 6px;
	}
	.shot {
		display: grid;
		grid-template-columns: 54px 1fr;
		gap: 10px;
		align-items: center;
		padding: 6px;
		border: 1px solid var(--line);
		border-radius: var(--r-panel);
	}
	.shot img {
		width: 54px;
		height: 96px;
		object-fit: cover;
		border-radius: var(--r-control);
	}
	.meta {
		display: grid;
		gap: 6px;
		justify-items: start;
	}
	.row {
		display: flex;
		gap: 6px;
		margin-top: 4px;
	}
	.pool {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.chip {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px 2px 2px;
		color: var(--muted);
	}
	.chip img {
		width: 18px;
		height: 32px;
		object-fit: cover;
		border-radius: 3px;
	}
	.chip:hover:not(:disabled) {
		color: var(--danger);
	}
	.grades {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-bottom: 4px;
	}
	.grade {
		text-transform: capitalize;
		padding: 4px 10px;
	}
	.error {
		color: var(--danger);
		margin: 0;
	}
</style>
