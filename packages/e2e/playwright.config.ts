import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Leave BASE_URL unset or empty to start and test the local stack, or point it at one that is
 * already running, here or on AWS.
 */
const runningUrl = process.env.BASE_URL || undefined;
const root = fileURLToPath(new URL('../..', import.meta.url));
const server = {
  cwd: root,
  // Whatever already uses the ports could be another copy of this code.
  reuseExistingServer: false,
  // Vite only removes its lock file if it is asked to stop. Otherwise the next run can trip over it.
  gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 } as const,
};

export default defineConfig({
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The page itself allows ten seconds for a backend that has to wake up.
  expect: { timeout: 12_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: runningUrl ?? 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'smoke', testDir: 'smoke' },
    { name: 'e2e', testDir: 'tests' },
    { name: 'party', testDir: 'party' },
  ],
  ...(runningUrl
    ? {}
    : {
        webServer: [
          {
            ...server,
            command: 'npm run dev:backend',
            url: 'http://localhost:3001/health',
          },
          {
            ...server,
            command: 'npm run dev:web',
            url: 'http://localhost:5173',
          },
        ],
      }),
});
