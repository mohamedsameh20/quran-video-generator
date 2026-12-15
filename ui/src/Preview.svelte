<script>
	// Live preview: the same renderer as the export, scaled down to fit.
	import { onDestroy, onMount } from 'svelte';
	import { createRenderer } from '../../shared/renderer.js';
	import { mediaUrl } from './api.js';

	/** @type {{ reel: Record<string, any>; projectId: string; t: number }} */
	let { reel, projectId, t } = $props();

	/** @type {HTMLDivElement} */
	let box;
	/** @type {HTMLDivElement} */
	let host;
	/** @type {ReturnType<typeof createRenderer> | null} */
	let renderer = null;
	let scale = $state(0.3);
	let version = 0;
	let ready = $state(false);

	onMount(() => {
		renderer = createRenderer(host, {
			mediaUrl: (src) => mediaUrl(projectId, src),
			fontBase: '/assets/fonts/'
		});
		const observer = new ResizeObserver(fit);
		observer.observe(box);
		return () => observer.disconnect();
	});

	onDestroy(() => renderer?.destroy());

	function fit() {
		if (!box || !reel) return;
		const { width, height } = reel.format;
		scale = Math.min(box.clientWidth / width, box.clientHeight / height);
	}

	// Rebuild after any edit; only the latest edit draws (setReel waits for fonts/images).
	$effect(() => {
		const snapshot = reel;
		if (!renderer || !snapshot) return;
		const mine = ++version;
		renderer.setReel(snapshot).then(() => {
			if (mine !== version) return;
			ready = true;
			fit();
			renderer?.renderAt(t);
		});
	});

	$effect(() => {
		const time = t;
		if (ready) renderer?.renderAt(time);
	});
</script>

<div class="box" bind:this={box}>
	<div
		class="frame"
		style:width="{(reel?.format.width ?? 1080) * scale}px"
		style:height="{(reel?.format.height ?? 1920) * scale}px"
	>
		<div class="host" bind:this={host} style:transform="scale({scale})"></div>
	</div>
</div>

<style>
	.box {
		position: relative;
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		overflow: hidden;
	}
	.frame {
		position: relative;
		overflow: hidden;
		border-radius: 10px;
		box-shadow: 0 0 0 1px var(--line), 0 20px 60px rgba(0, 0, 0, 0.5);
	}
	.host {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
	}
</style>
