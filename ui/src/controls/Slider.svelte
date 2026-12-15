<script>
	/** @type {{ label: string; value: number; min: number; max: number; step?: number; unit?: string; digits?: number }} */
	let { label, value = $bindable(), min, max, step = 1, unit = '', digits = 0 } = $props();
	const id = `s-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div class="field">
	<label for={id}>{label}</label>
	<input {id} type="range" {min} {max} {step} bind:value />
	<span class="value mono">{Number(value ?? 0).toFixed(digits)}{unit}</span>
</div>

<style>
	.value {
		min-width: 48px;
		text-align: right;
		color: var(--text);
	}
</style>
