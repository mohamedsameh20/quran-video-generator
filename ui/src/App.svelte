<script>
	import { onDestroy, onMount } from 'svelte';
	import { checkReel } from '../../shared/reel.js';
	import { api, mediaUrl } from './api.js';
	import NewReel from './NewReel.svelte';
	import AudioPanel from './panels/AudioPanel.svelte';
	import HighlightPanel from './panels/HighlightPanel.svelte';
	import ImagesPanel from './panels/ImagesPanel.svelte';
	import LookPanel from './panels/LookPanel.svelte';
	import PicturePanel from './panels/PicturePanel.svelte';
	import TextPanel from './panels/TextPanel.svelte';
	import { Player } from './player.js';
	import Preview from './Preview.svelte';
	import Timeline from './Timeline.svelte';

	const TABS = ['Look', 'Text', 'Highlight', 'Picture', 'Audio', 'Images'];

	/** @type {Array<{ id: string; title: string; durationMs: number; hasVideo: boolean }>} */
	let projects = $state([]);
	let projectId = $state('');
	/** @type {Record<string, any> | null} */
	let reel = $state(null);
	let t = $state(0);
	let playing = $state(false);
	let tab = $state('Look');
	let saveState = $state('saved');
	let loadError = $state('');
	let showNew = $state(false);
	/** @type {Record<string, any> | null} */
	let exportJob = $state(null);
	let videoVersion = $state(0);

	const snapshot = $derived(reel ? $state.snapshot(reel) : null);
	const check = $derived(snapshot ? checkReel(snapshot) : null);

	const player = new Player((time) => {
		t = time;
		playing = player.playing;
	});

	// ───── undo (snapshots of the reel, coalesced while a slider moves) ─────
	/** @type {string[]} */
	let undoStack = [];
	/** @type {string[]} */
	let redoStack = [];
	let lastJson = '';
	let restoring = false;

	/** @param {string} id */
	async function open(id) {
		loadError = '';
		player.pause();
		try {
			const data = await api.project(id);
			projectId = id;
			reel = data.reel;
			lastJson = JSON.stringify(data.reel);
			undoStack = [];
			redoStack = [];
			saveState = 'saved';
			t = 0;
			exportJob = null;
			history.replaceState(null, '', `?project=${encodeURIComponent(id)}`);
		} catch (e) {
			loadError = String(/** @type {Error} */ (e).message);
		}
	}

	async function refreshProjects() {
		projects = (await api.projects()).projects;
	}

	onMount(async () => {
		await refreshProjects();
		const wanted = new URLSearchParams(location.search).get('project');
		const first = wanted ?? projects[0]?.id;
		if (first) await open(first);
	});

	onDestroy(() => player.destroy());

	// Player follows the reel (audio source, fades, bed).
	$effect(() => {
		if (snapshot?.audio.src) player.setReel(snapshot, mediaUrl(projectId, snapshot.audio.src));
	});

	// Autosave and undo history after edits settle.
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let saveTimer;
	$effect(() => {
		if (!snapshot) return;
		const json = JSON.stringify(snapshot);
		if (json === lastJson) return;
		if (!restoring) {
			undoStack.push(lastJson);
			if (undoStack.length > 200) undoStack.shift();
			redoStack = [];
		}
		restoring = false;
		lastJson = json;
		saveState = 'unsaved';
		clearTimeout(saveTimer);
		const id = projectId;
		saveTimer = setTimeout(async () => {
			saveState = 'saving';
			try {
				await api.save(id, JSON.parse(json));
				if (id === projectId && json === lastJson) saveState = 'saved';
			} catch {
				saveState = 'error';
			}
		}, 600);
	});

	/** @param {'undo' | 'redo'} direction */
	function step(direction) {
		const from = direction === 'undo' ? undoStack : redoStack;
		const to = direction === 'undo' ? redoStack : undoStack;
		const previous = from.pop();
		if (!previous || !reel) return;
		to.push(lastJson);
		restoring = true;
		reel = JSON.parse(previous);
	}

	/** @param {KeyboardEvent} e */
	function onkey(e) {
		const target = /** @type {HTMLElement} */ (e.target);
		const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) && target.getAttribute('type') !== 'range';
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			step(e.shiftKey ? 'redo' : 'undo');
		} else if (e.key === ' ' && !typing && target.getAttribute('role') !== 'radio' && target.tagName !== 'BUTTON') {
			e.preventDefault();
			player.toggle();
		}
	}

	/** @param {number} time */
	function seek(time) {
		player.seek(time);
		t = time;
	}

	async function startExport() {
		if (!projectId) return;
		await flushSave();
		const { job } = await api.render(projectId);
		exportJob = job;
		while (exportJob && ['queued', 'running'].includes(exportJob.status)) {
			exportJob = (await api.job(exportJob.id, 2)).job;
		}
		if (exportJob?.status === 'done') {
			videoVersion = Date.now();
			refreshProjects();
		}
	}

	async function flushSave() {
		if (saveState === 'saved' || !snapshot) return;
		clearTimeout(saveTimer);
		await api.save(projectId, snapshot);
		saveState = 'saved';
	}

	/** @param {string} id */
	async function created(id) {
		showNew = false;
		await refreshProjects();
		await open(id);
	}

	const fmt = (/** @type {number} */ ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
</script>

<svelte:window onkeydown={onkey} />

<div class="app">
	<header>
		<div class="brand">Quran Reels</div>
		<select
			aria-label="Project"
			value={projectId}
			onchange={(e) => open(/** @type {HTMLSelectElement} */ (e.currentTarget).value)}
		>
			{#if !projectId}<option value="">No project</option>{/if}
			{#each projects as p (p.id)}
				<option value={p.id}>{p.title}</option>
			{/each}
		</select>
		<button onclick={() => (showNew = true)}>New reel</button>
		<div class="spacer"></div>
		{#if reel}
			<span class="save {saveState}">{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Save failed' : 'Editing'}</span>
			<button class="ghost" onclick={() => step('undo')} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
			<button class="ghost" onclick={() => step('redo')} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
			{#if exportJob && ['queued', 'running'].includes(exportJob.status)}
				<span class="mono progress">
					Exporting {exportJob.progress ? `${Math.round((exportJob.progress.frame / exportJob.progress.frames) * 100)}% · ${exportJob.progress.fps.toFixed(1)} fps` : '…'}
				</span>
				<button onclick={() => exportJob && api.cancel(exportJob.id)}>Cancel</button>
			{:else}
				<button class="primary" onclick={startExport} disabled={!check?.ok}>Export MP4</button>
			{/if}
		{/if}
	</header>

	{#if loadError}<p class="banner error">{loadError}</p>{/if}

	{#if reel && snapshot}
		<main>
			<div class="stage">
				<div class="preview">
					<Preview reel={snapshot} {projectId} {t} />
				</div>
				<div class="transport">
					<button class="play" onclick={() => player.toggle()} aria-label={playing ? 'Pause' : 'Play'}>
						{playing ? '❚❚' : '▶'}
					</button>
					<span class="mono time">{fmt(t)} / {fmt(reel.durationMs)}</span>
					<div class="timeline"><Timeline reel={snapshot} {t} onseek={seek} /></div>
				</div>
				{#if exportJob?.status === 'done'}
					<div class="banner ok">
						Exported in {exportJob.result.seconds.toFixed(0)} s.
						<a href="{mediaUrl(projectId, 'out/reel.mp4')}?v={videoVersion}" target="_blank" rel="noreferrer">Open video</a>
						<a href="{mediaUrl(projectId, 'out/cover.jpg')}?v={videoVersion}" target="_blank" rel="noreferrer">Cover</a>
						<a href="{mediaUrl(projectId, 'out/caption.txt')}?v={videoVersion}" target="_blank" rel="noreferrer">Caption</a>
						<span class="hint">{exportJob.result.video}</span>
					</div>
				{:else if exportJob?.status === 'failed'}
					<div class="banner error">Export failed: {exportJob.error}</div>
				{/if}
				{#if check && (!check.ok || check.warnings.length)}
					<div class="banner warn">{[...check.errors, ...check.warnings].join(' · ')}</div>
				{/if}
			</div>

			<aside>
				<div class="tabs" role="tablist">
					{#each TABS as name (name)}
						<button role="tab" aria-selected={tab === name} class:active={tab === name} onclick={() => (tab = name)}>{name}</button>
					{/each}
				</div>
				<div class="panel">
					{#if tab === 'Look'}<LookPanel bind:reel />
					{:else if tab === 'Text'}<TextPanel bind:reel />
					{:else if tab === 'Highlight'}<HighlightPanel bind:reel />
					{:else if tab === 'Picture'}<PicturePanel bind:reel {projectId} />
					{:else if tab === 'Audio'}<AudioPanel bind:reel />
					{:else if tab === 'Images'}<ImagesPanel bind:reel {projectId} />{/if}
				</div>
			</aside>
		</main>
	{:else if !loadError}
		<div class="empty">
			<p>No reel yet. Ask the agent for one, or make one here.</p>
			<button class="primary" onclick={() => (showNew = true)}>New reel</button>
		</div>
	{/if}
</div>

{#if showNew}
	<NewReel oncreated={created} onclose={() => (showNew = false)} />
{/if}

<style>
	.app {
		height: 100%;
		display: flex;
		flex-direction: column;
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		border-bottom: 1px solid var(--line);
		background: var(--panel);
	}
	.brand {
		font-weight: 650;
		letter-spacing: 0.01em;
		margin-right: 8px;
	}
	header select {
		max-width: 360px;
	}
	.spacer {
		flex: 1;
	}
	.save {
		color: var(--faint);
		font-size: 12px;
		margin-right: 4px;
	}
	.save.error {
		color: var(--danger);
	}
	.progress {
		color: var(--accent);
	}
	main {
		flex: 1;
		display: grid;
		grid-template-columns: 1fr 380px;
		min-height: 0;
	}
	.stage {
		display: grid;
		grid-template-rows: 1fr auto auto auto;
		min-height: 0;
		padding: 16px 20px 12px;
		gap: 10px;
	}
	.preview {
		min-height: 0;
	}
	.transport {
		display: grid;
		grid-template-columns: auto auto 1fr;
		align-items: center;
		gap: 12px;
	}
	.play {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		font-size: 13px;
		background: var(--accent);
		color: var(--accent-ink);
		border-color: var(--accent);
	}
	.play:hover:not(:disabled) {
		background: #f6c461;
		border-color: #f6c461;
	}
	.time {
		color: var(--muted);
		min-width: 110px;
	}
	.timeline {
		min-width: 0;
	}
	aside {
		display: grid;
		grid-template-rows: auto 1fr;
		min-height: 0;
		border-left: 1px solid var(--line);
		background: var(--panel);
	}
	.tabs {
		display: flex;
		gap: 2px;
		padding: 8px;
		border-bottom: 1px solid var(--line);
	}
	.tabs button {
		background: transparent;
		border-color: transparent;
		color: var(--muted);
		padding: 5px 8px;
	}
	.tabs button.active {
		background: var(--panel-2);
		border-color: var(--line);
		color: var(--text);
	}
	.panel {
		overflow-y: auto;
		min-height: 0;
	}
	.banner {
		margin: 0;
		padding: 8px 12px;
		border-radius: var(--radius);
		border: 1px solid var(--line);
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
	}
	.banner.ok {
		border-color: #2d4a33;
		background: #142018;
	}
	.banner.error {
		border-color: #5a2a26;
		background: #241311;
		color: var(--danger);
	}
	.banner.warn {
		color: #e8c27a;
		font-size: 12px;
	}
	.banner a {
		color: var(--accent);
	}
	.empty {
		flex: 1;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 12px;
		color: var(--muted);
	}
</style>
