import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = resolve(import.meta.dirname, 'ui');

export default defineConfig({
	root,
	plugins: [svelte()],
	server: { fs: { allow: [import.meta.dirname] } },
	build: {
		outDir: resolve(import.meta.dirname, 'dist'),
		emptyOutDir: true,
		rolldownOptions: {
			input: {
				editor: resolve(root, 'index.html'),
				render: resolve(root, 'render.html'),
				design: resolve(root, 'design.html')
			}
		}
	},
	test: { root: import.meta.dirname, include: ['tests/**/*.test.{ts,js,mjs}'] }
});
