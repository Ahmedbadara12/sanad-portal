import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: process.env['CYPRESS_BASE_URL'] ?? 'http://127.0.0.1:4300',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    video: false,
    retries: { runMode: 1, openMode: 0 },
    defaultCommandTimeout: 15000,
    env: {
      requesterEmail: 'ahmed@sanad.demo',
      officerEmail: 'sara@sanad.demo',
      password: 'Sanad!2026',
    },
  },
});
