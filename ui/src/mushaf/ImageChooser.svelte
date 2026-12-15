<script>
	import { onMount } from 'svelte';
	import { api } from '../api.js';

	/**
	 * A photo to choose: from the library (id) or from a web search (ref, reviewed when chosen).
	 * @typedef {{ key: string; id?: string; ref?: string; preview: string; description: string; mood: string; inLibrary: boolean }} Img
	 * @type {{ moods: Array<{ mood: string; queries: string[] }>; selected: Img[] }}
	 */
	let { moods, selected = $bindable() } = $props();

	const MAX = 6;
	let query = $state(moods[0]?.queries[0] ?? 'misty forest');
	let mood = $state(moods[0]?.mood ?? 'calm');
	/** @type {Img[]} */
	let library = $state([]);
	/** @type {Img[]} */
	let results = $state([]);
	let loading = $state(false);
	let error = $state('');
	let typed = $state('');

	const chips = $derived(moods.flatMap((m) => m.queries.map((q) => ({ mood: m.mood, query: q }))));
	const shown = $derived([...library, ...results.filter((r) => !r.id || !library.some((l) => l.id === r.id))]);
	const isSelected = (/** @type {Img} */ img) => selected.some((s) => s.key === img.key);

	onMount(async () => {
		const lib = await api.library(moods.map((m) => m.mood)).catch(() => ({ photos: [] }));
		library = lib.photos.map((/** @type {any} */ p) => ({ key: p.id, id: p.id, preview: p.url, description: p.description, mood: p.moods[0] ?? mood, inLibrary: true }));
		search(query, mood);
	});

	/** @param {string} q @param {string} m */
	async function search(q, m) {
		query = q;
		mood = m;
		loading = true;
		error = '';
		try {
			const { items } = await api.searchPhotos(q);
			results = items.map((/** @type {any} */ i) => ({
				key: i.library_id ?? i.ref,
				id: i.library_id && !i.status.includes('rejected') ? i.library_id : undefined,
				ref: i.ref,
				preview: i.preview,
				// The person ticks without writing: the search words and the photo's tags name it.
				description: `${q}${i.tags ? `, ${i.tags.split(',').slice(1, 6).join(',')}` : ''}`.slice(0, 160),
				mood: m,
				inLibrary: Boolean(i.library_id)
			}));
			if (!results.length) error = 'Nothing found for these words. Try simpler ones, like sea, snow or forest.';
		} catch (e) {
			error = `The photo search failed: ${String(/** @type {Error} */ (e).message)}. Check the internet connection and search again.`;
			results = [];
		} finally {
			loading = false;
		}
	}

	/** @param {Img} img */
	function toggle(img) {
		if (isSelected(img)) selected = selected.filter((s) => s.key !== img.key);
		else if (selected.length < MAX) selected = [...selected, img];
	}

	/** Never show this photo again (recorded as rejected in the library). @param {Img} img */
	async function hide(img) {
		results = results.filter((r) => r.key !== img.key);
		library = library.filter((r) => r.key !== img.key);
		selected = selected.filter((s) => s.key !== img.key);
		await api.review([{ ref: img.ref, id: img.ref ? undefined : img.id, verdict: 'rejected', reason: 'off-topic' }]).catch(() => {});
	}
</script>

<div class="chooser">
	<div class="head">
		<h3>Backgrounds</h3>
		<span class="count mono">{selected.length} of {MAX}</span>
	</div>
	<p class="hint">Pick 3 to 6 photos. Only real nature photos: no people, hands, silhouettes or paintings. The cross hides a photo for good.</p>

	<div class="chips">
		{#each chips as c (c.query)}
			<button class="chip" class:on={query === c.query} onclick={() => search(c.query, c.mood)}>{c.query}</button>
		{/each}
	</div>
	<form
		class="own"
		onsubmit={(e) => {
			e.preventDefault();
			if (typed.trim()) search(typed.trim(), mood);
		}}
	>
		<input placeholder="Other words: old lamp, snow, waves" aria-label="Search photos" bind:value={typed} />
		<button type="submit">Search</button>
	</form>

	{#if error}<p class="hint err">{error}</p>{/if}

	<div class="grid" class:dim={loading}>
		{#each shown as img (img.key)}
			<div class="cell" class:sel={isSelected(img)}>
				<button class="pick" onclick={() => toggle(img)} aria-pressed={isSelected(img)} title={img.description ?? ''}>
					<img src={img.preview} alt={img.description.slice(0, 80)} loading="lazy" referrerpolicy="no-referrer" />
					{#if isSelected(img)}<span class="tick">{selected.findIndex((s) => s.key === img.key) + 1}</span>{/if}
					{#if img.inLibrary}<span class="badge">in library</span>{/if}
				</button>
				<button class="hide" onclick={() => hide(img)} aria-label="Hide this photo" title="Hide (never show again)"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg></button>
			</div>
		{/each}
		{#if loading && !shown.length}
			{#each { length: 6 } as _, i (i)}<div class="cell ghost"></div>{/each}
		{/if}
	</div>
</div>

<style>
	.chooser {
		display: grid;
		gap: 8px;
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	h3 {
		margin: 0;
		font-size: 13.5px;
		font-weight: 560;
	}
	.count {
		color: var(--muted);
	}
	.hint {
		margin: 0;
	}
	.err {
		color: var(--danger);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.chip {
		padding: 3px 10px;
		border-radius: 999px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.chip.on {
		color: var(--accent);
		background: var(--accent-soft);
		border-color: color-mix(in srgb, var(--accent) 40%, transparent);
	}
	.own {
		display: flex;
		gap: 6px;
	}
	.own input {
		flex: 1;
		min-width: 0;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
		transition: opacity 120ms var(--ease);
	}
	.grid.dim {
		opacity: 0.55;
	}
	.cell {
		position: relative;
		aspect-ratio: 9 / 16;
		border-radius: 8px;
		overflow: hidden;
		background: var(--panel-2);
	}
	.cell.ghost {
		animation: pulse 1.2s ease-in-out infinite alternate;
	}
	@keyframes pulse {
		to {
			opacity: 0.4;
		}
	}
	.pick {
		all: unset;
		position: absolute;
		inset: 0;
		cursor: pointer;
	}
	.pick:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.pick img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		transition: transform 200ms var(--ease);
	}
	.cell:hover .pick img {
		transform: scale(1.03);
	}
	.cell.sel {
		box-shadow:
			0 0 0 2px var(--panel),
			0 0 0 4px var(--accent);
	}
	.tick {
		position: absolute;
		top: 6px;
		left: 6px;
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 600;
		font-size: 12px;
	}
	.badge {
		position: absolute;
		bottom: 6px;
		left: 6px;
		padding: 1px 6px;
		border-radius: 4px;
		font-size: 10.5px;
		background: rgba(0, 0, 0, 0.6);
		color: #fff;
	}
	.hide {
		position: absolute;
		top: 4px;
		right: 4px;
		width: 24px;
		height: 24px;
		padding: 0;
		display: grid;
		place-items: center;
		border-radius: 50%;
		border: 0;
		background: rgba(0, 0, 0, 0.55);
		color: #fff;
		opacity: 0;
	}
	.cell:hover .hide,
	.hide:focus-visible {
		opacity: 1;
	}
</style>
