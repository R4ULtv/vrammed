# Contributing

The most useful thing you can send is a real speed from your own machine, or a note about a figure that looks wrong. An [issue](https://github.com/R4ULtv/vrammed/issues) is enough for both.

## Send a speed

Post your run somewhere public, or put it in the issue. It counts only if it says:

- the **model** and the exact **file**, such as `UD-Q4_K_XL`
- the **card or computer**, how many of them, and how much memory
- the **engine** and its version. Changed builds are marked as such, so say if yours is one
- whether **drafting** (speculative decoding) was on
- whether everything was **in VRAM**, or part of the model in RAM
- the **speed** in tokens a second, for one user and a short prompt

## Report a wrong figure

Include the link to the page. The address holds the settings you changed, as in `/?n=2&tps=30` for two RTX 5090 at 30 tok/s or more, so others see the same thing. Add what you expected, and a source if you have one.

## Suggest a model

The list is short on purpose. A model gets on it when its weights are out, it has files for llama.cpp, and at least one real run. A score on the Artificial Analysis Intelligence Index is expected too, but can follow later. Older generations leave when a newer one replaces them.

## Change the code

You need Node 24 or newer, and pnpm.

| Command | What it does |
|---|---|
| `pnpm install` | Installs the dependencies, once |
| `pnpm run dev` | Starts the development server |
| `pnpm run build` | Writes the site to `dist/` |
| `pnpm run preview` | Serves `dist/` |
| `pnpm run verify` | Runs the four checks below. Do this before a pull request |
| `pnpm run check` | Checks the types, the `.svelte` and `.astro` files included, with tsrs |
| `pnpm run lint` | Looks for mistakes, with oxlint |
| `pnpm run format:check` | Checks the formatting, with oxfmt. `pnpm run format` fixes it |
| `pnpm test` | Checks the calculations and the data, with Vitest |

Everything is TypeScript. Node runs the files in `scripts/` as they are, without a build step, so they import each other with the `.ts` ending and use no enums or other syntax that Node cannot simply strip.

Where to look:

- [How the numbers are made](docs/method.md): every rule behind a figure, and the known gaps
- [The data](docs/data.md): what each file holds, how to refresh it, and the terms of each source
- [The interface](docs/interface.md): what each component does
- [Publishing](docs/publishing.md): how the site gets online
