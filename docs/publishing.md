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

## Make an image

```sh
pnpm run image rtx 5090 basalt qwen4
```

Name the hardware as you would say it, then the engine, then a model: `5090 llama.cpp glimmer`, `2x rtx 5090 vllm qwen3.8 27b`, `m5 max 128gb mlx nano`. A part of the model's name is enough. Without a model, the image lists all that fit. It shows the same figures as the site and lands in `images/`, which git ignores. Add `--dark` for a dark image instead of a light one.

**One model:** its speed, memory, intelligence and context, next to up to three other engines on the same hardware. Those are only speeds someone ran or published, and llama.cpp is always among them where it has one. A model too big for the VRAM is shown with the RAM it takes, where people ran it that way.

**All models:** up to six, or the five smartest where more fit, fastest first, at the site's usual target of 20 tok/s and 32K of context.

Estimates are marked. [Takumi](https://takumi.kane.tw) draws the image from HTML, without a browser. The rules and the design are in `scripts/card.ts`, with its own copy of the colours in `src/styles/global.css`.

## Redraw the site's own pictures

```sh
pnpm run assets
```

Do this after new data, or after a change to the logo, `public/favicon.svg` or a model's logo. It draws what a link to the site shows (`public/og.png`, and one for each model in `public/og/`), `public/apple-touch-icon.png` and `public/favicon.ico`. `pnpm test` fails while a figure in those pictures is out of date: `data/pictures.json` remembers what they were drawn from. The design is in `scripts/pictures.ts`.

The two pictures of the home page in the README are screenshots of the site as it opens, on an RTX 5090, 1240 px wide at twice the size, cut to the panels and the first three models. Those are made by hand.

## Good to know

- **Another address:** change `domains` in `cloudflare.config.ts` and `site` in `astro.config.ts`, which the canonical links and the addresses of the pictures use. Images take it from `SITE` in `scripts/card.ts`. The first publish creates the DNS record. The domain has to be on the same Cloudflare account. The `workers.dev` address is off, except for previews of other branches.
- **Commands to avoid:** `cf build`, `cf init`, and `cf deploy` without `./dist`, here or in the dashboard. They expect Astro's Cloudflare adapter, which is for pages rendered on a server, and this site has none. A build that uses them stops with "No Build Output found".
- **Logs and Issues** are on in `cloudflare.config.ts`, but Cloudflare records them only for a Worker script. This site has none, so both stay empty.
