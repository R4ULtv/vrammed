# How the numbers are made

The rules behind every figure on the site, in full. The site has a shorter version for readers: [How it works](https://vrammed.raulcarini.dev/how-it-works/).

The finder is in `src/lib/run.ts` and the memory and speed maths in `src/lib/engine.ts`. What each badge means is in the [README](../README.md#how-far-to-trust-a-figure).

## Memory and context

- **Context size:** bytes per token come from each model's file header (`scripts/gguf-layout.ts`), with the index rows of sparse attention, and counting layers that run more than once each time they run. The list counts in 8-bit. llama.cpp gets 1 KB a token more in 16-bit and 2 KB below that, taken from runs that differ only in context length. Basalt uses its own published bytes per token. MLX has no 8-bit context, so it counts in 16-bit.
- **Memory:** the model's weights plus the context (8-bit) must fit in VRAM. Only lookup tables may sit outside, and the context of a model where someone measured a small loss. `pnpm run calibrate` compares the result with the peak VRAM people noted (`memory` in `data/calibration.json`); that is the range shown.
- **Too big for VRAM:** listed separately, and only when someone ran it on that same card. The RAM it needs is the file, less its lookup table (which can stay on the SSD) and 90% of the VRAM. Of 263 Basalt runs, 260 had at least that much, and the other three were 1 GB short. A model left out for its size says how much RAM would do.

## Which runs count

- **Which runs count:** the ordinary build of each engine. Ollama and LM Studio count as llama.cpp with a GGUF file, and LM Studio as MLX with an MLX one. Left out: forks and changed copies of any engine (`OWN` in `scripts/sources.ts` lists the makers' own repositories; the exception is `recipe` in `data/by-hand.json`), vLLM and SGLang with EXL3 files they cannot read by themselves, peaks, prompts over 16,384 tokens, reports that mix two different cards or add several users together, posts that do not say which version ran or whether drafting was on, and runs under a third of what the card can do. The rules are in `scripts/sources.ts` and `scripts/measure.ts`, and `pnpm run calibrate` prints how many each one drops.
- **Counting people:** posts name no author, so reports about one card on one day count as one person. oMLX's list names no one either, so one kind of Mac counts as one person. Its test is mostly code; 18 setups also tested on a novel ran at 1.02 times the speed, so nothing is corrected. The llama.cpp team's own runs count as Published, not Verified, and so do those of other makers (`MAKERS` in `scripts/sources.ts`), which give way as soon as someone else ran the same setup. A run in an open table that matches another person's within 0.5% is dropped as a copy. A figure that rests on one person links to that run.
- **How many cards a run used:** uploads often list every card in the computer. Where the notes or the total memory say fewer or more, those count (`counted` in `scripts/sources.ts`). A post whose text names another number than its form is left out.
- **Partly in RAM:** a run with experts or layers outside VRAM is kept apart from one that fits. Where only the lookup table or part of the context was outside, it counts as fitting, because that is how these models are meant to run (`weightsInRam` in `scripts/sources.ts`).
- **Undeclared drafting:** a run counts as drafted when its command or notes turn drafting on, whatever its form says (about 100 LocalMaxxing uploads), or when it is more than 15% faster than the memory allows. On engines that have all cards work at once, that is the memory of all of them together.

## Speed

- **Speed**, best evidence first: real runs on that card, engine and version; real runs of another version on that card; a test published for that card by the engine's maker or by whoever built the setup; an estimate.
- **Estimates:** plain llama.cpp speed worked out from the bytes read per token, times how much faster the engine is in real runs. An estimate has to beat a real run with the low end of its range. We tried a correction per card, from the runs and from llama.cpp's public scoreboards; it did not predict unseen people any better, so there is none.
- **Basalt:** its users send in one shared test, with a speed for chat, prose and structured text. We show chat, and the other two under it. Estimates are what people got on another card, scaled.
- **Error figures:** each person's runs are predicted by a fit that never saw that person's data.

## Which engine and version is shown

- **Main engine:** llama.cpp (`MAIN` in `src/lib/run.ts`), because it is what most people run. It is shown wherever it reaches the target with a good version, or, where no engine has a good one, with one that keeps about as much as the best other engine, unless its speed would be a guess and someone ran the model on another common engine. Otherwise the other common engines are next (`common` in `data/engines.json`: vLLM and SGLang), then the less common ones (MLX, Basalt, Strata, TensorFold, Hyperflare). Next to it: the best common engine and the best less common one, when at least 20% faster. A less common engine is never suggested on an estimate alone, and neither is any engine on three or four cards. "Engine" on the page can change this to the fastest common one, the fastest of all, or a single one.
- **An engine on a card it is not made for,** such as SGLang on Intel Arc, is shown only where someone ran it.
- **A good version** (`good` in `src/lib/run.ts`) is 4-bit or more and keeps at least 90% of the hard tasks. Mixtures of experts keep about 90% or more at 3-bit and 2-bit too, but the tests that say so are few and all of one kind, so those are shown only where nothing better fits or reaches the target.
- **Best version:** on the engine shown, the fastest good one. If none fits, the one that keeps the most.
- **A better version, partly in RAM:** where no good version fits, and at least three people run a good or clearly better one on that card with experts in RAM, a "Smarter" line names it.

## Several cards

- **Several cards:** up to four (`MOST` in `scripts/sources.ts`). All of them are tried, and any smaller number someone ran, so a real figure on one card can beat a guess for four (`counts` in `src/lib/run.ts`). Several cards on Basalt, or linked Sparks on any engine, count together only where someone ran or published that. vLLM and SGLang need a model to divide evenly, so with three cards they use two, unless someone ran three.
- **Estimates for three and four cards** start from what we expect of two, because few people have that many. On people it never saw this was off by 26%, against 31% when three and four cards were learned on their own. They have their own error range (`several` in `data/measured.json`). The site never names three or four cards as the cheapest way on a guess.

## TensorFold and Hyperflare

- **TensorFold and Hyperflare** (`SETUPS` in `src/lib/run.ts`): only setups someone published in full, never an estimate. Where someone else ran the same setup, their speed is shown instead of the published one. Hyperflare is NVIDIA's own engine and runs "cores" compiled for one kind of card, so a setup says nothing about other cards. New ones are listed in its [core catalogue](https://github.com/kyonjova/hyperflare-core-catalogue) (MIT) and [recipes](https://github.com/local-inference-lab/hyperflare-recipes). Left out: remixes of a model that were changed to refuse less.
- **Quality of the TensorFold files:** the loss is ours. A file counts by its size unless its maker measured how closely it follows the original. DeepSeek V4.1 Flash: KL divergence 0.010 for the 2.92-bit file, which counts as 4-bit, and 0.050 for the 1.55-bit one, which counts as 3-bit. GLM-5.3-Flash: 0.042 for the 4-bit file and 0.091 for the 2.5-bit one, which counts as 3-bit. No figure is public for Mistral 5 Flash at 3.0 bits, so it counts as 3-bit. None is public for the Hyperflare files either: 2.35 to 2.65 bits count as 3-bit, 1.78 and 1.90 as 2-bit.

## Intelligence

- **Score:** the Artificial Analysis Intelligence Index of the full model, at its highest thinking setting, lowered for compression. Losses were measured on other benchmarks and converted: logit(score / 100) drops by 0.12 per point, so 24 becomes 22 after losing one point and 16 after four. That conversion is ours. Artificial Analysis does not test compressed versions of these models.
- **What compression costs** (`scripts/quality.ts`): the Local LLM Leaderboard by OpenEvals runs DeepSWE and Terminal-Bench on the compressed files themselves, for five of our models. Each file is compared with the full model on the same benchmark, with the same agent and the same effort setting. Files the board only hides from its charts count too, but not those it took back. Results without such a partner are left out (Qwen3.8 Flash Next with its 4-bit version, as nobody tested the full one), and the drop becomes points with the slope Epoch publishes for Terminal-Bench. Two things keep a lucky or unlucky test from moving a score much: the result is averaged with what we expected before, by how sure each is, and because the tests are all agents at work on code, none counts as surer than one point either way. A tested model gets its own figures, pulled towards the average; other mixtures of experts over 16B get the average; smaller and ordinary models keep `data/quality-loss.json`, unless they were tested themselves. Left out: fine-tunes, versions changed to refuse less, and files trained again for low bits. The badge stays Estimate, because the score itself is still converted.
- **Why the gaps are not filled in:** on 30 models with both scores, Epoch predicts the Artificial Analysis index within 3 points for half of them, but it can be 10 points off. So a model without a score, now Cascade 3 30B and Hy4.1-flash, says so instead of showing a guess.

## Known gaps

As of 31 December 2026.

- Most setups rest on one person's runs. On the same setup, 8 in 10 people land between 67% and 142% of what the others get.
- llama.cpp runs fully in VRAM cover 79 machines (58 different ones, alone or with up to four cards), but unevenly: Qwen3.8 27B 66, Qwen4 35B 27, Muse Glimmer 1.5 22, Inkling 2 Mini 20, Qwen3.8 Flash Next 10. Cascade 3 30B has six, MiniCPM5 15B, GLM-5.3-Flash and Hy4-flash four each, Mistral 5 Nano three and Nanbeige4.3 3B two, and nobody has shared one for Mistral 5 Flash, DeepSeek V4.1 Flash, GLM-5.4, Hy4.1-flash or Inkling 2 Small. The official llama.cpp cannot open Ling 3.3 Flash or ERNIE 5.5 Flash yet, so the site gives them no llama.cpp speed.
- Typical error of an estimate: llama.cpp 11%, or 21% with drafting; vLLM 20%, or 30% with drafting; SGLang with drafting 24%; MLX 19%, or 29% with drafting; Basalt 15%; Strata with drafting 25%, from only 21 people. With three or four cards 27%, or 29% with drafting, on any engine.
- Three and four cards have 63 setups with a real figure, 235 runs, most from one person each.
- Speeds are for one user and short prompts. How much long prompts slow things down is shown only on the pages of four models where someone measured it.
- No quality measurement on our scale exists for Basalt's packs under 4 bits. They count like other files of the same size.
- Quality below 4-bit rests on four mixtures of experts, on coding tasks, one attempt each. Nothing was tested for Hy4-flash, Cascade 3 30B, GLM-5.3-Flash, Ling 3.3 Flash, ERNIE 5.5 Flash and Inkling 2 Small, and only one version we count of each of Hy4.1-flash, GLM-5.4 and Mistral 5 Flash, so there is nothing to compare it with: all nine get the average. Qwen3.8 27B was tested only as a fine-tune, and the tests of Nanbeige4.3 3B are incomplete, so both keep the figures for ordinary models. DeepSeek V4.1 Flash gets the average too: its tests used different effort settings, so they cannot be compared with each other. Muse Glimmer 1.5 was tested down to 2-bit.
- Most TensorFold figures come from one lab, Mia's AI Lab. Another person's one-Spark run was slower.
- Hyperflare's figures are almost all from the people who built each setup, usually one test. It has none for Qwen3.8 27B.
- Mistral 5 Flash has 58 runs: Macs, nearly all Ultras, and two or four linked DGX Sparks. The Spark ones, by 13 people, all run on changed builds: vLLM runs this model only in the version Mistral made of it so far. One Spark and two to four RTX PRO 6000 cards have published Hyperflare setups. The rest are estimates.
- Hy4.1-flash has 34 runs: 31 on Macs with an M3 Ultra, M4 Max, M5 Max or M5 Ultra, two on an RTX 3090 with most of the model in RAM, and one on an RTX PRO 6000 with Basalt. Its speed on an RTX 5090 is one its author published. Cascade 3 30B has 70 runs, 61 of them on Macs. Its figures for the DGX Spark come from Latency Labs, which makes the drafter it tested.
- Ling 3.3 Flash came out on 25 December and has two runs, both on an M5 Ultra. Its speeds on two and four linked DGX Sparks are ones their authors published, and the rest are estimates. ERNIE 5.5 Flash has 17 runs, 14 on Macs and three with Basalt. Inkling 2 Small has 19, all but one on an M3 Ultra or M5 Ultra.
- GLM-5.4 has four runs: three on an M5 Ultra, and llama.cpp on an RTX 5090 with most of the model in RAM. Every other speed for it is an estimate.
- Only two models fit a card with 8 GB and 32K of context: Nanbeige4.3 3B at 6-bit, and MiniCPM5 15B at 3-bit, which by our estimate costs it about a quarter of the hard tasks. MiniCPM5 15B is superseded, so the home page offers only the first. For a card too small for everything, typed in by hand, the site names the smallest model.
- Left out of the shared runs: 1,266 on other engines, mostly one-person projects, and 1,277 on changed copies (546 of vLLM, 377 of Strata, 327 of llama.cpp).
- Nine of the 71 cards have no price, seven of them laptop ones. Cards marked `old` in `data/hardware.json` are suggested to buyers only where someone measured or published the speed. They work everywhere else on the site.
- Artificial Analysis has 12 of the 18 models on the current index (5.1.1), and has not scored Cascade 3 30B or Hy4.1-flash. Qwen3.8 27B, Qwen3.8 Flash Next, Nanbeige4.3 3B and MiniCPM5 15B show their 5.0 score, taken from search results quoting its pages.
