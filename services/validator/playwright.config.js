// Regression suite: every lab's reference exploit must execute on the
// vulnerable build and must be neutralised on the secure build.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,            // the application holds one lab state at a time
  retries: 0,
  timeout: 120_000,
  reporter: [
    ['list'],
    ['json', { outputFile: process.env.REPORT_DIR ? `${process.env.REPORT_DIR}/results.json` : 'reports/results.json' }],
    ['html', { open: 'never', outputFolder: process.env.REPORT_DIR ? `${process.env.REPORT_DIR}/html` : 'reports/html' }]
  ],
  use: {
    headless: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined }
  }
});
