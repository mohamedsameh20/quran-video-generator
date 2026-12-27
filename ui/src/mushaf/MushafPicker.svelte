<script>
	import { onDestroy, onMount } from 'svelte';
	import { DEFAULT_RECITER, LOOKS } from '../../../shared/reel.js';
	import { api } from '../api.js';
	import ThemeToggle from '../controls/ThemeToggle.svelte';
	import ImageChooser from './ImageChooser.svelte';
	import { loadSurahFont, pad3, PAGE_COUNT, searchKey, seconds, spreadOf } from './mushaf.js';
	import MushafPage from './MushafPage.svelte';

	/** @type {{ oncreated: (id: string) => void; onclose: (() => void) | null }} */
	let { oncreated, onclose } = $props();

	const IDEAL = [15000, 30000];

	/** @type {{ surahs: Array<{ id: number; name: string; arabic: string; translation: string; totalAyah: number; page: number }>; juz: Array<{ juz: number; page: number }> } | null} */
	let index = $state(null);
	let page = $state(Number(localStorage.getItem('qr.page')) || 1);
	let stageW = $state(0);
	let stageH = $state(0);
	let viewW = $state(1600);

	// ───── selection: click the first ayah, then the last; or drag; shift-click moves the end ─────
	/** @type {{ surah: number; from: number; to: number } | null} */
	let selection = $state(null);
	let anchor = 0;
	let dragging = false;
	let moved = false;
	let awaitingEnd = $state(false);
	let hover = $state('');
	let notice = $state('');

	// ───── options ─────
	let reciter = $state(DEFAULT_RECITER);
	const lastLook = localStorage.getItem('qr.look') ?? 'auto';
	let look = $state(lastLook in LOOKS ? lastLook : 'auto');
	/** @type {Record<string, string>} */
	let reciters = $state({});
	let agentOn = $state(false);

	// ───── passage info ─────
	/** @type {any} */
	let passage = $state(null);
	/** @type {any} */
	let estimate = $state(null);
	let infoError = $state('');

	// ───── start ─────
	/** @type {'pick' | 'building'} */
	let phase = $state('pick');
	/** @type {any} */
	let job = $state(null);
	/** @type {any[]} */
	let images = $state([]);
	let finishing = $state(false);
	let startError = $state('');

	// ───── surah list ─────
	let query = $state('');
	let listOpen = $state(false);
	/** @type {HTMLElement | undefined} */
	let listEl = $state();

	/** @type {ReturnType<typeof setInterval>} */
	let agentTimer;
	onMount(async () => {
		loadSurahFont();
		const pollAgent = () =>
			fetch('/api/agent/status')
				.then((r) => r.json())
				.then((s) => (agentOn = s.connected))
				.catch(() => (agentOn = false));
		pollAgent();
		agentTimer = setInterval(pollAgent, 4000);
		[index, reciters] = await Promise.all([api.mushaf(), api.meta().then((m) => m.reciters)]);
	});
	onDestroy(() => clearInterval(agentTimer));

	$effect(() => localStorage.setItem('qr.page', String(page)));

	const wide = $derived(viewW >= 1180);

	// Page size from the space available: two pages side by side when they fit well, else one.
	const size = $derived.by(() => {
		const byHeight = (stageH - 16) / 1.9;
		const two = Math.min(byHeight, (stageW - 140) / 2.34);
		const one = Math.min(byHeight, (stageW - 120) / 1.17);
		const twoPages = two >= one * 0.82;
		return { twoPages, width: Math.max(180, twoPages ? two : one) };
	});
	const shown = $derived(size.twoPages ? spreadOf(page) : [page]);

	/** Surahs on the pages in view (the list marks them). */
	const visibleSurahs = $derived.by(() => {
		if (!index) return new Set();
		const lo = Math.min(...shown);
		const hi = Math.max(...shown);
		const all = index.surahs;
		// A surah runs from its first page to the page where the next one starts.
		return new Set(all.filter((s, i) => s.page <= hi && (all[i + 1]?.page ?? PAGE_COUNT) >= lo).map((s) => s.id));
	});

	/** @param {number} p */
	function goTo(p) {
		page = Math.min(PAGE_COUNT, Math.max(1, Math.round(p) || 1));
	}
	/** @param {1 | -1} dir Forward is to the left, as in a printed mushaf. */
	function turn(dir) {
		goTo(size.twoPages ? spreadOf(page)[0] + 2 * dir : page + dir);
	}

	const surahOf = (/** @type {number} */ id) => index?.surahs[id - 1] ?? null;
	const surah = $derived(selection ? surahOf(selection.surah) : null);

	/** @param {number} s @param {number} a @param {PointerEvent} e */
	function down(s, a, e) {
		if (e.button !== 0 || phase !== 'pick') return;
		e.preventDefault();
		notice = '';
		if ((e.shiftKey || awaitingEnd) && selection) {
			if (selection.surah === s) {
				selection = { surah: s, from: Math.min(anchor, a), to: Math.max(anchor, a) };
				awaitingEnd = false;
				return;
			}
			notice = 'A reel stays inside one surah: starting again here.';
		}
		selection = { surah: s, from: a, to: a };
		anchor = a;
		dragging = true;
		moved = false;
	}
	/** @param {number} s @param {number} a */
	function enter(s, a) {
		hover = `${s}:${a}`;
		if (dragging && selection?.surah === s) {
			selection = { surah: s, from: Math.min(anchor, a), to: Math.max(anchor, a) };
			if (a !== anchor) moved = true;
		}
	}
	function up() {
		if (!dragging) return;
		dragging = false;
		awaitingEnd = !moved;
	}
	function clear() {
		selection = null;
		awaitingEnd = false;
		notice = '';
	}

	/** @param {'from' | 'to'} end @param {number} delta */
	function nudge(end, delta) {
		if (!selection || !surah) return;
		const next = { ...selection, [end]: selection[end] + delta };
		if (next.from < 1 || next.to > surah.totalAyah || next.from > next.to) return;
		selection = next;
		anchor = next.from;
		awaitingEnd = false;
	}

	// What a click does now, in words (under the pages).
	const hint = $derived.by(() => {
		if (phase !== 'pick') return '';
		if (notice) return notice;
		const [hs, ha] = hover.split(':').map(Number);
		const hovered = hover ? `${surahOf(hs)?.name ?? ''} ${hs}:${ha}` : '';
		if (awaitingEnd && selection) return `First ayah ${selection.surah}:${selection.from}. Now click the last ayah${hovered ? ` (${hovered})` : ''}, or the same ayah again for just one.`;
		if (selection) return `${surah?.name} ${selection.surah}:${selection.from}${selection.to > selection.from ? `–${selection.to}` : ''} selected. Shift-click to move the end, Esc to clear.`;
		if (hovered) return `${hovered}: click to start here, or drag across ayahs.`;
		return 'Click the first ayah, then the last one. Or drag across them.';
	});

	// Passage text, moods and length estimate for the selection (debounced).
	$effect(() => {
		const sel = selection ? { ...selection } : null;
		const r = reciter;
		estimate = null;
		infoError = '';
		if (!sel) {
			passage = null;
			return;
		}
		const timer = setTimeout(async () => {
			try {
				const [p, e] = await Promise.all([api.passage(sel), api.estimate(sel, r)]);
				if (JSON.stringify(sel) !== JSON.stringify(selection) || r !== reciter) return;
				passage = p;
				estimate = e;
			} catch (err) {
				infoError = String(/** @type {Error} */ (err).message);
			}
		}, 180);
		return () => clearTimeout(timer);
	});

	const verdict = $derived.by(() => {
		if (!estimate) return null;
		const ms = estimate.totalMs;
		if (ms > IDEAL[1]) return { tone: 'warn', text: 'Long for a reel. Pick one of the parts below, or keep it long.' };
		if (ms < 8000) return { tone: 'warn', text: 'Very short. Add an ayah?' };
		if (ms < IDEAL[0]) return { tone: 'ok', text: 'Short and sweet.' };
		return { tone: 'ok', text: 'A good length for a reel.' };
	});

	const matches = $derived.by(() => {
		if (!index) return [];
		const q = query.trim();
		if (!q) return index.surahs;
		if (/^\d+$/.test(q)) return index.surahs.filter((s) => String(s.id).startsWith(q));
		const key = searchKey(q);
		return index.surahs.filter((s) => searchKey(s.name).includes(key) || searchKey(s.arabic).includes(key) || s.translation.toLowerCase().includes(q.toLowerCase()));
	});

	/** @param {{ page: number }} s */
	function chooseSurah(s) {
		goTo(s.page);
		if (!wide) listOpen = false;
	}

	/** @param {KeyboardEvent} e */
	function onListKey(e) {
		if (e.key === 'Enter' && matches[0]) {
			chooseSurah(matches[0]);
			e.preventDefault();
		}
	}

	// Keep the current surah visible in the list.
	$effect(() => {
		const first = [...visibleSurahs][0];
		if (!first || !listEl || query) return;
		listEl.querySelector(`[data-surah="${first}"]`)?.scrollIntoView({ block: 'center' });
	});

	/** @param {KeyboardEvent} e */
	function onKey(e) {
		const tag = /** @type {HTMLElement} */ (e.target).tagName;
		if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
		if (e.key === 'ArrowLeft' || e.key === 'PageDown') turn(1);
		else if (e.key === 'ArrowRight' || e.key === 'PageUp') turn(-1);
		else if (e.key === 'Escape' && phase === 'pick') {
			if (selection) clear();
			else onclose?.();
		} else return;
		e.preventDefault();
	}

	async function start() {
		if (!selection) return;
		localStorage.setItem('qr.look', look);
		phase = 'building';
		startError = '';
		images = [];
		try {
			job = (await api.start({ ...selection, reciter, look })).job;
			while (['queued', 'running'].includes(job.status)) job = (await api.job(job.id, 2)).job;
			if (job.status !== 'done') throw new Error(job.error ?? job.status);
		} catch (e) {
			startError = String(/** @type {Error} */ (e).message);
		}
	}

	async function cancel() {
		if (job && ['queued', 'running'].includes(job.status)) await api.cancel(job.id).catch(() => {});
		phase = 'pick';
		job = null;
	}

	const projectId = $derived(job?.result?.id ?? job?.project ?? '');
	const done = $derived(job?.status === 'done');
	const withAgent = $derived(Boolean(job?.result?.agent));

	async function openReel() {
		if (!projectId) return;
		finishing = true;
		try {
			if (!withAgent && images.length) {
				// Ticked web photos are reviewed (saved and named in the library) before use.
				const fresh = images.filter((i) => !i.id);
				const { results } = fresh.length
					? await api.review(fresh.map((i) => ({ ref: i.ref, verdict: 'approved', description: i.description, moods: [i.mood] })))
					: { results: [] };
				const failed = results.find((/** @type {any} */ r) => r.error);
				if (failed) throw new Error(failed.error);
				await api.usePhotos(projectId, images.map((i) => i.id ?? /** @type {string} */ (i.ref)));
			}
			oncreated(projectId);
		} catch (e) {
			startError = String(/** @type {Error} */ (e).message);
			finishing = false;
		}
	}

	const STEPS = [
		{ step: 'recitation', label: 'Recitation' },
		{ step: 'timings', label: 'Word timings' },
		{ step: 'screens', label: 'Screens' },
		{ step: 'agent', label: 'Agent: photos and look' }
	];
	/** @param {string} step */
	const stepState = (step) => {
		if (step === 'agent' && job?.result && !job.result.agent) return 'skip';
		if (done) return 'done';
		const current = STEPS.findIndex((s) => s.step === job?.progress?.step);
		const mine = STEPS.findIndex((s) => s.step === step);
		if (startError && mine === current) return 'fail';
		return mine < current ? 'done' : mine === current ? 'now' : 'todo';
	};
	const ayahLabel = $derived(selection ? `${selection.surah}:${selection.from}${selection.to > selection.from ? `–${selection.to}` : ''}` : '');
</script>

<svelte:window onkeydown={onKey} onpointerup={up} bind:innerWidth={viewW} />

<div class="picker">
	<header>
		{#if onclose}<button class="ghost with-icon" onclick={onclose} title="Back to the editor (Esc)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>Editor</button>{/if}
		<h1>New reel</h1>
		{#if !wide}<button class="with-icon" onclick={() => (listOpen = !listOpen)} aria-expanded={listOpen}><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>Surahs</button>{/if}
		<div class="spacer"></div>
		<span class="agent" class:on={agentOn} role="status" title={agentOn ? 'An agent is waiting for Start (OpenCode via MCP).' : 'In OpenCode, say "run the app": the agent then waits for Start.'}>
			<span class="led"></span>{agentOn ? 'Agent ready' : 'No agent connected'}
		</span>
		<ThemeToggle />
	</header>

	<main class:wide>
		<nav class="surahs" class:open={listOpen || wide} aria-label="Surahs">
			<div class="find">
				<input type="search" placeholder="Find a surah" title="Surah name, meaning or number" bind:value={query} onkeydown={onListKey} />
				<select aria-label="Go to juz" onchange={(e) => goTo(index?.juz[Number(e.currentTarget.value) - 1].page ?? 1)} value="">
					<option value="" disabled>Juz</option>
					{#each index?.juz ?? [] as j (j.juz)}<option value={j.juz}>Juz {j.juz}</option>{/each}
				</select>
			</div>
			<ul bind:this={listEl}>
				{#each matches as s (s.id)}
					<li>
						<button data-surah={s.id} class:here={visibleSurahs.has(s.id)} class:picked={selection?.surah === s.id} onclick={() => chooseSurah(s)}>
							<span class="num">{s.id}</span>
							<span class="names"><span class="en">{s.name}</span><span class="tr">{s.translation}, {s.totalAyah} ayahs</span></span>
							<span class="ar">{s.arabic}</span>
						</button>
					</li>
				{:else}
					<li class="none">No surah matches “{query}”.</li>
				{/each}
			</ul>
		</nav>

		<section class="reader">
			<div class="pager">
				<button class="icon ghost" onclick={() => turn(1)} disabled={page >= PAGE_COUNT - (size.twoPages ? 1 : 0)} aria-label="Next page" title="Next page (Left arrow)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
				<label class="pageno">
					Page
					<input type="number" min="1" max={PAGE_COUNT} value={page} onchange={(e) => goTo(Number(e.currentTarget.value))} />
					<span>of {PAGE_COUNT}</span>
				</label>
				<button class="icon ghost" onclick={() => turn(-1)} disabled={page <= 1} aria-label="Previous page" title="Previous page (Right arrow)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
			</div>

			<div class="stage" bind:clientWidth={stageW} bind:clientHeight={stageH}>
				<button class="turn left" onclick={() => turn(1)} aria-label="Next page" title="Next page (Left arrow)" disabled={page >= PAGE_COUNT - (size.twoPages ? 1 : 0)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
				{#if stageW && index}
					<div class="spread">
						{#each shown as p (p)}
							<MushafPage page={p} width={size.width} {selection} hover={phase === 'pick' ? hover : ''} ondown={down} onenter={enter} onleave={() => (hover = '')} />
						{/each}
					</div>
				{/if}
				<button class="turn right" onclick={() => turn(-1)} aria-label="Previous page" title="Previous page (Right arrow)" disabled={page <= 1}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
			</div>

			<p class="hint-line" class:active={awaitingEnd || notice} aria-live="polite">{hint}</p>
		</section>

		<aside>
			{#if phase === 'pick'}
				{#if !selection}
					<div class="empty">
						<h2>Choose the ayahs</h2>
						<ol class="howto">
							<li><span>1</span><p>Find the surah in the list, or turn the pages.</p></li>
							<li><span>2</span><p>Click the <b>first</b> ayah of your reel.</p></li>
							<li><span>3</span><p>Click the <b>last</b> ayah.</p></li>
							<li><span>4</span><p>Press <b>Start</b>.{agentOn ? ' The agent picks the photos and the look.' : ''}</p></li>
						</ol>
						<p class="hint">A reel works best at 15–30 seconds: two to four short ayahs.</p>
					</div>
				{:else}
					<div class="card">
						<div class="title-row">
							<span class="glyph">{pad3(selection.surah)}</span>
							<div class="title-text">
								<div class="name">{surah?.name} <span class="mono">{ayahLabel}</span></div>
								<div class="hint">{surah?.translation}, {surah?.totalAyah} ayahs</div>
							</div>
							<button class="icon ghost" onclick={clear} aria-label="Clear the selection" title="Clear (Esc)"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></svg></button>
						</div>

						<div class="ends">
							<div class="end">
								<span>First ayah</span>
								<div class="stepper">
									<button onclick={() => nudge('from', -1)} aria-label="First ayah earlier">−</button>
									<b class="mono">{selection.from}</b>
									<button onclick={() => nudge('from', 1)} aria-label="First ayah later">+</button>
								</div>
							</div>
							<div class="end">
								<span>Last ayah</span>
								<div class="stepper">
									<button onclick={() => nudge('to', -1)} aria-label="Last ayah earlier">−</button>
									<b class="mono">{selection.to}</b>
									<button onclick={() => nudge('to', 1)} aria-label="Last ayah later">+</button>
								</div>
							</div>
						</div>

						<div class="length">
							<div class="len-head">
								<span>Length</span>
								<b class="mono">{estimate ? `about ${seconds(estimate.totalMs)}` : ''}</b>
							</div>
							<div class="meter" aria-hidden="true">
								<span class="ideal" style="left:{(IDEAL[0] / 60000) * 100}%; width:{((IDEAL[1] - IDEAL[0]) / 60000) * 100}%"></span>
								{#if estimate}<span class="fill" class:over={estimate.totalMs > IDEAL[1]} style="transform: scaleX({Math.min(1, estimate.totalMs / 60000)})"></span>{/if}
							</div>
							{#if verdict}<p class="verdict {verdict.tone}">{verdict.text}</p>{/if}
							{#if infoError}<p class="verdict warn">Could not estimate the length: {infoError}. Is the app still running?</p>{/if}
							{#if estimate?.clips.length}
								<div class="clips">
									{#each estimate.clips as c (c.from)}
										<button class="clip" onclick={() => selection && (selection = { surah: selection.surah, from: c.from, to: c.to })}>
											Ayahs {c.from}–{c.to} <span class="mono">{seconds(c.ms)}</span>
										</button>
									{/each}
								</div>
							{/if}
						</div>

						<label class="field-v">
							<span>Reciter</span>
							<select bind:value={reciter}>
								{#each Object.entries(reciters).filter(([k]) => k !== 'Husary_64kbps') as [key, name] (key)}
									<option value={key}>{name}{key.includes('Mujawwad') ? ' (mujawwad)' : ''}</option>
								{/each}
							</select>
						</label>
						<label class="field-v">
							<span>Look</span>
							<select bind:value={look}>
								<option value="auto">Let the agent choose</option>
								{#each Object.entries(LOOKS) as [key, l] (key)}<option value={key}>{l.label}</option>{/each}
							</select>
						</label>

						{#if passage}
							<details class="translation" open={passage.ayahs.length <= 4}>
								<summary>Meaning (Saheeh International)</summary>
								{#each passage.ayahs as a (a.ayah)}
									<p><span class="mono n">{a.ayah}</span>{a.translation}</p>
								{/each}
							</details>
						{/if}
					</div>
					<div class="footer">
						<button class="primary start" onclick={start}>Start</button>
						<p class="hint">
							{agentOn
								? 'The app makes the recitation and screens; the agent picks and checks the photos and the look.'
								: 'No agent is connected, so you will tick the photos yourself. To let the agent do it, say "run the app" in OpenCode.'}
						</p>
					</div>
				{/if}
			{:else}
				<div class="card">
					<div class="title-row">
						<span class="glyph">{pad3(selection?.surah ?? 1)}</span>
						<div class="title-text">
							<div class="name">{surah?.name} <span class="mono">{ayahLabel}</span></div>
							<div class="hint">{reciters[reciter] ?? reciter}</div>
						</div>
					</div>

					<ol class="steps">
						{#each STEPS as s (s.step)}
							{#if stepState(s.step) !== 'skip'}
								<li class={stepState(s.step)}><span class="dot"></span>{s.label}</li>
							{/if}
						{/each}
					</ol>

					{#if job?.log?.length && withAgent}
						<ul class="log" aria-live="polite">
							{#each job.log as entry (entry.at)}<li>{entry.text}</li>{/each}
						</ul>
					{:else if job?.progress?.step === 'agent' && !done && !startError}
						<p class="wait">Waiting for the agent to pick up the reel</p>
					{/if}

					{#if startError}
						<p class="banner error">{startError}. The reel is saved: open it to finish by hand, or go back and press Start again.</p>
					{/if}

					{#if done && withAgent && job.result.summary}
						<div class="summary">
							<b>The agent's choices</b>
							<p>{job.result.summary}</p>
						</div>
					{/if}

					{#if job?.result && !withAgent && !startError && passage}
						<ImageChooser moods={passage.moods} bind:selected={images} />
					{/if}
				</div>
				<div class="footer">
					{#if done || (startError && projectId)}
						<button class="primary start" onclick={openReel} disabled={finishing}>
							{finishing ? 'Adding photos' : withAgent || startError ? 'Open the reel' : images.length ? `Open with ${images.length} photo${images.length > 1 ? 's' : ''}` : 'Open without photos'}
						</button>
					{:else if !startError}
						<button class="primary start busy" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>{job?.progress?.label ?? 'Starting'}</button>
					{/if}
					<button class="ghost back" onclick={cancel}>{done || startError ? 'Back to the mushaf' : 'Cancel'}</button>
				</div>
			{/if}
		</aside>
	</main>
</div>

<style>
	.picker {
		position: fixed;
		inset: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--text);
	}
	header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 16px;
		border-bottom: 1px solid var(--line);
		background: var(--panel);
	}
	h1 {
		margin: 0 6px 0 0;
		font-size: 15px;
		font-weight: 560;
	}
	.spacer {
		flex: 1;
	}
	.agent {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 4px 11px;
		border-radius: 999px;
		font-size: 12.5px;
		color: var(--muted);
		background: var(--panel);
		border: 1px solid var(--line);
	}
	.agent .led {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--faint);
	}
	.agent.on {
		color: var(--ok);
		border-color: var(--ok-line);
		background: var(--ok-bg);
	}
	.agent.on .led {
		background: var(--ok);
		animation: listen 1.8s ease-in-out infinite;
	}
	@keyframes listen {
		0%,
		100% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 45%, transparent);
		}
		60% {
			box-shadow: 0 0 0 6px transparent;
		}
	}

	main {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 352px;
		position: relative;
	}
	main.wide {
		grid-template-columns: 272px minmax(0, 1fr) 352px;
	}

	/* ───── surah list ───── */
	.surahs {
		display: none;
		flex-direction: column;
		min-height: 0;
		border-right: 1px solid var(--line);
		background: var(--panel);
	}
	.surahs.open {
		display: flex;
	}
	main:not(.wide) .surahs.open {
		position: absolute;
		z-index: 5;
		top: 0;
		bottom: 0;
		left: 0;
		width: 300px;
		box-shadow: var(--shadow);
	}
	.find {
		display: grid;
		grid-template-columns: 1fr 74px;
		gap: 6px;
		padding: 10px;
		border-bottom: 1px solid var(--line);
	}
	.find input,
	.find select {
		min-width: 0;
	}
	.surahs ul {
		flex: 1;
		overflow-y: auto;
		margin: 0;
		padding: 6px;
		list-style: none;
	}
	.surahs li button {
		all: unset;
		box-sizing: border-box;
		width: 100%;
		display: grid;
		grid-template-columns: 28px minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		border-radius: var(--r-control);
		cursor: pointer;
	}
	.surahs li button:hover {
		background: var(--hover);
	}
	.surahs li button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.surahs li button.here {
		background: var(--accent-soft);
	}
	.surahs li button.picked .en {
		color: var(--accent);
	}
	.num {
		font-variant-numeric: tabular-nums;
		color: var(--faint);
		text-align: right;
		font-size: 12px;
	}
	.names {
		display: grid;
		min-width: 0;
	}
	.en {
		font-weight: 520;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tr {
		font-size: 11.5px;
		color: var(--faint);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.ar {
		font-size: 16px;
		color: var(--muted);
	}
	.none {
		padding: 12px;
		color: var(--faint);
	}

	/* ───── reader ───── */
	.reader {
		min-width: 0;
		min-height: 0;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
	}
	.pager {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 8px;
	}
	.pageno {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
	}
	.pageno input {
		width: 62px;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.stage {
		position: relative;
		min-height: 0;
		display: grid;
		place-items: center;
		overflow: hidden;
	}
	.spread {
		display: flex;
		direction: rtl;
		gap: 12px;
	}
	.turn {
		position: absolute;
		top: 50%;
		z-index: 2;
		width: 40px;
		height: 80px;
		margin-top: -40px;
		padding: 0;
		display: grid;
		place-items: center;
		color: var(--muted);
		background: var(--panel);
		border: 1px solid var(--line);
		box-shadow: var(--shadow);
	}
	.turn:hover:not(:disabled) {
		color: var(--accent);
	}
	.turn.left {
		left: 12px;
	}
	.turn.right {
		right: 12px;
	}
	.turn:disabled {
		opacity: 0.3;
	}
	.hint-line {
		margin: 0;
		padding: 8px 16px 12px;
		text-align: center;
		color: var(--muted);
		min-height: 36px;
	}
	.hint-line.active {
		color: var(--accent);
		font-weight: 520;
	}

	/* ───── side panel ───── */
	aside {
		min-width: 0;
		min-height: 0;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		border-left: 1px solid var(--line);
		background: var(--panel);
	}
	.empty,
	.card {
		overflow-y: auto;
		min-height: 0;
		padding: 18px;
		display: grid;
		align-content: start;
		gap: 16px;
	}
	.empty h2 {
		margin: 0;
		font-size: 17px;
		font-weight: 560;
	}
	.howto {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
		font-size: 14px;
		color: var(--muted);
	}
	.howto li {
		display: grid;
		grid-template-columns: 26px 1fr;
		align-items: center;
		gap: 8px;
	}
	.howto li span {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		font-size: 12px;
		font-weight: 600;
		color: var(--accent);
		background: var(--accent-soft);
	}
	.howto p {
		margin: 0;
	}
	.howto b {
		color: var(--text);
		font-weight: 520;
	}
	.hint {
		margin: 0;
	}
	.title-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
	}
	.glyph {
		font-family: 'qpc-surahs';
		font-size: 38px;
		line-height: 1;
		color: var(--accent);
	}
	.title-text {
		min-width: 0;
	}
	.name {
		font-size: 15px;
		font-weight: 560;
	}
	.name .mono {
		color: var(--accent);
	}
	.ends {
		display: grid;
		gap: 8px;
	}
	.end {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		color: var(--muted);
	}
	.stepper {
		display: grid;
		grid-template-columns: 32px 44px 32px;
		align-items: center;
		border: 1px solid var(--line);
		border-radius: var(--r-control);
		background: var(--panel);
		overflow: hidden;
	}
	.stepper button {
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		font-size: 15px;
		color: var(--muted);
	}
	.stepper button:hover:not(:disabled) {
		color: var(--text);
	}
	.stepper b {
		text-align: center;
		font-size: 15px;
		font-weight: 560;
		color: var(--text);
	}
	.length {
		display: grid;
		gap: 6px;
	}
	.len-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		color: var(--muted);
	}
	.len-head b {
		font-size: 18px;
		font-weight: 520;
		color: var(--text);
	}
	.meter {
		position: relative;
		height: 6px;
		border-radius: 3px;
		background: var(--panel-2);
		overflow: hidden;
	}
	.meter .ideal {
		position: absolute;
		top: 0;
		bottom: 0;
		background: color-mix(in srgb, var(--ok) 22%, transparent);
	}
	.meter .fill {
		position: absolute;
		inset: 0;
		background: var(--ok);
		transform-origin: left;
		transition: transform 220ms var(--ease);
	}
	.meter .fill.over {
		background: var(--warn);
	}
	.verdict {
		margin: 0;
		font-size: 12.5px;
	}
	.verdict.ok {
		color: var(--ok);
	}
	.verdict.warn {
		color: var(--warn);
	}
	.clips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.clip {
		font-size: 12.5px;
		padding: 4px 10px;
	}
	.clips .mono {
		color: var(--muted);
		margin-left: 4px;
	}
	.field-v {
		display: grid;
		gap: 5px;
		color: var(--muted);
	}
	.field-v select {
		width: 100%;
		min-width: 0;
	}
	.translation {
		border-top: 1px solid var(--line);
		padding-top: 10px;
	}
	.translation summary {
		cursor: pointer;
		color: var(--muted);
		margin-bottom: 6px;
	}
	.translation p {
		margin: 6px 0 0;
		line-height: 1.5;
	}
	.translation .n {
		display: inline-block;
		min-width: 22px;
		color: var(--accent);
	}
	.footer {
		display: grid;
		gap: 8px;
		padding: 14px 18px 16px;
		border-top: 1px solid var(--line);
		background: var(--panel);
	}
	.start {
		padding: 11px;
		font-size: 15px;
	}
	.start.busy {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 9px;
		opacity: 1;
	}
	.banner {
		font-size: 13px;
	}
	.back {
		justify-self: center;
		color: var(--muted);
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 9px;
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: 11px;
		color: var(--faint);
	}
	.steps li.done,
	.steps li.now {
		color: var(--text);
	}
	.steps li.fail {
		color: var(--danger);
	}
	.dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		border: 1.5px solid var(--line-strong);
		transition:
			background-color 200ms var(--ease),
			border-color 200ms var(--ease);
	}
	.done .dot {
		background: var(--ok);
		border-color: var(--ok);
	}
	.fail .dot {
		background: var(--danger);
		border-color: var(--danger);
	}
	.now .dot {
		border-color: var(--accent);
		animation: beat 1s ease-in-out infinite alternate;
	}
	@keyframes beat {
		to {
			background: var(--accent);
		}
	}
	.log {
		margin: 0;
		padding: 10px 14px 10px 30px;
		border-radius: var(--r-panel);
		background: var(--panel-2);
		color: var(--muted);
		display: grid;
		gap: 5px;
		max-height: 240px;
		overflow-y: auto;
	}
	.log li {
		animation: arrive 260ms var(--ease) both;
	}
	.log li:last-child {
		color: var(--text);
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	.wait {
		margin: 0;
		color: var(--muted);
		font-style: italic;
	}
	.summary {
		padding: 14px 16px;
		border-radius: var(--r-panel);
		border: 1px solid var(--line);
		background: var(--panel);
	}
	.summary b {
		color: var(--accent);
		font-weight: 560;
	}
	.summary p {
		margin: 6px 0 0;
		line-height: 1.55;
	}
</style>
