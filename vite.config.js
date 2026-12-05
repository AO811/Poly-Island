import { defineConfig } from 'vite';

export default defineConfig({
  // Unit tests only; the browser tests in e2e/ run with Playwright.
  test: { include: ['test/**/*.test.js'] },
  build: {
    // three.js alone is ~620 kB (154 kB gzipped); the game itself is under 100 kB.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // three.js in its own file: it changes far less often than the game, so returning
        // players keep it cached across deploys.
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
});
