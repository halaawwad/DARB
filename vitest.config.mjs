import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Same "@/..." imports the app uses, pointing at src/
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    // Only the app's TypeScript tests. Server tests run in Docker; tests/login.test.cjs runs with node --test.
    include: ['tests/authSession.test.ts'],
  },
});