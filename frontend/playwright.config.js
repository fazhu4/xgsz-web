import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// The isolated test server and its Playwright workers share one initialization token.
process.env.XGSZ_AUTH_SETUPTOKEN ||= randomUUID();

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:18080', channel: 'msedge', headless: true },
  webServer: { command: 'node scripts/test-server.mjs', url: 'http://127.0.0.1:18080/api/health', reuseExistingServer: false, timeout:60000 },
});
