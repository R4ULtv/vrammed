# Vrammed

Pick the graphics card you own. The site shows which hand-picked models fit fully in its VRAM, how fast they run on llama.cpp and which other engine is faster still, and how much quality each version keeps. "What I want" (intelligence, speed, context, size) is a separate filter. Prices are a side note: a model that does not fit names the cheapest machine that would hold it, and "I have nothing yet" lists the cheapest machine for each model.

Consumer and workstation hardware only, up to four cards in one computer (the largest is the RTX PRO 6000) or four linked DGX Sparks.

Built with Astro, Svelte and [shadcn-svelte](https://www.shadcn-svelte.com) components on Tailwind. The output is plain files: no server code and no database. All data is in `data/`.

## Run it (Node 22.23.4 or newer, and pnpm)

| Command | What it does |
|---|---|
| `pnpm install` | Installs the dependencies, once |
| `pnpm run dev` | Development server |
| `pnpm run check` | Checks the types of everything, the `.svelte` and `.astro` files included, with tsrs |
| `pnpm run lint` | Looks for mistakes, with oxlint |
| `pnpm run format` | Formats the code, with oxfmt |
| `pnpm test` | Checks the calculations and data, with Vitest |
| `pnpm run verify` | All four of those checks |
| `pnpm run build` | Writes the site to `dist/` |
| `pnpm run preview` | Serves `dist/` |
| `pnpm run deploy` | Publishes what is in `dist/` to Cloudflare. It does not check or build first |

Everything is TypeScript. Node runs the files in `scripts/` as they are, without a build step, so they import each other with the `.ts` ending and use no enums or other syntax that Node cannot simply strip.

The shapes of the data files are in `src/lib/types.ts`, those of the scripts' own files in `scripts/types.ts`. A `.d.json.ts` file next to a JSON file says which shape it has; a test compares the two, so a misspelt or missing field in `data/` fails `pnpm test`.

## Publish

Cloudflare builds and publishes every push to `main`. Its commands are kept in the Cloudflare dashboard, under Settings > Build of the Worker, not in this repository:

| Setting | Command |
|---|---|
| Build command | `pnpm run build` |
| Deploy command | `pnpm run deploy` |
| Preview command, for other branches | `pnpm exec cf previews deploy ./dist` |

To publish from your own computer instead:

1. `pnpm exec cf auth login`, once.
2. `pnpm run build`, then `pnpm run verify`, then `pnpm run deploy`. To see what it would send, without sending it: `pnpm exec cf deploy ./dist --dry-run`.

The site is at <https://vrammed.raulcarini.dev>. To move it, change `domains` in `cloudflare.config.ts` and `site` in `astro.config.ts`, which the canonical links and the share picture (`public/og.png`) use. The first publish creates the DNS record; the domain has to be on the same Cloudflare account. The `workers.dev` address is off, except for previews of other branches.

Logs and Issues are on in `cloudflare.config.ts`, but Cloudflare records them only for a Worker script. This site has none, so both stay empty.

Do not use `cf build`, `cf init`, or `cf deploy` without `./dist`, here or in the dashboard. They expect Astro's Cloudflare adapter, which is for pages rendered on a server, and this site has none. A build that uses them stops with "No Build Output found".

Read "Before publishing" below first.

## Refresh the data

| Command | What it does |
|---|---|
| `pnpm run runs` | Downloads speed runs from seven kinds of public source into `.cache/`, about ten minutes, because oMLX has to be read slowly. Add `llamaperf` (or `localmaxxing`, `ggml`, `llmspeed`, `basalt`, `omlx`, `open`) for one source only. `open` reads the tables listed in `scripts/open-data.ts`, each under an open licence. A source that does not answer keeps its saved copy |
| `pnpm run calibrate` | Refits the speed constants, then groups the runs by model, card and engine into `data/measured.json` |
| `pnpm run scores` | Downloads the Artificial Analysis Intelligence Index into `data/scores.json`. Needs a free API key in `AA_API_KEY` (in PowerShell: `$env:AA_API_KEY = "..."`), from [their site](https://artificialanalysis.ai/api-key-management-redirect). The key is never saved |
| `pnpm run data` | Reads model sizes from Hugging Face and adds the scores, into `data/models.json` |
| `pnpm run quality` | Reads the tests of compressed files on the [Local LLM Leaderboard](https://huggingface.co/spaces/OpenEvals/local-llm-leaderboard) and works out what each compression level costs, into `data/quality-tests.json`. A few seconds. Run it after `pnpm run data`. A new model needs its name there added to `NAMES` in `scripts/quality.ts` |
| `pnpm run prices` | Reads current prices into `data/prices.json`. A price that moved more than 35% is kept as it was and reported; add `--accept` to take it |

Then run `pnpm run build` and `pnpm run verify`, and publish as described above.

## Files you edit by hand

- `data/curation.json`: which models are listed and why. Add a model here, then run `pnpm run data`, with a `match` pattern for its name so its runs are counted. `reference` holds models that are no longer listed: the site never shows them, but their runs still teach it how fast each engine is. `llamaperf`, `ggml` and `omlx` are the model's name in those three sources, `mlx` its MLX files, and `since` leaves out older llama.cpp runs of a model whose speed a later build fixed. `aa` is the exact name on Artificial Analysis, `older` a score from an earlier version of their index, and `epoch` the name on Epoch AI, used only to order models without a score. `pnpm run scores` tells you when a model without a score gets one. `waiting` holds models that are not ready for the list, because their weights are not out or nobody has tested them yet. They show under "Not ready yet" on the models page, with their score and what they wait for (`needs`). Move one to `models` once it has files for llama.cpp and a first real run.
- `data/by-hand.json`: speeds copied by hand from posts, discussions and test reports, each with its link and date. `engine` is llama.cpp unless stated. `person` is a number, so that one person counts once without being named. `recipe` marks a changed build of an engine whose author published how to make it: it counts as Published, gives way to anyone on the ordinary engine, and teaches the estimates nothing. `skip` lists reports we read and rejected, with the reason.
- `scripts/open-data.ts`: the open tables, one entry per publisher with its licence, its files and how to read a row. To add one, check its licence first, then add an entry; the source list on "How it works" follows by itself. `scripts/machines.ts` finds the listed card behind a name such as "2x Zotac RTX 3090".
- `data/engines.json`: the engines in the order shown (`common` marks llama.cpp, vLLM and SGLang), the cards each supports, Basalt's packs and its published speeds, complete setups published for TensorFold and Hyperflare (`setups`, with `ctx` where one was built for a shorter context than the model has, and `ram` on a published test that asks for more system RAM than the file suggests), Basalt's bytes per token in 8-bit (`context`), the context formats it accepts where not all (`formats`) and speed at long context, per engine (`long`), the working memory of a pack or setup in GiB where its published limits show more than usual (`work`), a setup's own bytes per token (`kv`), the range and author of a published test (`low`, `high`, `by`), and which file it used (`tier`, `draft`), and which parts of a model can leave VRAM.
- `data/hardware.json`: graphics cards and shared-memory machines. `sold` is the page name on GPU Sold, or `null` for a card without a price. `link` marks a computer that can be linked to others like it.
- `data/prices-manual.json`: the few prices GPU Sold does not have, each with its source and date.
- `data/quality-loss.json`: points lost per compression level, with the evidence links. It holds for ordinary models; for mixtures of experts the 4-bit rows and below are only the starting point, see "Score" below.

## The interface

The shadcn-svelte components are in `src/lib/components/ui`, and `components.json` holds their settings. Add one with `pnpm dlx shadcn-svelte@latest add <name>`. Colours and the font are at the top of `src/styles/global.css`; dark mode follows the visitor's system setting. `slider.svelte` has one local change, a name and value for screen readers, so do not overwrite it.

- `Picker.svelte` holds the hardware and filter panels. `Machine.svelte` includes the searchable hardware menu. On phones the sliders start folded with a one-line summary. The sort menu sits next to the results. `src/lib/ranking.ts` defines the ordering and badges for the setups shown. Reset clears the filters and keeps the selected order.
- `Row.svelte` shows one model. Its name opens the model page. Run details expands the engine and memory breakdown, with notes under the shorter column.
- `Excluded.svelte` shows a model that is not on the list, and why. "From" is the price of the cheapest machine that holds the model, whatever its speed, with that speed next to it.
- `Machines.astro`: the list of machines on a model's page, on a card, with the slower ones folded. The published tests below it have one card for each machine and engine, with what the setup takes.
- Every speed and every VRAM figure has a `~` and a range under it, whatever its badge (`tok`, `about`, `range` and `inUse` in `src/lib/format.ts`), so that no figure reads like a promise. Speeds are rounded to two digits. The bar is solid up to the low end, pale up to the high end, with a line at the middle value.
- `Metric.svelte`: one big figure with its bar, used on every page. The badge comes right under the bar, so badges line up across the columns of a card. `Bars.svelte`: a list of named bars, used instead of tables (`short` for names of a few letters). It and `Lengths.svelte` follow the width they get, not the screen's. `Kinds.svelte`: a published speed for each kind of text. `Lengths.svelte`: memory at each context length. `Context.svelte`: the same for any version, on the model pages.
- `Proof.svelte`: the badge that says how far to trust a figure, and `Legend.svelte` explains them. There are four: Verified, Published, Calculated and Estimate, defined in `PROOF` in `src/lib/format.ts`. Estimates also get a striped bar. Calculated figures show only the icon, next to their note (`quiet`), so the badges that need judging stand out. Every new figure needs one of them, unless it is a plain fact such as a price.
- `Logo.astro`: the wordmark, letters squeezed against an orange wall. Its outlines come from the font Anybody (SIL Open Font License). `public/favicon.svg` is the icon, a V against the same wall, and `public/apple-touch-icon.png` is that icon for phones. `public/og.png` is the wordmark as a 1200 x 630 share picture; make it again if the logo changes.
- The home page's address is `/` for the defaults (one RTX 5090), else `?` and only what someone changed, as in `/?gpu=rtx-3090&tps=30`. `src/lib/address.ts` reads and writes it. A link shows the same to everyone; only the bare address opens on the visitor's own machine from last time.
- The page explains its own bars and badges in "Reading the bars" on "How it works" (`/how-it-works/#reading`). Keep that text there, not above the results.
- Pages fade into each other with a CSS view transition, and all motion stops for visitors who asked for less of it.
- The interface is black, white and grey on purpose. Only data and the wall in the logo (`--brand`) have colour.
- `Brand.svelte`: a logo. The files are in `public/brands`, and `src/lib/brands.ts` says which model maker, hardware vendor or engine gets which. MLX uses Apple's logo, because its own is a word too wide to read at this size, and Hyperflare uses NVIDIA's, because it has none. A new maker needs a file and one entry there; `pnpm test` tells you if one is missing.
- Colours mean the same everywhere: `--score` for intelligence, `--speed` for speed, `--memory` for VRAM and size, `--context` for context. Intelligence bars run to `SCALE` in `src/lib/format.ts`; raise it when a model scores above 45.
- The security policy in `astro.config.ts` allows style attributes, which sliders and menus need. The build prints a warning about that. It is expected.

## How the numbers are made

- **Context size:** bytes per token come from each model's file header (`scripts/gguf-layout.ts`), with the index rows of sparse attention, and counting layers that run more than once each time they run. The list counts in 8-bit. llama.cpp gets 1 KB a token more in 16-bit and 2 KB below that, taken from runs that differ only in context length. Basalt uses its own published bytes per token. MLX has no 8-bit context, so it counts in 16-bit.
- **Memory:** the model's weights plus the context (8-bit) must fit in VRAM. Only lookup tables may sit outside, and the context of a model where someone measured a small loss. `pnpm run calibrate` compares the result with the peak VRAM people noted (`memory` in `data/calibration.json`); that is the range shown.
- **Main engine:** llama.cpp (`MAIN` in `src/lib/run.ts`), because it is what most people run. It is shown wherever it reaches the target with a good version, or, where no engine has a good one, with one that keeps about as much as the best other engine, unless its speed would be a guess and someone ran the model on another common engine. Otherwise the other common engines are next (`common` in `data/engines.json`: vLLM and SGLang), then the less common ones (MLX, Basalt, Strata, TensorFold, Hyperflare). Next to it: the best common engine and the best less common one, when at least 20% faster. A less common engine is never suggested on an estimate alone, and neither is any engine on three or four cards. "Engine" on the page can change this to the fastest common one, the fastest of all, or a single one.
- **A good version** (`good` in `src/lib/run.ts`) is 4-bit or more and keeps at least 90% of the hard tasks. Mixtures of experts keep about 90% or more at 3-bit and 2-bit too, but the tests that say so are few and all of one kind, so those are shown only where nothing better fits or reaches the target.
- **A better version, partly in RAM:** where no good version fits, and at least three people run a good or clearly better one on that card with experts in RAM, a "Smarter" line names it.
- **Which runs count:** the ordinary build of each engine. Ollama and LM Studio count as llama.cpp with a GGUF file, and LM Studio as MLX with an MLX one. Left out: forks and changed copies of any engine (`OWN` in `scripts/sources.ts` lists the makers' own repositories; the exception is `recipe` in `data/by-hand.json`), vLLM and SGLang with EXL3 files they cannot read by themselves, peaks and very long prompts, reports that mix two different cards or add several users together, posts that do not say which version ran or whether drafting was on, and runs under a third of what the card can do. The rules are in `scripts/sources.ts` and `scripts/measure.ts`, and `pnpm run calibrate` prints how many each one drops.
- **Counting people:** posts name no author, so reports about one card on one day count as one person. oMLX's list names no one either, so one kind of Mac counts as one person. Its test is mostly code; 18 setups also tested on a novel ran at 1.02 times the speed, so nothing is corrected. The llama.cpp team's own runs count as Published, not Verified, and so do those of other makers (`MAKERS` in `scripts/sources.ts`), which give way as soon as someone else ran the same setup. A run in an open table that matches another person's within 0.5% is dropped as a copy. A figure that rests on one person links to that run.
- **Speed**, best evidence first: real runs on that card, engine and version; real runs of another version on that card; a test published for that card by the engine's maker or by whoever built the setup; an estimate.
- **Estimates:** plain llama.cpp speed worked out from the bytes read per token, times how much faster the engine is in real runs. An estimate has to beat a real run with the low end of its range. We tried a correction per card, from the runs and from llama.cpp's public scoreboards; it did not predict unseen people any better, so there is none.
- **Basalt:** its users send in one shared test, with a speed for chat, prose and structured text. We show chat, and the other two under it. Estimates are what people got on another card, scaled.
- **Several cards:** up to four (`MOST` in `scripts/sources.ts`). All of them are tried, and any smaller number someone ran, so a real figure on one card can beat a guess for four (`counts` in `src/lib/run.ts`). Several cards on Basalt, or linked Sparks on any engine, count together only where someone ran or published that. vLLM and SGLang need a model to divide evenly, so with three cards they use two, unless someone ran three.
- **Estimates for three and four cards** start from what we expect of two, because few people have that many. On people it never saw this was off by 26%, against 31% when three and four cards were learned on their own. They have their own error range (`several` in `data/measured.json`). The site never names three or four cards as the cheapest way on a guess.
- **How many cards a run used:** uploads often list every card in the computer. Where the notes or the total memory say fewer or more, those count (`counted` in `scripts/sources.ts`). A post whose text names another number than its form is left out.
- **An engine on a card it is not made for,** such as SGLang on Intel Arc, is shown only where someone ran it.
- **TensorFold and Hyperflare** (`SETUPS` in `src/lib/run.ts`): only setups someone published in full, never an estimate. Where someone else ran the same setup, their speed is shown instead of the published one. Hyperflare is NVIDIA's own engine and runs "cores" compiled for one kind of card, so a setup says nothing about other cards. New ones are listed in its [core catalogue](https://github.com/kyonjova/hyperflare-core-catalogue) (MIT) and [recipes](https://github.com/local-inference-lab/hyperflare-recipes). Left out: remixes of a model that were changed to refuse less.
- **Quality of the TensorFold files:** the loss is ours. A file counts by its size unless its maker measured how closely it follows the original. DeepSeek V4.1 Flash: KL divergence 0.010 for the 2.92-bit file, which counts as 4-bit, and 0.050 for the 1.55-bit one, which counts as 3-bit. GLM-5.3-Flash: 0.042 for the 4-bit file and 0.091 for the 2.5-bit one, which counts as 3-bit. No figure is public for Mistral 5 Flash at 3.0 bits, so it counts as 3-bit. None is public for the Hyperflare files either: 2.35 to 2.65 bits count as 3-bit, 1.78 and 1.90 as 2-bit.
- **Undeclared drafting:** a run counts as drafted when its command or notes turn drafting on, whatever its form says (about 100 LocalMaxxing uploads), or when it is more than 15% faster than the memory allows. On engines that have all cards work at once, that is the memory of all of them together.
- **Error figures:** each person's runs are predicted by a fit that never saw that person's data.
- **Too big for VRAM:** listed separately, and only when someone ran it on that same card. The RAM it needs is the file, less its lookup table (which can stay on the SSD) and 90% of the VRAM. Of 263 Basalt runs, 260 had at least that much, and the other three were 1 GB short. A model left out for its size says how much RAM would do.
- **Best version:** on the engine shown, the fastest good one. If none fits, the one that keeps the most.
- **Score:** the Artificial Analysis Intelligence Index of the full model, at its highest thinking setting, lowered for compression. Losses were measured on other benchmarks and converted: logit(score / 100) drops by 0.12 per point, so 24 becomes 22 after losing one point and 16 after four. That conversion is ours. Artificial Analysis does not test compressed versions of these models.
- **What compression costs** (`scripts/quality.ts`): the Local LLM Leaderboard by OpenEvals runs DeepSWE and Terminal-Bench on the compressed files themselves, for six of our models. Each file is compared with the full model on the same benchmark (Qwen3.8 Flash Next with its 4-bit version, as nobody tested the full one), and the drop becomes points with the slope Epoch publishes for Terminal-Bench. Two things keep a lucky or unlucky test from moving a score much: the result is averaged with what we expected before, by how sure each is, and because the tests are all agents at work on code, none counts as surer than one point either way. A tested model gets its own figures, pulled towards the average; other mixtures of experts over 16B get the average; smaller and ordinary models keep `data/quality-loss.json`, unless they were tested themselves. Left out: fine-tunes, versions changed to refuse less, and files trained again for low bits. The badge stays Estimate, because the score itself is still converted.
- **Why the gaps are not filled in:** on 30 models with both scores, Epoch predicts the Artificial Analysis index within 3 points for half of them, but it can be 10 points off. Every model listed now has a real score, so nothing needs guessing.

The finder is in `src/lib/run.ts` and the memory and speed maths in `src/lib/engine.ts`.

## Known gaps

- Most setups rest on one person's runs. On the same setup, 8 in 10 people land between 66% and 145% of what the others get.
- llama.cpp runs fully in VRAM cover 76 machines (55 different ones, alone or with up to four cards), but unevenly: Qwen3.8 27B 63, Qwen4 35B 24, Muse Glimmer 1.5 20, Inkling 2 Mini 19, Qwen3.8 Flash Next 10. Mistral 5 Nano, GLM-5.3-Flash and Hy4-flash have four each, MiniCPM5 15B three and Nanbeige4.3 3B two, and nobody has shared one for Mistral 5 Flash or DeepSeek V4.1 Flash.
- Typical error of an estimate: llama.cpp 11%, or 21% with drafting; vLLM 24%, or 29% with drafting; SGLang with drafting 22%; MLX 18%, or 25% with drafting; Basalt 14%; Strata with drafting 22%, from only 25 people. With three or four cards 37%, or 28% with drafting, on any engine.
- Three and four cards have 64 setups with a real figure, 299 runs, most from one person each.
- Speeds are for one user and short prompts. How much long prompts slow things down is shown only on the pages of four models where someone measured it.
- No quality measurement on our scale exists for Basalt's packs under 4 bits. They count like other files of the same size.
- Quality below 4-bit rests on four mixtures of experts, on coding tasks, one attempt each. Nothing was tested for Hy4-flash, GLM-5.3-Flash and Mistral 5 Flash, which get the average, or for Qwen3.8 27B. For Muse Glimmer 1.5 only 4-bit was.
- Most TensorFold figures come from one lab, Mia's AI Lab. Another person's one-Spark run was slower.
- Hyperflare's figures are almost all from the people who built each setup, usually one test. It has none for Qwen3.8 27B.
- Mistral 5 Flash has 36 runs: Mac Ultras, and two or four linked DGX Sparks. The Spark ones, by 13 people, all run on changed builds: vLLM runs this model only in the version Mistral made of it so far. One Spark and two to four RTX PRO 6000 cards have published Hyperflare setups. The rest are estimates.
- Only two models fit a card with 8 GB and 32K of context: Nanbeige4.3 3B at 6-bit, and MiniCPM5 15B at 3-bit, which by our estimate costs it about a quarter of the hard tasks. For a card too small for everything, typed in by hand, the site names the smallest model.
- Left out of the shared runs: 1,041 on other engines, mostly one-person projects, and 1,251 on changed copies (526 of vLLM, 376 of Strata, 325 of llama.cpp).
- 38 of the 71 cards have no price. They work everywhere else on the site.
- Artificial Analysis has 8 of the 12 models on the current index (5.1). Qwen3.8 27B, Qwen3.8 Flash Next, Nanbeige4.3 3B and MiniCPM5 15B show their 5.0 score, taken from search results quoting its pages.

## Before publishing

- **LocalMaxxing** states no licence for reusing its data. The site now shows medians of its runs, without names; raw runs stay in `.cache/`, which git ignores. Ask them for permission first.
- **oMLX** lets anyone browse its list of runs, but states no licence. Ask before launch. It answers 429 above some 20 pages a minute, so `pnpm run runs` reads it slowly.
- **Basalt's community runs** and the **Hyperflare core catalogue** are MIT. Keep the credits on "How it works".
- **llamaperf** offers its reports to tools without a key but states no licence for reuse. The site shows medians and links to single reports; ask them too.
- **Local LLM Leaderboard** (OpenEvals on Hugging Face) states no licence. The site shows only what we worked out from it, with a link. Ask them before launch. It is a preview (v0.1), so its scores may still change.
- **llm-speed** data is CC BY 4.0, and the Qwen4 tests by sudoingX are Apache-2.0. Keep the credits on "How it works".
- **Not used on purpose:** gpubattle.com, computingforgeeks.com and aliteq.com have llama.cpp speeds too, but their rules bar AI tools from reading them.
- **GPU Sold** allows quoting its prices with a link to the site. Its terms bar reselling the raw sale feed, which this project does not use.
- **Artificial Analysis:** the free API covers exploration and internal use, which is fine while the site is private. Its terms need written consent before the scores appear in a public model comparison product: hello@artificialanalysis.ai. Keep the credit in the footer.
- **Logos** are trademarks of their owners. They are used here only to name the products. The files come from svgl, LobeHub Icons (MIT), Simple Icons (CC0), thinkingmachines.ai, the Hugging Face page of Nanbeige, the GitHub page of OpenBMB and each engine's own repository; check each brand's guidelines before going public.
- **Epoch AI** data is CC BY 4.0. Keep the credit on "How it works".
