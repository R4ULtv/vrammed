<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo-light.svg" alt="Vrammed" width="360">
  </picture>
</h1>

**What can your hardware really run?** Pick your graphics card, Mac or mini PC. Vrammed shows which AI models fit fully in its VRAM, how fast they run, and how much quality each compressed version keeps.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img src="docs/images/home-light.png" alt="The home page with an RTX 5090 picked: seven models fit. The first three show their intelligence, speed, VRAM and longest context">
</picture>

## What it shows

For every model that fits your machine:

- **Intelligence:** its score, lowered for what compression costs
- **Speed:** tokens a second on llama.cpp, and which other engine is faster
- **VRAM:** what the model and your context take together
- **Context:** the longest one that still fits

You can set a minimum for intelligence, speed and context, and a maximum download size. A model that does not fit is listed with the reason and the cheapest machine that would hold it. If you have no hardware yet, you get the cheapest machine for each model.

## How far to trust a figure

Speeds and VRAM are always shown as a range, because nobody gets exactly what someone else got. A badge says where each figure comes from:

| Badge | Meaning |
|---|---|
| **Verified** | People measured it on this hardware, or Artificial Analysis scored it |
| **Published** | Measured by whoever made the engine or the setup |
| **Calculated** | Worked out from the size and layout of the model's own files |
| **Estimate** | Nobody has measured this, so it is our best guess |

The speeds rest on 4,690 real runs from about 1,250 people (31 December 2026). Real runs come first, and estimates fill the gaps. [How the numbers are made](docs/method.md) has every rule, the typical error of the estimates, and the known gaps.

## What it covers

- **Models:** 7 to choose from, picked by hand, from a 3B model for 8 GB cards up to DeepSeek V4.1 Flash. Another 8 keep their pages but stay off the home page: 6 that a better model has replaced, and 2 without a score yet.
- **Hardware:** 71 graphics cards from NVIDIA, AMD and Intel, up to four in one computer, plus Apple silicon Macs, Ryzen AI Max (Strix Halo), and up to four linked DGX Sparks. Consumer and workstation hardware only.
- **Engines:** llama.cpp first, because most people run it. Then vLLM and SGLang, and the less common MLX, Basalt, Strata, TensorFold and Hyperflare.

## Run it yourself

You need Node 24 or newer, and pnpm.

```sh
git clone https://github.com/R4ULtv/vrammed.git
cd vrammed
pnpm install
pnpm run dev
```

It is built with [Astro](https://astro.build), [Svelte](https://svelte.dev), [Tailwind](https://tailwindcss.com) and [shadcn-svelte](https://www.shadcn-svelte.com). The result is plain files, with no server code and no database. All data is in `data/`.

## Help out

Does a figure look wrong, or have you run one of these models yourself? [Open an issue](https://github.com/R4ULtv/vrammed/issues). [CONTRIBUTING.md](CONTRIBUTING.md) says what a run needs to count, and how to change the code.

## Credits

Speeds come from runs people shared on [LocalMaxxing](https://www.localmaxxing.com) and in public posts collected by [llamaperf](https://llamaperf.com), from open benchmark tables, and from tests by the makers of each engine or setup, starting with [llama.cpp](https://github.com/ggml-org/llama.cpp). Scores are the [Artificial Analysis](https://artificialanalysis.ai) Intelligence Index. Prices are US dollars, mostly completed eBay sales from [GPU Sold](https://gpusold.com).

Some of this data is under CC BY 4.0, MIT or Apache 2.0. [All sources](https://vrammed.raulcarini.dev/how-it-works/#sources) credits each one, and [docs/data.md](docs/data.md#where-it-comes-from-and-on-what-terms) says what they allow.

## Licence

The code is under the [MIT licence](LICENSE). That does not cover the data in `data/` or the logos in `public/brands/`: those stay under the terms of their sources.
