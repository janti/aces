import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@aces/game-core': fileURLToPath(new URL('../game-core/src/index.ts', import.meta.url)),
      '@aces/game-data': fileURLToPath(new URL('../game-data/src/index.ts', import.meta.url)),
      '@aces/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
