<script>
	// Design proposal page (/design.html). Every component the editor and the mushaf picker use,
	// live, on real data (the newest reel with photos, the photo library, the mushaf), in the
	// proposed "Lapis" tokens (ui/src/design/tokens.css), light and dark. Nothing here changes the
	// editor until the person approves the direction. Arabic comes from the reel's mushaf words.
	import { onDestroy, onMount } from 'svelte';
	import { FONTS, HIGHLIGHT_STYLES, LOOKS } from '../../shared/reel.js';
	import { injectFontFaces, wordCss } from '../../shared/renderer.js';
	import { api, mediaUrl } from './api.js';
	import Color from './controls/Color.svelte';
	import Slider from './controls/Slider.svelte';
	import Toggle from './controls/Toggle.svelte';
	import { loadSurahFont, pad3 } from './mushaf/mushaf.js';
	import MushafPage from './mushaf/MushafPage.svelte';
	import { Player } from './player.js';
	import Preview from './Preview.svelte';
	import Timeline from './Timeline.svelte';

	const ACCENTS = [
		{ key: 'lapis', name: 'Lapis', note: 'the blue of Quran manuscript borders' },
		{ key: 'malachite', name: 'Malachite', note: 'the green of illuminated headings' },
		{ key: 'carnelian', name: 'Carnelian', note: 'the red of verse markers' }
	];
	const HL_NAMES = { none: 'None', color: 'Colour', glow: 'Glow', karaoke: 'Karaoke', spotlight: 'Spotlight', reveal: 'Reveal', single: 'One word' };
	const TABS = ['Look', 'Text', 'Highlight', 'Picture', 'Audio', 'Images'];

	let theme = $state(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
	let accent = $state(localStorage.getItem('qr.accent') ?? 'lapis');
	$effect(() => {
		document.documentElement.dataset.theme = theme;
		localStorage.setItem('qr.theme', theme);
	});
	$effect(() => {
		document.documentElement.dataset.accent = accent;
		localStorage.setItem('qr.accent', accent);
	});

	// ───── real data ─────
	/** @type {Record<string, any> | null} */
	let reel = $state.raw(null);
	let projectId = $state('');
	/** @type {any[]} */
	let photos = $state([]);
	/** @type {any[]} */
	let surahs = $state([]);
	let loaded = $state(false);

	// ───── hero transport (the editor's own player, with the recitation) ─────
	let t = $state(0);
	let playing = $state(false);
	const player = new Player((time) => {
		t = time;
		playing = player.playing;
	});

	// ───── demo state ─────
	let tab = $state('Look');
	let look = $state('phrase');
	let font = $state('QC Scheherazade');
	let size = $state(6.2);
	let vignette = $state(0.45);
	let ayahNumber = $state(true);
	let grain = $state(false);
	let colour = $state('#fff8e1');
	let from = $state(5);
	let to = $state(8);
	let lengthS = $state(22);
	let selected = $state(/** @type {string[]} */ ([]));
	let hidden = $state(/** @type {string[]} */ ([]));
	let surahQuery = $state('Sharh');
	/** @type {{ surah: number; from: number; to: number } | null} */
	let selection = $state({ surah: 94, from: 5, to: 8 });
	let awaitingEnd = $state(false);
	let anchor = 5;
	let hover = $state('');
	let step = $state(1);
	let stepFailed = $state(false);
	let exportPct = $state(0);

	// Highlight demo clock.
	let clock = $state(0);
	let raf = 0;
	/** @param {number} now */
	function tick(now) {
		clock = now;
		exportPct = (now / 80) % 100;
		raf = requestAnimationFrame(tick);
	}

	onMount(async () => {
		injectFontFaces('/assets/fonts/');
		loadSurahFont();
		raf = requestAnimationFrame(tick);
		try {
			const { projects } = await api.projects();
			for (const p of projects) {
				const data = await api.project(p.id);
				if (data.reel.backgrounds?.length) {
					projectId = p.id;
					reel = data.reel;
					break;
				}
			}
			const lib = await api.library(['warning', 'creation', 'hope', 'calm']);
			photos = lib.photos;
			surahs = (await api.mushaf()).surahs;
		} finally {
			loaded = true;
		}
	});
	onDestroy(() => {
		cancelAnimationFrame(raf);
		player.destroy();
	});
	$effect(() => {
		if (reel && projectId) player.setReel(reel, mediaUrl(projectId, reel.audio.src));
	});

	const fmt = (/** @type {number} */ ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
	/** @param {number} ms */
	function seek(ms) {
		player.seek(ms);
		t = ms;
	}

	// Three real words of the reel for the cards (never retyped).
	const words = $derived((reel?.screens?.[0]?.words ?? []).slice(0, 3));
	const phrase = $derived(words.map((/** @type {any} */ w) => w.text).join(' '));
	const SPAN = 700;
	const demoWords = $derived(words.map((/** @type {any} */ w, i) => ({ text: w.text, startMs: 300 + i * SPAN, endMs: 300 + (i + 1) * SPAN - 40 })));
	const loopT = $derived(clock % (3 * SPAN + 900));
	/** @param {string} style */
	const hlReel = (style) => (reel ? { ...reel, highlight: { ...reel.highlight, style, color: reel.highlight.color === reel.text.color ? '#ffd76a' : reel.highlight.color } } : null);
	/** @param {any} css */
	const cssText = (css) => `color:${css.color};opacity:${css.opacity};transform:${css.transform || 'none'};text-shadow:${css.textShadow || 'none'}`;
	const current = $derived(demoWords.findIndex((w) => loopT >= w.startMs && loopT < w.endMs + SPAN * 0.3));

	const lookEntries = Object.entries(LOOKS);
	const matches = $derived(surahs.filter((s) => !surahQuery || s.name.toLowerCase().includes(surahQuery.toLowerCase())).slice(0, 4));

	// Mushaf selection, as in the picker: click the first ayah, then the last.
	/** @param {number} s @param {number} a @param {PointerEvent} e */
	function down(s, a, e) {
		e.preventDefault();
		if (awaitingEnd && selection?.surah === s) {
			selection = { surah: s, from: Math.min(anchor, a), to: Math.max(anchor, a) };
			awaitingEnd = false;
		} else {
			selection = { surah: s, from: a, to: a };
			anchor = a;
			awaitingEnd = true;
		}
	}
	const hint = $derived(
		awaitingEnd && selection
			? `First ayah ${selection.surah}:${selection.from}. Now click the last ayah.`
			: selection
				? `Ash-Sharh ${selection.surah}:${selection.from}–${selection.to} selected. Click another ayah to start again.`
				: 'Click the first ayah, then the last one.'
	);

	const STEPS = ['Recitation', 'Word timings', 'Screens', 'Agent: photos and look'];
	const LOG = ['Library first: 3 warning photos fit', 'Reviewed 8 search photos: 3 approved, 5 rejected', 'Added 4 photos', 'Look: cinematic one word, darker grade', 'Checked 4 frames: text readable'];
	/** @param {number} i */
	const stepClass = (i) => (stepFailed && i === step ? 'fail' : i < step ? 'done' : i === step ? 'now' : 'todo');
	/** @param {string} id */
	function togglePhoto(id) {
		selected = selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < 6 ? [...selected, id] : selected;
	}
</script>

<div class="page">
	<header class="top">
		<div class="title">
			<h1>Quran Reels design proposal</h1>
			<p>Every part of the editor and the mushaf, live, in the proposed colours and type. Nothing here changes the editor yet.</p>
		</div>
		<div class="switches">
			<div class="seg" role="radiogroup" aria-label="Theme">
				<button role="radio" aria-checked={theme === 'light'} class:on={theme === 'light'} onclick={() => (theme = 'light')}>Light</button>
				<button role="radio" aria-checked={theme === 'dark'} class:on={theme === 'dark'} onclick={() => (theme = 'dark')}>Dark</button>
			</div>
			<div class="pigments" role="radiogroup" aria-label="Accent colour">
				{#each ACCENTS as a (a.key)}
					<button role="radio" aria-checked={accent === a.key} class="pigment {a.key}" class:on={accent === a.key} onclick={() => (accent = a.key)} title={a.note}>
						<span class="dot"></span>{a.name}
					</button>
				{/each}
			</div>
			<a class="back" href="/">Open the editor</a>
		</div>
	</header>

	<!-- The reel itself: the export renderer and the right-to-left timeline, with the recitation. -->
	<section class="hero">
		<div class="stage">
			{#if reel}
				<div class="frame"><Preview {reel} {projectId} {t} /></div>
			{:else}
				<div class="frame empty">{loaded ? 'No reel with photos yet: make one from the mushaf.' : 'Loading the newest reel'}</div>
			{/if}
		</div>
		<div class="about">
			<h2>Lapis</h2>
			<p class="lede">
				Quiet cool greys let the photo and the Arabic carry the screen. One accent, taken from the blue pigment of mushaf borders, marks
				what is selected, playing or about to happen. No gold, no gradients; shadows only on things that float.
			</p>
			<dl class="palette">
				<div><dt><span style="background:var(--bg)"></span>Paper</dt><dd>background</dd></div>
				<div><dt><span style="background:var(--panel)"></span>Sheet</dt><dd>panels</dd></div>
				<div><dt><span style="background:var(--text)"></span>Ink</dt><dd>text</dd></div>
				<div><dt><span style="background:var(--muted)"></span>Pencil</dt><dd>secondary text</dd></div>
				<div><dt><span style="background:var(--accent)"></span>{ACCENTS.find((a) => a.key === accent)?.name}</dt><dd>selection, playhead, Start</dd></div>
				<div><dt><span style="background:var(--danger)"></span>Alarm</dt><dd>errors only</dd></div>
			</dl>
			<div class="type">
				<p class="type-big">Readex Pro, drawn for Arabic and Latin together</p>
				<p class="type-ar">{surahs.length ? `${surahs[93].arabic}  ${surahs[0].arabic}  ${surahs[17].arabic}` : ''}</p>
				<p class="type-small">Labels, buttons and lists use it in both scripts; the Quran itself stays in its mushaf fonts.</p>
			</div>
		</div>
		<div class="transport">
			<button class="play" onclick={() => player.toggle()} aria-label={playing ? 'Pause' : 'Play'} disabled={!reel}>
				{#if playing}
					<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
				{:else}
					<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
				{/if}
			</button>
			<span class="time">{fmt(t)} <span class="of">of {fmt(reel?.durationMs ?? 0)}</span></span>
			<div class="tl">
				{#if reel}<Timeline {reel} {t} onseek={seek} />{/if}
			</div>
		</div>
		<p class="note">The timeline now runs right to left like the Arabic: the first screen is at the right and the playhead moves left. Click or drag it; ← moves forward.</p>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Buttons</h2>
			<p>One filled button per screen, for the action that moves the work forward: Start, Export, Open the reel.</p>
		</div>
		<div class="demo">
			<div class="row">
				<button class="primary">Export video</button>
				<button>New reel from the mushaf</button>
				<button class="ghost">Cancel</button>
				<button class="danger">Delete reel</button>
				<button class="primary" disabled>Export video</button>
				<button class="primary busy" aria-busy="true"><span class="spin" aria-hidden="true"></span>Exporting {Math.round(exportPct)}%</button>
			</div>
			<div class="row">
				<button class="icon" aria-label="Undo" title="Undo (Ctrl+Z)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 7H5V3M5 7a8 8 0 1 1-1.4 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>
				<button class="icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 7h4V3M19 7a8 8 0 1 0 1.4 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>
				<button class="icon" aria-label="Previous page" title="Previous page"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>
				<button class="icon" aria-label="Next page" title="Next page"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>
				<span class="save">Saved</span>
				<span class="save busy">Saving</span>
				<span class="save bad">Not saved: the server stopped</span>
			</div>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Fields</h2>
			<p>The editor panels: a label rail on the left, the control, its value. Steppers move the first and last ayah.</p>
		</div>
		<div class="demo fields">
			<div class="field"><label for="d-text">Reciter label</label><input id="d-text" value="Mahmoud Khalil Al-Hussary" /><span></span></div>
			<div class="field">
				<label for="d-font">Font</label>
				<select id="d-font" bind:value={font}>{#each FONTS as f (f.family)}<option>{f.family}</option>{/each}</select><span></span>
			</div>
			<Slider label="Size" bind:value={size} min={3} max={10} step={0.1} digits={1} unit="%" />
			<Slider label="Vignette" bind:value={vignette} min={0} max={1} step={0.05} digits={2} />
			<Toggle label="Ayah number" bind:checked={ayahNumber} />
			<Toggle label="Film grain" bind:checked={grain} />
			<Color label="Text colour" bind:value={colour} />
			<div class="field">
				<span class="label">Ayahs</span>
				<div class="steppers">
					<div class="stepper" aria-label="First ayah">
						<button onclick={() => (from = Math.max(1, from - 1))} aria-label="First ayah earlier">−</button><b>{from}</b><button onclick={() => (from = Math.min(to, from + 1))} aria-label="First ayah later">+</button>
					</div>
					<span class="to">to</span>
					<div class="stepper" aria-label="Last ayah">
						<button onclick={() => (to = Math.max(from, to - 1))} aria-label="Last ayah earlier">−</button><b>{to}</b><button onclick={() => (to = Math.min(8, to + 1))} aria-label="Last ayah later">+</button>
					</div>
				</div>
				<span></span>
			</div>
			<div class="field">
				<span class="label">Length</span>
				<div class="meter-wrap">
					<div class="meter" aria-hidden="true">
						<span class="ideal" style="left:25%; width:25%"></span>
						<span class="fill" class:over={lengthS > 30} style="transform: scaleX({Math.min(1, lengthS / 60)})"></span>
					</div>
					<input type="range" min="4" max="60" bind:value={lengthS} aria-label="Demo length" />
				</div>
				<span class="value">{lengthS} s</span>
			</div>
			<p class="verdict" class:warn={lengthS > 30 || lengthS < 8}>{lengthS > 30 ? 'Long for a reel. Pick one of the parts, or keep it long.' : lengthS < 8 ? 'Very short. Add an ayah?' : 'A good length for a reel.'}</p>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Tabs and looks</h2>
			<p>Panel tabs above the controls. Look cards show the reel's own first words in each look.</p>
		</div>
		<div class="demo">
			<div class="tabs" role="tablist">
				{#each TABS as name (name)}
					<button role="tab" aria-selected={tab === name} class:active={tab === name} onclick={() => (tab = name)}>{name}</button>
				{/each}
			</div>
			<div class="looks">
				{#each lookEntries as [key, l] (key)}
					<button class="look" class:on={look === key} aria-pressed={look === key} onclick={() => (look = key)}>
						<span class="sample" style="font-family:'{/** @type {any} */ (l).text?.font ?? 'QC Scheherazade'}'">{words[0]?.text ?? ''}</span>
						<span class="name">{/** @type {any} */ (l).label}</span>
					</button>
				{/each}
			</div>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Highlight styles</h2>
			<p>Animated with the renderer's own word styles, on the reel's words, over the dark frame they are seen on.</p>
		</div>
		<div class="demo hl-grid">
			{#each HIGHLIGHT_STYLES as style (style)}
				{@const r = hlReel(style)}
				<div class="hl" class:on={reel?.highlight.style === style}>
					<div class="hl-words" dir="rtl" style="font-family:'{reel?.text.font ?? 'QC Scheherazade'}'">
						{#if r}
							{#each demoWords as w, i (i)}
								<span style={cssText(wordCss(r, w, loopT, i === current))}>{w.text}</span>
							{/each}
						{/if}
					</div>
					<span class="name">{HL_NAMES[/** @type {keyof typeof HL_NAMES} */ (style)]}</span>
				</div>
			{/each}
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Fonts</h2>
			<p>The font list in the Text panel, each line in its own font. Fonts without waqf marks say so.</p>
		</div>
		<div class="demo fonts">
			{#each FONTS.slice(0, 6) as f (f.family)}
				<button class="font-row" class:on={font === f.family} aria-pressed={font === f.family} onclick={() => (font = f.family)}>
					<span class="fname">{f.family.replace(/^QC /, '')}{#if !f.marks}<em>no waqf marks</em>{/if}</span>
					<span class="fsample" dir="rtl" style="font-family:'{f.family}'">{phrase}</span>
				</button>
			{/each}
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>The mushaf</h2>
			<p>Surah list, a real page drawn with its own mushaf font, and the ayah selection. Click an ayah, then another.</p>
		</div>
		<div class="demo mushaf">
			<div class="surah-col">
				<input type="search" placeholder="Find a surah" bind:value={surahQuery} aria-label="Find a surah" />
				<ul class="surahs">
					{#each matches as s (s.id)}
						<li><button class:here={s.id === 94} class:picked={s.id === selection?.surah}><span class="num">{s.id}</span><span class="en">{s.name}<small>{s.translation}, {s.totalAyah} ayahs</small></span><span class="ar">{s.arabic}</span></button></li>
					{/each}
					{#if !matches.length && surahs.length}<li class="none">No surah matches “{surahQuery}”.</li>{/if}
				</ul>
				<div class="agent-states">
					<span class="agent on"><span class="led"></span>Agent ready</span>
					<span class="agent"><span class="led"></span>No agent connected</span>
				</div>
			</div>
			<div class="page-col">
				<MushafPage page={597} width={360} {selection} {hover} ondown={down} onenter={(s, a) => (hover = `${s}:${a}`)} onleave={() => (hover = '')} />
				<p class="hint" class:active={awaitingEnd}>{hint}</p>
			</div>
			<div class="card-col">
				<div class="sel-card">
					<div class="sel-title"><span class="glyph">{pad3(selection?.surah ?? 94)}</span><div><b>Ash-Sharh</b><span>Ayahs {selection?.from}–{selection?.to}</span></div></div>
					<button class="primary start">Start</button>
					<p class="small">The app makes the recitation and screens; the agent picks and checks the photos and the look.</p>
				</div>
			</div>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Photos</h2>
			<p>Library photos come first, least used first. Click to pick up to six; the cross hides a photo for good.</p>
		</div>
		<div class="demo">
			<div class="photos">
				{#each photos.filter((p) => !hidden.includes(p.id)) as p (p.id)}
					<div class="tile" class:sel={selected.includes(p.id)}>
						<button class="pick" onclick={() => togglePhoto(p.id)} aria-pressed={selected.includes(p.id)} title={p.description}>
							<img src={p.url} alt={p.description} loading="lazy" />
							{#if selected.includes(p.id)}<span class="badge-n">{selected.indexOf(p.id) + 1}</span>{/if}
							<span class="cap">{p.description}</span>
						</button>
						<button class="hide" onclick={() => (hidden = [...hidden, p.id])} aria-label="Hide this photo">
							<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
						</button>
					</div>
				{/each}
				<div class="tile ghost" aria-hidden="true"></div>
				<div class="tile ghost" aria-hidden="true"></div>
			</div>
			<p class="small">{photos.length ? `${photos.length} photos in the library for these moods. The last two tiles show loading.` : 'The library is empty: photos appear here once reels use them.'}{hidden.length ? ' Reload to bring hidden ones back (here only).' : ''}</p>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Start and the agent</h2>
			<p>What the side panel shows after Start: each step, then the agent's own messages, then its summary.</p>
		</div>
		<div class="demo progress">
			<ol class="steps">
				{#each STEPS as s, i (s)}<li class={stepClass(i)}><span class="dot"></span>{s}</li>{/each}
			</ol>
			<ul class="log" aria-live="polite">
				{#each LOG.slice(0, step >= 3 ? LOG.length : 0) as line (line)}<li>{line}</li>{/each}
				{#if step < 3}<li class="wait">Waiting for the agent to pick up the reel</li>{/if}
			</ul>
			<div class="row">
				<button onclick={() => ((step = (step + 1) % 5), (stepFailed = false))}>Next step</button>
				<button class="ghost" onclick={() => (stepFailed = !stepFailed)}>{stepFailed ? 'Clear the failure' : 'Show a failure'}</button>
			</div>
			<div class="bar" aria-label="Export progress"><span style="transform: scaleX({exportPct / 100})"></span></div>
		</div>
	</section>

	<section class="spec">
		<div class="label">
			<h2>Messages</h2>
			<p>Each says what happened and what to do next.</p>
		</div>
		<div class="demo">
			<div class="banner ok">Exported in 42 seconds. <a href="/">Open the video</a></div>
			<div class="banner warn">The reel lasts 77 seconds. Reels work best between 15 and 30.</div>
			<div class="banner error">Export failed: the renderer did not answer in time. Export again; if it fails twice, restart the app.</div>
			<div class="summary"><b>The agent's choices</b><p>Four storm photos from the library, cinematic one-word look in Scheherazade at 7%, a darker grade and a light vignette so the text stays readable over the bright sky.</p></div>
		</div>
	</section>
</div>

<style>
	:global(body) {
		background: var(--bg);
		color: var(--text);
	}
	.page {
		max-width: 1240px;
		margin: 0 auto;
		padding: 0 28px 80px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		padding: 28px 0 22px;
		border-bottom: 1px solid var(--line);
	}
	h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 560;
		letter-spacing: -0.01em;
	}
	.title p {
		margin: 6px 0 0;
		color: var(--muted);
		max-width: 60ch;
	}
	.switches {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.seg {
		display: inline-flex;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--panel);
	}
	.seg button {
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		padding: 5px 14px;
	}
	.seg button.on {
		background: var(--text);
		color: var(--bg);
	}
	.pigments {
		display: inline-flex;
		gap: 4px;
	}
	.pigment {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		border-radius: 999px;
		background: var(--panel);
		color: var(--muted);
	}
	.pigment .dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
	}
	.pigment.lapis .dot {
		background: #2443b5;
	}
	.pigment.malachite .dot {
		background: #146c52;
	}
	.pigment.carnelian .dot {
		background: #a8341f;
	}
	.pigment.on {
		color: var(--text);
		border-color: var(--text);
	}
	.back {
		color: var(--accent);
		font-weight: 500;
		text-decoration: none;
		padding: 7px 4px;
	}
	.back:hover {
		text-decoration: underline;
	}

	/* ───── hero: the reel ───── */
	.hero {
		display: grid;
		grid-template-columns: 300px minmax(0, 1fr);
		grid-template-areas: 'stage about' 'transport transport' 'note note';
		gap: 22px 36px;
		padding: 32px 0 36px;
		border-bottom: 1px solid var(--line);
	}
	.stage {
		grid-area: stage;
	}
	.frame {
		height: 520px;
		border-radius: var(--r-panel);
		overflow: hidden;
		background: #000;
		box-shadow: var(--shadow);
	}
	.frame.empty {
		display: grid;
		place-items: center;
		padding: 24px;
		text-align: center;
		color: #c9cdd8;
	}
	.about {
		grid-area: about;
		display: grid;
		align-content: start;
		gap: 18px;
		max-width: 640px;
	}
	.about h2 {
		margin: 0;
		font-size: 44px;
		font-weight: 300;
		letter-spacing: -0.02em;
		color: var(--accent);
	}
	.lede {
		margin: 0;
		font-size: 16px;
		line-height: 1.55;
		color: var(--text);
	}
	.palette {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px 18px;
		margin: 0;
	}
	.palette dt {
		display: flex;
		align-items: center;
		gap: 9px;
		font-weight: 520;
	}
	.palette dt span {
		width: 22px;
		height: 22px;
		border-radius: 6px;
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.palette dd {
		margin: 2px 0 0 31px;
		color: var(--muted);
		font-size: 12.5px;
	}
	.type {
		display: grid;
		gap: 4px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
	.type p {
		margin: 0;
	}
	.type-big {
		font-size: 21px;
		font-weight: 450;
	}
	.type-ar {
		font-size: 24px;
		font-weight: 400;
		direction: rtl;
		text-align: left;
		color: var(--muted);
		min-height: 1.3em;
	}
	.type-small {
		color: var(--muted);
	}
	.transport {
		grid-area: transport;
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
		font-variant-numeric: tabular-nums;
		min-width: 132px;
		font-weight: 500;
	}
	.of {
		color: var(--faint);
		font-weight: 400;
	}
	.tl {
		min-width: 0;
	}
	.note {
		grid-area: note;
		margin: -8px 0 0;
		color: var(--muted);
	}

	/* ───── spec rows ───── */
	.spec {
		display: grid;
		grid-template-columns: 240px minmax(0, 1fr);
		gap: 36px;
		padding: 30px 0;
		border-bottom: 1px solid var(--line);
	}
	.label h2 {
		margin: 0 0 6px;
		font-size: 16px;
		font-weight: 560;
	}
	.label p {
		margin: 0;
		color: var(--muted);
		line-height: 1.5;
	}
	.demo {
		display: grid;
		gap: 14px;
		min-width: 0;
		align-content: start;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.danger {
		color: var(--danger);
		border-color: var(--line);
		background: var(--panel);
	}
	.danger:hover:not(:disabled) {
		border-color: var(--danger);
		background: var(--err-bg);
	}
	.busy {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-variant-numeric: tabular-nums;
	}
	.spin {
		width: 13px;
		height: 13px;
		border-radius: 50%;
		border: 2px solid color-mix(in srgb, currentColor 35%, transparent);
		border-top-color: currentColor;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.icon {
		width: 34px;
		height: 34px;
		padding: 0;
		display: grid;
		place-items: center;
		background: var(--panel);
	}
	.save {
		color: var(--faint);
		margin-left: 8px;
	}
	.save.busy {
		color: var(--muted);
	}
	.save.bad {
		color: var(--danger);
	}

	.fields {
		max-width: 560px;
		gap: 8px;
		padding: 14px 16px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: var(--r-panel);
	}
	.fields input:not([type]),
	.fields select {
		min-width: 0;
		width: 100%;
	}
	.steppers {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.to {
		color: var(--faint);
	}
	.stepper {
		display: grid;
		grid-template-columns: 30px 40px 30px;
		align-items: center;
		border: 1px solid var(--line);
		border-radius: var(--r-control);
		overflow: hidden;
		background: var(--panel);
	}
	.stepper button {
		height: 30px;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		font-size: 15px;
	}
	.stepper b {
		text-align: center;
		font-weight: 560;
		font-variant-numeric: tabular-nums;
	}
	.meter-wrap {
		display: grid;
		gap: 4px;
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
		background: color-mix(in srgb, var(--ok) 25%, transparent);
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
	.value {
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.verdict {
		margin: 0;
		color: var(--ok);
	}
	.verdict.warn {
		color: var(--warn);
	}

	.tabs {
		display: flex;
		gap: 2px;
		border-bottom: 1px solid var(--line);
	}
	.tabs button {
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--muted);
		padding: 8px 12px;
		box-shadow: inset 0 -2px 0 transparent;
	}
	.tabs button:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	.tabs button.active {
		color: var(--text);
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	.looks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 8px;
	}
	.look {
		display: grid;
		gap: 4px;
		padding: 12px 8px 9px;
		background: var(--panel);
		text-align: center;
	}
	.look .sample {
		font-size: 26px;
		line-height: 1.5;
	}
	.look .name {
		color: var(--muted);
		font-size: 12px;
	}
	.look.on {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.look.on .name {
		color: var(--accent);
	}

	.hl-grid {
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
	}
	.hl {
		display: grid;
		gap: 6px;
	}
	.hl-words {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0 0.3em;
		min-height: 96px;
		align-content: center;
		padding: 14px 10px;
		border-radius: var(--r-panel);
		background: #0f1115;
		font-size: 20px;
		line-height: 1.7;
		overflow: hidden;
	}
	.hl-words span {
		display: inline-block;
	}
	.hl .name {
		color: var(--muted);
		font-size: 12px;
		text-align: center;
	}
	.hl.on .name {
		color: var(--accent);
		font-weight: 520;
	}

	.fonts {
		gap: 6px;
	}
	.font-row {
		display: grid;
		grid-template-columns: 180px minmax(0, 1fr);
		align-items: center;
		gap: 14px;
		padding: 8px 14px;
		background: var(--panel);
		text-align: left;
	}
	.font-row.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.font-row.on .fname {
		color: var(--accent);
	}
	.fname {
		display: grid;
		color: var(--muted);
	}
	.fname em {
		font-style: normal;
		font-size: 11.5px;
		color: var(--warn);
	}
	.fsample {
		font-size: 26px;
		line-height: 1.7;
		text-align: right;
		white-space: nowrap;
		overflow: hidden;
	}

	.mushaf {
		grid-template-columns: 250px auto minmax(0, 1fr);
		align-items: start;
		gap: 22px;
	}
	.surah-col {
		display: grid;
		gap: 8px;
	}
	.surahs {
		list-style: none;
		margin: 0;
		padding: 4px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: var(--r-panel);
	}
	.surahs li button {
		all: unset;
		box-sizing: border-box;
		width: 100%;
		display: grid;
		grid-template-columns: 26px minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		border-radius: var(--r-control);
		cursor: pointer;
	}
	.surahs li button:hover {
		background: var(--hover);
	}
	.surahs li button.here {
		background: var(--accent-soft);
	}
	.surahs li button.picked .en {
		color: var(--accent);
	}
	.surahs .num {
		color: var(--faint);
		font-variant-numeric: tabular-nums;
		text-align: right;
		font-size: 12px;
	}
	.surahs .en {
		display: grid;
		font-weight: 520;
	}
	.surahs small {
		font-weight: 380;
		color: var(--faint);
		font-size: 11.5px;
	}
	.surahs .ar {
		font-size: 16px;
		color: var(--muted);
	}
	.none {
		padding: 10px;
		color: var(--faint);
	}
	.agent-states {
		display: grid;
		gap: 6px;
		justify-items: start;
		padding-top: 6px;
	}
	.agent {
		display: inline-flex;
		align-items: center;
		gap: 8px;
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
	.page-col {
		display: grid;
		gap: 10px;
		justify-items: center;
	}
	.hint {
		margin: 0;
		color: var(--muted);
		text-align: center;
		max-width: 400px;
	}
	.hint.active {
		color: var(--accent);
		font-weight: 520;
	}
	.sel-card {
		display: grid;
		gap: 14px;
		padding: 16px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: var(--r-panel);
	}
	.sel-title {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.sel-title div {
		display: grid;
	}
	.sel-title span:not(.glyph) {
		color: var(--muted);
	}
	.glyph {
		font-family: 'qpc-surahs';
		font-size: 38px;
		line-height: 1;
		color: var(--accent);
	}
	.start {
		padding: 11px;
		font-size: 15px;
	}
	.small {
		margin: 0;
		color: var(--muted);
		font-size: 12.5px;
		line-height: 1.5;
	}

	.photos {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
		gap: 8px;
	}
	.tile {
		position: relative;
		aspect-ratio: 9 / 16;
		border-radius: 8px;
		overflow: hidden;
		background: var(--panel-2);
	}
	.tile.ghost {
		background: linear-gradient(100deg, var(--panel-2) 30%, var(--hover) 50%, var(--panel-2) 70%) 0 0 / 300% 100%;
		animation: shimmer 1.4s linear infinite;
	}
	@keyframes shimmer {
		to {
			background-position: -150% 0;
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
	.tile:hover .pick img {
		transform: scale(1.03);
	}
	.tile.sel {
		box-shadow:
			0 0 0 2px var(--bg),
			0 0 0 4px var(--accent);
	}
	.badge-n {
		position: absolute;
		top: 7px;
		left: 7px;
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
	.cap {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		padding: 18px 8px 7px;
		font-size: 11px;
		line-height: 1.35;
		color: #fff;
		background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
		opacity: 0;
		transition: opacity 150ms var(--ease);
	}
	.tile:hover .cap,
	.pick:focus-visible .cap {
		opacity: 1;
	}
	.hide {
		position: absolute;
		top: 6px;
		right: 6px;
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
	.tile:hover .hide,
	.hide:focus-visible {
		opacity: 1;
	}

	.progress {
		max-width: 520px;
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
	.steps .dot {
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
	}
	.log li {
		animation: arrive 260ms var(--ease) both;
	}
	.log li:last-child {
		color: var(--text);
	}
	.log .wait {
		list-style: none;
		margin-left: -16px;
		font-style: italic;
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	.bar {
		height: 4px;
		border-radius: 2px;
		background: var(--panel-2);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
		transform-origin: left;
	}

	.banner {
		padding: 10px 14px;
		border-radius: var(--r-panel);
		border: 1px solid var(--line);
		line-height: 1.45;
	}
	.banner.ok {
		background: var(--ok-bg);
		border-color: var(--ok-line);
	}
	.banner.ok a {
		color: var(--ok);
		font-weight: 520;
	}
	.banner.warn {
		background: var(--warn-bg);
		border-color: var(--warn-line);
	}
	.banner.error {
		background: var(--err-bg);
		border-color: var(--err-line);
		color: var(--danger);
	}
	.summary {
		padding: 14px 16px;
		border: 1px solid var(--line);
		background: var(--panel);
		border-radius: var(--r-panel);
	}
	.summary b {
		color: var(--accent);
		font-weight: 560;
	}
	.summary p {
		margin: 6px 0 0;
		line-height: 1.55;
		max-width: 70ch;
	}

	@media (max-width: 980px) {
		.hero {
			grid-template-columns: 1fr;
			grid-template-areas: 'stage' 'about' 'transport' 'note';
		}
		.frame {
			height: 480px;
			max-width: 270px;
		}
		.spec {
			grid-template-columns: 1fr;
			gap: 14px;
		}
		.mushaf {
			grid-template-columns: 1fr;
		}
	}
</style>
