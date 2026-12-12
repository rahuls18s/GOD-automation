import { defineConfig } from '@playwright/test';

// Only unit tests live here; the LinkedIn automation runs from the web interface.
export default defineConfig({
  testDir: './tests',
  reporter: 'list',
});
