import { defineConfig } from '@playwright/test';
import base, { workspaceWebServer } from './playwright.config';

// Private-console tests mock every API response and never need real credentials.
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: '**/admin-dashboard.spec.ts',
  projects: [{ name: 'chromium', use: base.projects?.[0]?.use }],
  webServer: {
    ...workspaceWebServer,
    env: {
      VITE_SUPABASE_URL: 'https://atlas-owner-tests.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_owner_browser_tests',
      VITE_SUPABASE_ANON_KEY: '',
    },
  },
});
