<script>
	import { onMount } from 'svelte';
	import { DEFAULT_RECITER, LOOKS } from '../../shared/reel.js';
	import { api } from './api.js';

	/** @type {{ oncreated: (id: string) => void; onclose: () => void }} */
	let { oncreated, onclose } = $props();

	let surah = $state(1);
	let from = $state(1);
	let to = $state(4);
	let reciter = $state(DEFAULT_RECITER);
	let look = $state('pop');
	let backgrounds = $state('');
	/** @type {Record<string, string>} */
	let reciters = $state({});
	let status = $state('');
	let busy = $state(false);
	/** @type {HTMLDialogElement} */
	let dialog;

	onMount(async () => {
		dialog.showModal();
		reciters = (await api.meta()).reciters;
	});

	async function submit(/** @type {SubmitEvent} */ e) {
		e.preventDefault();
		busy = true;
		status = 'Fetching recitation and word timings…';
		try {
			const { job } = await api.create({
				surah: Number(surah),
				from: Number(from),
				to: Number(to),
				reciter,
				look,
				backgrounds: backgrounds.split('\n').map((s) => s.trim()).filter(Boolean)
			});
			let current = job;
			while (['queued', 'running'].includes(current.status)) current = (await api.job(current.id, 5)).job;
			if (current.status !== 'done') throw new Error(current.error ?? current.status);
			oncreated(current.result.id);
		} catch (err) {
			status = String(/** @type {Error} */ (err).message);
			busy = false;
		}
	}
</script>

<dialog bind:this={dialog} onclose={onclose}>
	<form onsubmit={submit}>
		<h2>New reel</h2>
		<div class="row3">
			<label>Surah <input type="number" min="1" max="114" bind:value={surah} required /></label>
			<label>From ayah <input type="number" min="1" bind:value={from} required /></label>
			<label>To ayah <input type="number" min="1" bind:value={to} required /></label>
		</div>
		<label>
			Reciter
			<select bind:value={reciter}>
				{#each Object.entries(reciters) as [key, name] (key)}
					<option value={key}>{name} ({key})</option>
				{/each}
			</select>
		</label>
		<label>
			Look
			<select bind:value={look}>
				{#each Object.entries(LOOKS) as [key, l] (key)}<option value={key}>{l.label}</option>{/each}
			</select>
		</label>
		<label>
			Background images (one path or URL per line; nature only, no people)
			<textarea rows="4" bind:value={backgrounds} placeholder="/path/to/forest.jpg"></textarea>
		</label>
		<p class="hint">Aim for 15–30 s: two to four short ayahs. Images can also be added later in the Picture tab.</p>
		{#if status}<p class="status">{status}</p>{/if}
		<div class="actions">
			<button type="button" onclick={() => dialog.close()} disabled={busy}>Cancel</button>
			<button class="primary" type="submit" disabled={busy}>{busy ? 'Building…' : 'Build reel'}</button>
		</div>
	</form>
</dialog>

<style>
	dialog {
		width: min(520px, 92vw);
		padding: 0;
		color: var(--text);
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	dialog::backdrop {
		background: rgba(0, 0, 0, 0.6);
	}
	form {
		display: grid;
		gap: 12px;
		padding: 20px;
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	label {
		display: grid;
		gap: 4px;
		color: var(--muted);
	}
	.row3 {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	.status {
		margin: 0;
		color: var(--accent);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
