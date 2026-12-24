import { defineConfig } from 'cf/config';

// Static files only. There is no Worker script, so there is nothing to run and no database.
export default defineConfig({
  worker: {
    name: 'vrammed',
    compatibilityDate: '2026-12-01',
    domains: ['vrammed.raulcarini.dev'], // also turns off the workers.dev address
    previewUrls: false,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
    // Plain files leave no logs and raise no issues; this counts once there is a Worker script.
    observability: {
      enabled: true,
      issues: { enabled: true },
    },
  },
});
