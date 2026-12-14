import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'node:path';

// E2E_EMAIL / E2E_PASSWORD for the smoke test. The file is gitignored.
// Existing shell variables win, so a verification run can set them itself.
dotenv.config({ path: path.resolve(__dirname, '.env.test'), quiet: true });

/**
 * Developer smoke uses http://localhost:4200 and lets Playwright start
 * `npm run start`. Verification sets PLAYWRIGHT_BASE_URL to the isolated UI
 * (http://localhost:14200) and PLAYWRIGHT_SKIP_WEBSERVER=1 so this config does
 * not start a second dev server or attach to port 8000.
 */
const baseURL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:4200';
const skipWebServer = process.env['PLAYWRIGHT_SKIP_WEBSERVER'] === '1' || baseURL !== 'http://localhost:4200';
const keepEvidence = skipWebServer || Boolean(process.env['PLAYWRIGHT_EVIDENCE_DIR']);

export default defineConfig({
  testDir: './e2e',
  outputDir: process.env['PLAYWRIGHT_OUTPUT_DIR'] ?? 'test-results',
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    screenshot: keepEvidence ? 'on' : 'only-on-failure',
    trace: keepEvidence ? 'on' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(keepEvidence ? { viewport: { width: 1280, height: 800 } } : {}),
      },
    },
  ],
  ...(skipWebServer
    ? {}
    : {
        webServer: {
          command: 'npm run start',
          url: baseURL,
          reuseExistingServer: !process.env['CI'],
          // The first ng serve compile is slow.
          timeout: 180_000,
        },
      }),
});
