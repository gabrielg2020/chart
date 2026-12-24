import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: { name: 'simulation', include: ['**/*.test.ts'], testTimeout: 600_000 },
});
