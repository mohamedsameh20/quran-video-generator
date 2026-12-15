<script>
	import { onDestroy, onMount } from 'svelte';
	import { checkReel } from '../../shared/reel.js';
	import { api, mediaUrl } from './api.js';
	import ThemeToggle from './controls/ThemeToggle.svelte';
	import MushafPicker from './mushaf/MushafPicker.svelte';
	import AudioPanel from './panels/AudioPanel.svelte';
	import EffectsPanel from './panels/EffectsPanel.svelte';
	import HighlightPanel from './panels/HighlightPanel.svelte';
	import ImagesPanel from './panels/ImagesPanel.svelte';
	import LookPanel from './panels/LookPanel.svelte';
	import PicturePanel from './panels/PicturePanel.svelte';
	import TextPanel from './panels/TextPanel.svelte';
	import { Player } from './player.js';
	import Preview from './Preview.svelte';
	import Timeline from './Timeline.svelte';

	const TABS = ['Look', 'Text', 'Highlight', 'Picture', 'Effects', 'Audio', 'Images'];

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
		const params = new URLSearchParams(location.search);
		const wanted = params.get('project');
		const first = wanted ?? projects[0]?.id;
		if (first) await open(first);
		// Nothing to edit yet (or ?new): start at the mushaf.
		if (!first || params.has('new')) showNew = true;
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
			class="project"
			aria-label="Project"
			value={projectId}
			onchange={(e) => open(/** @type {HTMLSelectElement} */ (e.currentTarget).value)}
		>
			{#if !projectId}<option value="">No project</option>{/if}
			{#each projects as p (p.id)}
				<option value={p.id}>{p.title}</option>
			{/each}
		</select>
		<button class="with-icon" onclick={() => (showNew = true)}>
			<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
			New reel from the mushaf
		</button>
		<div class="spacer"></div>
		{#if reel}
			<span class="save {saveState}" aria-live="polite">{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving' : saveState === 'error' ? 'Not saved: the server stopped. Run npm run up.' : 'Editing'}</span>
			<button class="icon ghost" onclick={() => step('undo')} title="Undo (Ctrl+Z)" aria-label="Undo">
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 7H5V3M5 7a8 8 0 1 1-1.4 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
			</button>
			<button class="icon ghost" onclick={() => step('redo')} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 7h4V3M19 7a8 8 0 1 0 1.4 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
			</button>
		{/if}
		<span class="divider" aria-hidden="true"></span>
		<ThemeToggle />
		{#if reel}
			{#if exportJob && ['queued', 'running'].includes(exportJob.status)}
				<button class="ghost" onclick={() => exportJob && api.cancel(exportJob.id)}>Cancel</button>
				<button class="primary busy" aria-busy="true" disabled>
					<span class="spin" aria-hidden="true"></span>
					<span class="mono">Exporting {exportJob.progress ? `${Math.round((exportJob.progress.frame / exportJob.progress.frames) * 100)}%` : ''}</span>
				</button>
			{:else}
				<button class="primary" onclick={startExport} disabled={!check?.ok} title={check?.ok ? 'Render the reel to an MP4' : 'Fix the problems under the preview first'}>Export video</button>
			{/if}
		{/if}
	</header>

	{#if loadError}<p class="banner error top">Could not open the reel: {loadError}. Pick another project, or make a new reel from the mushaf.</p>{/if}

	{#if reel && snapshot}
		<main>
			<div class="stage">
				<div class="preview">
					<Preview reel={snapshot} {projectId} {t} />
				</div>
				<div class="transport">
					<button class="play" onclick={() => player.toggle()} aria-label={playing ? 'Pause' : 'Play'} title="Play or pause (Space)">
						{#if playing}
							<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
						{:else}
							<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
						{/if}
					</button>
					<span class="time mono">{fmt(t)} <span class="of">of {fmt(reel.durationMs)}</span></span>
					<div class="timeline"><Timeline reel={snapshot} {t} onseek={seek} /></div>
				</div>
				{#if exportJob?.status === 'done'}
					<div class="banner ok">
						Exported in {exportJob.result.seconds.toFixed(0)} seconds.
						<a href="{mediaUrl(projectId, 'out/reel.mp4')}?v={videoVersion}" target="_blank" rel="noreferrer">Open the video</a>
						<a href="{mediaUrl(projectId, 'out/cover.jpg')}?v={videoVersion}" target="_blank" rel="noreferrer">Cover</a>
						<a href="{mediaUrl(projectId, 'out/caption.txt')}?v={videoVersion}" target="_blank" rel="noreferrer">Caption</a>
						<span class="path">{exportJob.result.video}</span>
					</div>
				{:else if exportJob?.status === 'failed'}
					<div class="banner error">Export failed: {exportJob.error}. Export again; if it fails twice, restart the app with npm run up.</div>
				{/if}
				{#if check && !check.ok}
					<div class="banner error">
						<b>The reel cannot be exported yet.</b>
						<ul>{#each check.errors as line (line)}<li>{line}</li>{/each}</ul>
					</div>
				{/if}
				{#if check?.warnings.length}
					<div class="banner warn">
						{#if check.warnings.length === 1}{check.warnings[0]}{:else}<ul>{#each check.warnings as line (line)}<li>{line}</li>{/each}</ul>{/if}
					</div>
				{/if}
			</div>

			<aside>
				<div class="tabs" role="tablist">
					{#each TABS as name (name)}
						<button role="tab" aria-selected={tab === name} class:active={tab === name} onclick={() => (tab = name)}>{name}</button>
					{/each}
				</div>
				<div class="panel" role="tabpanel" aria-label={tab}>
					{#if tab === 'Look'}<LookPanel bind:reel />
					{:else if tab === 'Text'}<TextPanel bind:reel />
					{:else if tab === 'Highlight'}<HighlightPanel bind:reel />
					{:else if tab === 'Picture'}<PicturePanel bind:reel {projectId} />
					{:else if tab === 'Effects'}<EffectsPanel bind:reel />
					{:else if tab === 'Audio'}<AudioPanel bind:reel />
					{:else if tab === 'Images'}<ImagesPanel bind:reel {projectId} />{/if}
				</div>
			</aside>
		</main>
	{:else if !loadError}
		<div class="empty">
			<h2>No reel yet</h2>
			<p>Pick ayahs in the mushaf and press Start, or ask the agent in OpenCode for one.</p>
			<button class="primary" onclick={() => (showNew = true)}>Open the mushaf</button>
		</div>
	{/if}
</div>

{#if showNew}
	<MushafPicker oncreated={created} onclose={projectId ? () => (showNew = false) : null} />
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
		padding: 9px 16px;
		border-bottom: 1px solid var(--line);
		background: var(--panel);
	}
	.brand {
		font-weight: 560;
		font-size: 15px;
		margin-right: 10px;
	}
	.project {
		max-width: 360px;
	}
	.spacer {
		flex: 1;
	}
	.divider {
		width: 1px;
		height: 20px;
		margin: 0 4px;
		background: var(--line);
	}
	.save {
		color: var(--faint);
		font-size: 12.5px;
		margin-right: 4px;
	}
	.save.saving {
		color: var(--muted);
	}
	.save.error {
		color: var(--danger);
	}
	.busy {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 136px;
	}
	button.primary.busy:disabled {
		opacity: 1;
	}
	main {
		flex: 1;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 412px;
		min-height: 0;
	}
	.stage {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto auto auto auto;
		min-height: 0;
		min-width: 0;
		padding: 18px 22px 14px;
		gap: 12px;
	}
	.preview {
		min-height: 0;
	}
	.transport {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr);
		align-items: center;
		gap: 14px;
	}
	.play {
		width: 44px;
		height: 44px;
		padding: 0;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
	}
	.play:hover:not(:disabled) {
		background: var(--accent-hover);
		border-color: var(--accent-hover);
	}
	.time {
		min-width: 132px;
		font-weight: 500;
	}
	.of {
		color: var(--faint);
		font-weight: 400;
	}
	.timeline {
		min-width: 0;
	}
	aside {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		min-height: 0;
		border-left: 1px solid var(--line);
		background: var(--panel);
	}
	.tabs {
		display: flex;
		gap: 2px;
		padding: 0 8px;
		border-bottom: 1px solid var(--line);
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs button {
		flex: none;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--muted);
		padding: 11px 6.5px;
		box-shadow: inset 0 -2px 0 transparent;
	}
	.tabs button:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	.tabs button.active {
		color: var(--text);
		font-weight: 500;
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	.panel {
		overflow-y: auto;
		min-height: 0;
	}
	.banner {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		align-items: baseline;
	}
	.banner.top {
		margin: 12px 16px 0;
	}
	.banner ul {
		margin: 0;
		padding-left: 18px;
		flex-basis: 100%;
	}
	.banner b {
		font-weight: 520;
	}
	.path {
		color: var(--muted);
		font-size: 12px;
		word-break: break-all;
	}
	.empty {
		flex: 1;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 10px;
		color: var(--muted);
		text-align: center;
	}
	.empty h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 500;
		color: var(--text);
	}
	.empty p {
		margin: 0 0 6px;
	}
</style>
