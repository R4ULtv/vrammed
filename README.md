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

The speeds rest on 3,942 real runs from about 1,140 people (26 December 2026). Real runs come first, and estimates fill the gaps. [How the numbers are made](docs/method.md) has every rule, the typical error of the estimates, and the known gaps.

## What it covers

- **Models:** 12, picked by hand, from 3B models for 8 GB cards up to DeepSeek V4.1 Flash. Superseded generations are left out.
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

This project stands on what other people measured and shared. Thank you to all of them.

**Speeds**

- [LocalMaxxing](https://www.localmaxxing.com): runs people shared there
- [llamaperf](https://llamaperf.com): public posts it collected. We read 331 speeds by hand too, mostly on Hugging Face, GitHub and NVIDIA's forum
- [The llama.cpp team's own tests](https://huggingface.co/buckets/ggml-org/install.sh-benches-data)
- [llm-speed](https://llm-speed.com): signed runs, CC BY 4.0
- [Qwen4 drafting tests](https://github.com/sudoingX/qwen4-35b-mtp) by sudoingX, Apache 2.0
- [Basalt's community runs](https://github.com/jesdga95/basalt/tree/main/docs/community), MIT, and its documentation
- [oMLX's public list](https://omlx.ai/benchmarks/performance) of runs on Macs
- [Mia's AI Lab](https://github.com/MiaAI-Lab) and others, who published complete setups. Each is linked on its model's page. The Hyperflare ones were found through its [core catalogue](https://github.com/kyonjova/hyperflare-core-catalogue), MIT

**Open tables of speeds**

- [RigBase (getrigbase.com)](https://getrigbase.com), CC BY 4.0: [the table](https://huggingface.co/datasets/rigbase/rigbase-local-llm-benchmarks)
- [llama-bench on consumer GPUs](https://huggingface.co/datasets/khadim-hussain/llama-bench-consumer-gpus), CC BY 4.0
- [Local LLM Advisor](https://huggingface.co/datasets/LocalLLMAdvisor/local-llm-advisor-benchmarks), CC BY 4.0
- [GPUwerk](https://huggingface.co/datasets/gpuwerkcom/dgx-spark-vllm-benchmarks), CC BY 4.0
- [GEEKOM](https://huggingface.co/datasets/geekom-ai/a9-mega-local-llm-benchmarks), CC BY 4.0
- [Does It Run Local](https://huggingface.co/datasets/DoesItRunLocal/measured-local-llm-benchmarks), CC BY 4.0
- [Local LLM Hardware Benchmark Hub](https://huggingface.co/datasets/ronburgundyswanson/local-llm-hardware-benchmarks-data), Apache 2.0
- [WeyAr](https://huggingface.co/datasets/WeyAr/benchmarks-local-llm), CC BY 4.0

**Intelligence, and what compression costs**

- [Artificial Analysis](https://artificialanalysis.ai): the Intelligence Index, which all scores come from
- [Epoch AI](https://epoch.ai/benchmarks), CC BY 4.0
- [Local LLM Leaderboard](https://huggingface.co/spaces/OpenEvals/local-llm-leaderboard) by OpenEvals
- [The K2-Horizon paper](https://arxiv.org/abs/2611.21003), [a study of Llama 3.1 8B at 13 compression levels](https://arxiv.org/abs/2601.14277) and [Unsloth's tests of Gemma 3 27B](https://unsloth.ai/docs/basics/unsloth-dynamic-v3.0-gguf)

**Hardware, files and prices**

- [Hugging Face](https://huggingface.co): the size and layout of each model's files
- [What Models](https://whatmodelscanirun.com), MIT: used to cross-check the graphics card figures
- [GPU Sold](https://gpusold.com): most prices, from completed US eBay sales. The few others are from VRAMGlass, GPUPrix, MacRumors and ComputingForGeeks

**Design**

- Logos from [svgl](https://svgl.app), [LobeHub Icons](https://lobehub.com/icons), [Simple Icons](https://simpleicons.org), Thinking Machines, Nanbeige and OpenBMB, and the engines' own projects. They belong to their owners and are here only to tell brands apart
- Components from [shadcn-svelte](https://www.shadcn-svelte.com), MIT, and icons from [Lucide](https://lucide.dev), ISC
- Images made by `pnpm run image` and `pnpm run assets` drawn by [Takumi](https://takumi.kane.tw), MIT or Apache 2.0
- The fonts Hanken Grotesk and Anybody (in the logo), both under the SIL Open Font License

What each source allows is in [docs/data.md](docs/data.md#where-it-comes-from-and-on-what-terms).

## Licence

The code is under the [MIT licence](LICENSE). That does not cover the data in `data/` or the logos in `public/brands/`: those stay under the terms of the sources above.
