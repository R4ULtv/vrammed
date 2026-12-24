import svelte from '@astrojs/svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// Fully static: Cloudflare serves dist/ as plain files, so no adapter is needed.
export default defineConfig({
  site: 'https://vrammed.raulcarini.dev', // for canonical links and the share picture
  trailingSlash: 'always',
  integrations: [svelte()],
  vite: {
    plugins: [tailwindcss()],
    build: { assetsInlineLimit: 0 }, // the security policy blocks fonts inlined as data: URLs
    resolve: { noExternal: ['@lucide/svelte', 'bits-ui', 'runed', 'svelte-toolbelt'] }, // Svelte files that must be compiled while building
  },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ],
      styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  }, // sliders and menus place themselves with style attributes; <style> blocks still need a hash
});
