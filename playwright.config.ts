import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 15000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 420, height: 660 },
    actionTimeout: 5000,
  },
  webServer: {
    command: 'npm run dev -- --port 1420',
    port: 1420,
    reuseExistingServer: true,
    timeout: 15000,
  },
});
