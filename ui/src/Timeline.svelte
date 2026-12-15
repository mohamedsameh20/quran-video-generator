<script>
	// Scrubber: screens (text) and background shots on two rows, playhead, click/drag to seek.
	// RTL, like the Arabic it shows: the first screen sits at the right and time runs right to left.
	/** @type {{ reel: Record<string, any>; t: number; onseek: (t: number) => void }} */
	let { reel, t, onseek } = $props();

	/** @type {HTMLDivElement} */
	let track;
	let dragging = false;

	const MOTION_NAMES = /** @type {Record<string, string>} */ ({ none: 'still' });

	const pct = (/** @type {number} */ ms) => `${(ms / Math.max(1, reel.durationMs)) * 100}%`;

	/** @param {PointerEvent} e */
	function seekFrom(e) {
		// RTL timeline (the text is Arabic): time 0 is at the right edge, so measure from there.
		const rect = track.getBoundingClientRect();
		const k = Math.min(1, Math.max(0, (rect.right - e.clientX) / rect.width));
		onseek(k * reel.durationMs);
	}

	/** @param {KeyboardEvent} e */
	function onkey(e) {
		// On an RTL timeline, ArrowLeft moves forward in time (towards the left) and ArrowRight back.
		const step = e.shiftKey ? 1000 : 100;
		if (e.key === 'ArrowLeft') onseek(Math.min(reel.durationMs, t + step));
		else if (e.key === 'ArrowRight') onseek(Math.max(0, t - step));
		else return;
		e.preventDefault();
	}
</script>

<div
	class="track"
	dir="rtl"
	bind:this={track}
	role="slider"
	tabindex="0"
	aria-label="Time"
	aria-valuemin={0}
	aria-valuemax={reel.durationMs}
	aria-valuenow={Math.round(t)}
	onkeydown={onkey}
	onpointerdown={(e) => {
		dragging = true;
		track.setPointerCapture(e.pointerId);
		seekFrom(e);
	}}
	onpointermove={(e) => dragging && seekFrom(e)}
	onpointerup={() => (dragging = false)}
>
	<div class="row screens">
		{#each reel.screens as screen, i (i)}
			<div class="block" class:now={t >= screen.startMs && t < screen.endMs} style:right={pct(screen.startMs)} style:width={pct(screen.endMs - screen.startMs)}>
				<span dir="rtl">{screen.words.map((/** @type {any} */ w) => w.text).join(' ')}</span>
			</div>
		{/each}
	</div>
	<div class="row shots">
		{#each reel.backgrounds as bg, i (i)}
			<div class="block shot" class:now={t >= bg.startMs && t < bg.endMs} style:right={pct(bg.startMs)} style:width={pct(bg.endMs - bg.startMs)}>
				<span>{MOTION_NAMES[bg.motion] ?? bg.motion.replace('-', ' ')}</span>
			</div>
		{/each}
	</div>
	<div class="playhead" style:right={pct(t)}></div>
</div>

<style>
	.track {
		position: relative;
		display: grid;
		gap: 4px;
		padding: 6px 0;
		cursor: pointer;
		user-select: none;
		touch-action: none;
		border-radius: var(--r-control);
	}
	.track:focus-visible {
		outline-offset: 0;
	}
	.row {
		position: relative;
		height: 30px;
	}
	.shots {
		height: 18px;
	}
	.block {
		position: absolute;
		top: 0;
		bottom: 0;
		padding: 0 6px;
		display: flex;
		align-items: center;
		overflow: hidden;
		background: var(--panel-2);
		border: 1px solid var(--line);
		border-radius: var(--r-control);
		color: var(--muted);
		white-space: nowrap;
		transition:
			background-color 120ms var(--ease),
			border-color 120ms var(--ease);
	}
	.block.now {
		background: var(--accent-soft);
		border-color: color-mix(in srgb, var(--accent) 45%, transparent);
	}
	.screens .block span {
		font-family: 'QC Scheherazade', serif;
		font-size: 16px;
		color: var(--text);
	}
	.shot {
		font-size: 11px;
		color: var(--faint);
	}
	.playhead {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		margin-left: -1px;
		background: var(--accent);
		border-radius: 1px;
		pointer-events: none;
	}
</style>
