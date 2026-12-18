import { defineConfig } from 'vitest/config';

// The tests run the command as a user would, on the built threepipe: `npm run build` in the repo root first.
export default defineConfig({
  test: { include: ['tests/**/*.test.mjs'], testTimeout: 60000, hookTimeout: 60000 },
});
