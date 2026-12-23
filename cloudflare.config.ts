import { defineConfig } from 'cf/config';

// Static files only. There is no Worker script, so there is nothing to run and no database.
export default defineConfig({
  worker: {
    name: 'vrammed',
    compatibilityDate: '2026-12-01',
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
  },
});
