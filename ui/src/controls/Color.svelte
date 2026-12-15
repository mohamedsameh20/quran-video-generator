<script>
	/** @type {{ label: string; value: string }} */
	let { label, value = $bindable() } = $props();
	const id = `c-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div class="field">
	<label for={id}>{label}</label>
	<input
		class="hex mono"
		value={value}
		onchange={(e) => {
			const v = /** @type {HTMLInputElement} */ (e.currentTarget).value.trim();
			if (/^#[0-9a-f]{6}$/i.test(v)) value = v;
		}}
		aria-label="{label} hex"
	/>
	<input {id} type="color" bind:value />
</div>

<style>
	.hex {
		width: 92px;
	}
</style>
