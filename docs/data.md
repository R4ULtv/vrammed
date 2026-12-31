# The data

Everything the site shows comes from the JSON files in `data/`. Some are written by scripts, the others by hand.

## Refresh it

| Command | What it does |
|---|---|
| `pnpm run runs` | Downloads speed runs from seven kinds of public source into `.cache/`, about ten minutes, because oMLX has to be read slowly. Add `llamaperf` (or `localmaxxing`, `ggml`, `llmspeed`, `basalt`, `omlx`, `open`) for one source only. `open` reads the tables listed in `scripts/open-data.ts`, each under an open licence. A source that does not answer keeps its saved copy. llamaperf is read from its public list, since its query server closed on 27 December 2026. oMLX's list shows only the newest ten runs for each model and Mac, so older ones stay in `.cache/`, and the ones `data/measured.json` links to are read from their own pages. On a fresh clone that takes about 15 minutes more |
| `pnpm run calibrate` | Refits the speed constants, then groups the runs by model, card and engine into `data/measured.json` |
| `pnpm run scores` | Downloads the Artificial Analysis Intelligence Index into `data/scores.json`. Needs a free API key in `AA_API_KEY` (in PowerShell: `$env:AA_API_KEY = "..."`), from [their site](https://artificialanalysis.ai/api-key-management-redirect). The key is never saved |
| `pnpm run data` | Reads model sizes from Hugging Face and adds the scores, into `data/models.json` |
| `pnpm run quality` | Reads the tests of compressed files on the [Local LLM Leaderboard](https://huggingface.co/spaces/OpenEvals/local-llm-leaderboard) and works out what each compression level costs, into `data/quality-tests.json`. A few seconds. It stops without writing when a level has nothing to compare with. Run it after `pnpm run data`. A new model needs its name there added to `NAMES` in `scripts/quality-results.ts` |
| `pnpm run prices` | Reads current prices into `data/prices.json`. A price that moved more than 35% is kept as it was and reported; add `--accept` to take it |
| `pnpm run assets` | Redraws the pictures a link to the site shows, which hold some of these figures. Run it last. `pnpm test` says when they are out of date |

On a fresh clone `.cache/` is empty, so run `pnpm run data` and `pnpm run runs` before `pnpm run calibrate`.

Then run `pnpm run build` and `pnpm run verify`, and [publish](publishing.md).

## Files you edit by hand

- `data/curation.json`: which models are listed and why. Add a model here, then run `pnpm run data`, with a `match` pattern for its name so its runs are counted. `reference` holds models that are no longer listed: the site never shows them, but their runs still teach it how fast each engine is. `released` is the day a model came out, from its maker's announcement, not the day its files were uploaded, which can be weeks earlier. `updated` is the day its maker last replaced it with a better build under the same name. `supersededBy` is the id of a listed model that does better on nearly all the same hardware: the model then leaves the home page and moves to "Superseded" on the models page, but keeps its own page and its runs. A model without a score also stays off the home page, until it gets one. `llamaperf`, `ggml` and `omlx` are the model's name in those three sources, `mlx` its MLX files, and `since` leaves out older llama.cpp runs of a model whose speed a later build fixed. `fork` is the link to the changed llama.cpp a model needs while the official one cannot open it: the site then gives it no llama.cpp or Strata speed, and its page says why. Remove it once official support is out. `aa` is the exact name on Artificial Analysis, `older` a score from an earlier version of their index, and `epoch` the name on Epoch AI, used only to order models without a score. `pnpm run scores` tells you when a model without a score gets one. `waiting` holds models that are not ready for the list, because their weights are not out or nobody has tested them yet. They show under "Not ready yet" on the models page, with their score and what they wait for (`needs`). Move one to `models` once it has files for llama.cpp and a first real run.
- `data/by-hand.json`: speeds copied by hand from posts, discussions and test reports, each with its link and date. `engine` is llama.cpp unless stated. `person` is a number, so that one person counts once without being named. `recipe` marks a changed build of an engine whose author published how to make it: it counts as Published, gives way to anyone on the ordinary engine, and teaches the estimates nothing. `skip` lists reports we read and rejected, with the reason. It also keeps them out when an open table repeats them.
- `scripts/open-data.ts`: the open tables, one entry per publisher with its licence, its files and how to read a row. To add one, check its licence first, then add an entry; the source list on "How it works" follows by itself. `scripts/machines.ts` finds the listed card behind a name such as "2x Zotac RTX 5090".
- `data/engines.json`: the engines in the order shown (`common` marks llama.cpp, vLLM and SGLang), the cards each supports, Basalt's packs and its published speeds, complete setups published for TensorFold and Hyperflare (`setups`, with `ctx` where one was built for a shorter context than the model has, and `ram` on a published test that asks for more system RAM than the file suggests), Basalt's bytes per token in 8-bit (`context`), the context formats it accepts where not all (`formats`) and speed at long context, per engine (`long`), the working memory of a pack or setup in GiB where its published limits show more than usual (`work`), a setup's own bytes per token (`kv`), the range and author of a published test (`low`, `high`, `by`), which file it used (`tier`, `draft`) and its size where that differs from ours (`gb`), and which parts of a model can leave VRAM.
- `data/hardware.json`: graphics cards and shared-memory machines. `sold` is the page name on GPU Sold, or `null` for a card without a price. `link` marks a computer that can be linked to others like it.
- `data/prices-manual.json`: the few prices GPU Sold does not have, each with its source and date.
- `data/quality-loss.json`: points lost per compression level, with the evidence links. It holds for ordinary models; for mixtures of experts the 4-bit rows and below are only the starting point, see [Intelligence](method.md#intelligence).

The shapes of the data files are in `src/lib/types.ts`, those of the scripts' own files in `scripts/types.ts`. A `.d.json.ts` file next to a JSON file says which shape it has. A test compares the two, so a misspelt or missing field in `data/` fails `pnpm test`.

## Where it comes from, and on what terms

Raw runs stay in `.cache/`, which git ignores. The files in `data/` hold middle values per model, machine and engine, without names, and a link where a figure rests on one run.

**Open licence**

- [llm-speed](https://llm-speed.com) and [Epoch AI](https://epoch.ai/benchmarks): CC BY 4.0.
- [Basalt's community runs](https://github.com/jesdga95/basalt/tree/main/docs/community), the [Hyperflare core catalogue](https://github.com/kyonjova/hyperflare-core-catalogue) and [What Models](https://whatmodelscanirun.com): MIT.
- [Qwen4 drafting tests](https://github.com/sudoingX/qwen4-35b-mtp) by sudoingX: Apache 2.0.
- The open tables, RigBase among them: CC BY 4.0 or Apache 2.0, stated for each one in `scripts/open-data.ts`.

These credits have to stay on "How it works", which the README links to. The MIT licence of this project covers its code, not the data.

**Own terms, or no licence stated**

- [Artificial Analysis](https://artificialanalysis.ai): the scores are theirs, under their own terms. Ask them before you use `data/scores.json` anywhere else.
- [GPU Sold](https://gpusold.com): prices may be quoted with a link to the site. Its raw sale feed may not be resold, and is not used here.
- [LocalMaxxing](https://www.localmaxxing.com), [llamaperf](https://llamaperf.com), [oMLX](https://omlx.ai/benchmarks/performance) and the [Local LLM Leaderboard](https://huggingface.co/spaces/OpenEvals/local-llm-leaderboard) are public, but state no licence for reuse. The leaderboard is a preview (v0.1), so its scores may still change.

Speeds on gpubattle.com, computingforgeeks.com and aliteq.com are left out on purpose, because their rules bar AI tools from reading them.

**Logos** are trademarks of their owners and are here only to name the products. The files come from svgl, LobeHub Icons (MIT), Simple Icons (CC0), thinkingmachines.ai, the Hugging Face pages of Nanbeige and XingChen-AGI, the GitHub page of OpenBMB and each engine's own repository.
