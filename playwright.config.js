import { defineConfig } from '@playwright/test';

// A browser smoke test against the production build: `npm run build`, then `npm run e2e`.
// Locally you can use an installed browser instead of downloading one: PW_CHANNEL=msedge npm run e2e
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:4173',
    channel: process.env.PW_CHANNEL || undefined,
    viewport: { width: 1280, height: 800 },
    // Software WebGL, so it runs on machines (and CI runners) without a GPU.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
