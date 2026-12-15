<script>
	/** @type {{ label: string; checked: boolean }} */
	let { label, checked = $bindable() } = $props();
	const id = `t-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div class="field">
	<label for={id}>{label}</label>
	<span></span>
	<input {id} type="checkbox" bind:checked />
</div>

<style>
	input {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
	}
</style>
