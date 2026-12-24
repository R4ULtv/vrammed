# Publishing

The site is at <https://vrammed.raulcarini.dev>. Cloudflare builds and publishes every push to `main`. Its commands are kept in the Cloudflare dashboard, under Settings > Build of the Worker, not in this repository:

| Setting | Command |
|---|---|
| Build command | `pnpm run build` |
| Deploy command | `pnpm run deploy` |
| Preview command, for other branches | `pnpm exec cf previews deploy ./dist` |

## From your own computer

1. `pnpm exec cf auth login`, once.
2. `pnpm run build`, then `pnpm run verify`, then `pnpm run deploy`. The last one publishes what is in `dist/`, without checking or building first.

To see what it would send, without sending it: `pnpm exec cf deploy ./dist --dry-run`.

## Good to know

- **Another address:** change `domains` in `cloudflare.config.ts` and `site` in `astro.config.ts`, which the canonical links and the share picture (`public/og.png`) use. The first publish creates the DNS record. The domain has to be on the same Cloudflare account. The `workers.dev` address is off, except for previews of other branches.
- **Commands to avoid:** `cf build`, `cf init`, and `cf deploy` without `./dist`, here or in the dashboard. They expect Astro's Cloudflare adapter, which is for pages rendered on a server, and this site has none. A build that uses them stops with "No Build Output found".
- **Logs and Issues** are on in `cloudflare.config.ts`, but Cloudflare records them only for a Worker script. This site has none, so both stay empty.
