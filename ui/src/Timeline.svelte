<script>
	// Scrubber: screens (text) and background shots on two rows, playhead, click/drag to seek.
	/** @type {{ reel: Record<string, any>; t: number; onseek: (t: number) => void }} */
	let { reel, t, onseek } = $props();

	/** @type {HTMLDivElement} */
	let track;
	let dragging = false;

	const pct = (/** @type {number} */ ms) => `${(ms / Math.max(1, reel.durationMs)) * 100}%`;

	/** @param {PointerEvent} e */
	function seekFrom(e) {
		const rect = track.getBoundingClientRect();
		const k = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
		onseek(k * reel.durationMs);
	}

	/** @param {KeyboardEvent} e */
	function onkey(e) {
		const step = e.shiftKey ? 1000 : 100;
		if (e.key === 'ArrowLeft') onseek(Math.max(0, t - step));
		else if (e.key === 'ArrowRight') onseek(Math.min(reel.durationMs, t + step));
		else return;
		e.preventDefault();
	}
</script>

<div
	class="track"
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
			<div class="block" style:left={pct(screen.startMs)} style:width={pct(screen.endMs - screen.startMs)}>
				<span dir="rtl">{screen.words.map((/** @type {any} */ w) => w.text).join(' ')}</span>
			</div>
		{/each}
	</div>
	<div class="row shots">
		{#each reel.backgrounds as bg, i (i)}
			<div class="block shot" style:left={pct(bg.startMs)} style:width={pct(bg.endMs - bg.startMs)}>
				<span>{bg.motion}</span>
			</div>
		{/each}
	</div>
	<div class="playhead" style:left={pct(t)}></div>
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
		border-radius: 6px;
	}
	.row {
		position: relative;
		height: 26px;
	}
	.shots {
		height: 16px;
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
		border-radius: 4px;
		color: var(--muted);
		white-space: nowrap;
	}
	.screens .block span {
		font-family: 'QC Scheherazade', serif;
		font-size: 15px;
		color: var(--text);
	}
	.shot {
		font-size: 10px;
		color: var(--faint);
		background: #18191c;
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
