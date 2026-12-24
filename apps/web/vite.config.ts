import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiAddress = process.env.API_ADDRESS ?? 'http://localhost:8788';
const proxy = Object.fromEntries(
	['/api', '/oauth', '/.well-known', '/mcp', '/icons', '/fonts'].map((path) => [path, apiAddress]),
);

export default defineConfig({
	plugins: [react()],
	server: { port: 5174, strictPort: true, proxy },
	preview: { port: 5174, strictPort: true, proxy },
	build: {
		// What is left in the first file is mostly the shape list, which nearly every visit needs.
		chunkSizeWarningLimit: 1_000,
		rolldownOptions: {
			// Our packages only declare things, so drawing code the first pages never call can wait.
			treeshake: { moduleSideEffects: (id) => !/\/packages\/[^/]+\/src\//.test(id) },
		},
	},
});
