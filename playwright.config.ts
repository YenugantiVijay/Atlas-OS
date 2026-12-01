import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
const e2ePort = Number(process.env.PLAYWRIGHT_PORT || 5174);
const e2eBaseURL = `http://127.0.0.1:${e2ePort}`;
const peoplePort = Number(process.env.PLAYWRIGHT_PEOPLE_PORT || e2ePort + 100);
const peopleBaseURL = `http://127.0.0.1:${peoplePort}`;

export const workspaceWebServer = {
  command: `npx vite --host 127.0.0.1 --port ${e2ePort} --strictPort`,
  url: e2eBaseURL,
  reuseExistingServer: !isCI,
  timeout: 60_000,
};

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/admin-dashboard.spec.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : 2,
  timeout: 30_000,
  globalTimeout: 240_000,
  globalTeardown: './e2e/global-teardown.ts',
  reporter: [
    [isCI ? 'dot' : 'list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: e2eBaseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: ['**/admin-dashboard.spec.ts', '**/people-payroll.spec.ts', '**/account.spec.ts'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-account',
      testMatch: '**/account.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: peopleBaseURL },
    },
    {
      name: 'chromium-payroll',
      testMatch: '**/people-payroll.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: peopleBaseURL },
    },
  ],
  webServer: [
    workspaceWebServer,
    {
      ...workspaceWebServer,
      command: `npx vite --config e2e/fixtures/people-vite.config.ts --host 127.0.0.1 --port ${peoplePort} --strictPort`,
      url: peopleBaseURL,
      // The payroll browser tests use the real client with intercepted synthetic RPCs.
      // Do not require a live Supabase project or change the ordinary workspace tests.
      env: {
        VITE_SUPABASE_URL: 'https://atlas-people-tests.invalid',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_people_browser_tests',
        VITE_SUPABASE_ANON_KEY: '',
        VITE_PEOPLE_APP_URL: 'https://people.example.test/',
      },
    },
  ],
});
