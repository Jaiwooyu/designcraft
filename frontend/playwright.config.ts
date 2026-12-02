import { defineConfig } from '@playwright/test';

// Node-side API client contract tests; interactive UI QA uses the local browser.
export default defineConfig({
  testDir: './tests',
  testIgnore: '**/ui/**',
  outputDir: '../tmp/frontend-tests',
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
});
