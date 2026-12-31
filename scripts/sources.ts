// Turns every saved source of runs into one shape, for calibrate.ts and measure.ts. LocalMaxxing rows keep their own card and model names; the others arrive with our ids in `hw` and `mid`.
import { ALWAYS, bitsOf, tierOf } from '../src/lib/run.ts';
import type {
  EngineId,
  EnginesFile,
  Gpu,
  HandFile,
  HardwareFile,
  Unified,
} from '../src/lib/types.ts';
import type { Read } from './files.ts';
import { cardOf, chipOf, machineIn } from './machines.ts';
import type {
  BasaltRun,
  CurationFile,
  Listed,
  OmlxRun,
  OpenRow,
  RawRun,
  Reference,
  Report,
  SignedRun,
  TeamRun,
} from './types.ts';
/** Names one source uses for a card we list under another name. */
const ALIAS: Record<string, string> = {
  'radeon-ai-pro-r9700': 'r9700',
  'intel-arc-pro-b70': 'arc-pro-b70',
  'intel-arc-pro-b60': 'arc-pro-b60',
  'intel-arc-b580': 'arc-b580',
  'rtx-pro-6000-blackwell': 'rtx-pro-6000',
  'rtx-pro-6000-maxq': 'rtx-pro-6000',
  'rtx-pro-5000-blackwell': 'rtx-pro-5000',
  'rtx-pro-4500-blackwell': 'rtx-pro-4500',
  'rtx-pro-4000-blackwell': 'rtx-pro-4000',
  v100: 'tesla-v100',
};
/** Same name, different network: pruned, merged or retrained at another size. */
const OTHER = /reap|turbo|distill|fusion|bonsai|genesis|cache-depth|table-?free|loop(ed)?\b/i;
/** What a report says in words when its figure is not one ordinary engine on one kind of card for one user. */
const ODD: [RegExp, string][] = [
  [
    /\b(forks?|patched) |\bfork\b|\btuned llama\.cpp|custom(ized)? (llama\.cpp|build|SYCL)|llama\.cpp-based|(local|custom|CUDA|[\w-]+-card) patches|\bwith (a|one|two|three|four|five|\d+) patch(es)?\b|built from (a )?(pinned )?PR|with a llama\.cpp PR|AtomicChat build|CUDA extension|\bik_llama|beellama|LlamAmpere/i,
    'a changed build of the engine',
  ],
  [
    /\bplus (an? |one )?(modded )?(NVIDIA |AMD |GeForce |Radeon )?(RTX|GTX|RX|Radeon|Tesla|Arc) |\bRPC\b|\b(split|plus|hybrid)\b[^.]{0,40}\biGPU\b|\biGPU\b[^.]{0,15} (and|plus) an? /i,
    'two different cards or computers',
  ],
  [
    /with \d+ (streams|concurrent|parallel)|t\/s combined|\b\d+ (parallel|concurrent) |over [\d.,]+k requests|\baggregate\b[^.]{0,60}\b(streams|concurrent|requests)/i,
    'several users added together',
  ],
  [/table-free/i, 'another size or a changed network'],
];
/** The most cards or computers the site covers. */
export const MOST = 4;
const MAX_PROMPT = 16384;
/** The text speaks of another number of cards than the report states. */
const otherCount = (text: string, n: number) =>
  [...text.matchAll(/\b([2-9]) ?x (?:NVIDIA |AMD )?(?:RTX|RX|DGX|GB10|Radeon)/gi)].some(
    (m) => +m[1] !== n && (+m[1] > 2 || n > 2),
  );
/** The same for reports about the other engines, which are changed far more often than llama.cpp: named forks, patches, open pull requests, tuned images. Splash is a separate engine that people post under MLX. */
const ODD2: [RegExp, string][] = [
  [
    /HyperInkling|HyperQwen|Club 3090|Radiance|Paiton|-Ada\b|Ampere|XeStrata|rustingstrata|sergqwer|Junie|qwen4-opt|\bpatch(es|ed)?\b|\bcustom (AMD|HIP|CUDA|V\d|vLLM|build|engine)|\bmodified\b|\b(sm_\d+|ROCm|HIP|CUDA) port\b|PR build|open PRs?\b|\bbranch\b|upstream\./i,
    'a changed build of the engine',
  ],
  [/\bSplash\b/, 'another engine'],
  [
    /\bloop(ed| adapter| trainer)?\b[^.]{0,40}\b(layers|passes|adapter)|\blooped\b/i,
    'another size or a changed network',
  ],
  [
    /(\b\d{3},?\d{3}|\b[1-9]\d\dK|\b\d(\.\d)?M)[- ](occupied |context )?tokens? ?(prompt|occupied|of prompt)|\boccupied context tokens|prompt filled to/i,
    'a very long prompt',
  ],
];
/** The figure itself is called a peak in the text, not an average. */
const atPeak = (t: string, tps: number) =>
  new RegExp(
    `(up to|peak(ed|s|ing)?|as high as)[^.;]{0,30}?\\b${String(tps).replace('.', '\\.')}\\b|\\b${String(tps).replace('.', '\\.')} ?(tok/s|t/s|tokens per second)?,? (at )?peak`,
    'i',
  ).test(t);
/** The words for a model that partly sat in ordinary RAM. */
const IN_RAM =
  /\b(layers|experts?)\b[^.]{0,30}\b(offload(?:ed)? to|on|in) (the )?(CPU|system RAM|RAM)\b|-cpu-moe|-n?cmoe\b|partial CPU offload|\bCPU[- ](resident )?MoE\b/i;
/** The site also marks a run as offloaded when only the lookup table or part of the context was outside VRAM. That is how these models are meant to run, so it does not count unless layers or experts were out too. */
const TABLE_ONLY =
  /\b(engram|n-?gram|PLE|embedding|table)s?\b|\bper[-_ ]layer|\bKV offload|\bCPU offload tier/i;
const WEIGHTS =
  /\bexperts\b|cpu-?moe|\bn?cmoe\b|\bMoE (layers?|cache)\b|\blayers? (on|to|in) (the )?(CPU|RAM)|spills?\b/i;
const ALL_IN =
  /whole model (fits|sat|sits)|\bonly the (n-?gram|engram|lookup) table|\bno (experts on (the )?CPU|CPU offload)\b/i;
const weightsInRam = (off: boolean, text: string) =>
  !ALL_IN.test(text) &&
  (IN_RAM.test(text) || (off && (WEIGHTS.test(text) || !TABLE_ONLY.test(text))));
/** Builds with changes of their own. People have the ordinary engine installed, so these would promise too much. Unsloth's copy of llama.cpp follows it closely; the others are the makers' own repositories, plus the public recipes TensorFold is run with. */
const CHANGED =
  /moe-cache@|\bfork\b|\bpatched\b|\d+ patches|local commits|rdna-boosts|rocmfpx|modchip|llamampere|\+ ?(open )?PRs?\b|turbo-|\baeon\b|ringside|overlay|paiton|radiance|redshift|tt-plugin|(?<!\bno (?:local )?)\bpatch(?:es|set)?\b|unpublished|unmerged|\bPR tree\b|local branch|custom build|-boosts\b|-dirty\b/i;
const OWN: Record<string, RegExp> = {
  'llama.cpp': /github\.com\/(ggml-org|ggerganov|unslothai)\/llama\.cpp/i,
  vllm: /vllm-project\/vllm/i,
  sglang: /sgl-project\/sglang/i,
  strata: /Niko1221\/Strata/i,
  basalt: /jesdga95\/basalt/i,
  tensorfold: /ashhart\/TensorFold|MiaAI-Lab\//i,
  hyperflare: /NVIDIA\/hyperflare|local-inference-lab\//i,
  mlx: /ml-explore\/|jundot\/omlx|ddalcu\/mlx-serve|Blaizzy\/mlx-vlm|lmstudio/i,
};
/** vLLM and SGLang do not read EXL3 or other odd-bit files by themselves. */
const foreign = (engine: string, q: string | null) =>
  (engine === 'vllm' || engine === 'sglang') && /exl3|escha|bpw/i.test(q ?? '');
/** Builds that count as the ordinary engine for one model. Mistral 5 runs on vLLM only in Mistral's own build of it, and Hy4-flash ran on llama.cpp only with Tencent's own patch until it was merged on 25 November 2026. */
const OFFICIAL: Record<string, RegExp> = {
  'mistral-5-nano': /\(?\bMistral NemoChonk fork\b( [0-9a-f]{8})?\)?/i,
  'mistral-5-flash': /\(?\bMistral NemoChonk fork\b( [0-9a-f]{8})?\)?/i,
  'hy4-flash': /\bhy4-flash[\w-]*\.patch\b/i,
};
/** What a run says about its build, without the names of such a build. */
const plainly = (text: string, id: string | undefined) =>
  text.replace(OFFICIAL[id ?? ''] ?? /^\b$/, ' ');
const changed = (r: RawRun, id: string | undefined) =>
  (r.repo && !OWN[r.engine]?.test(r.repo)) ||
  foreign(r.engine, r.q) ||
  CHANGED.test(plainly(`${r.ver} ${r.flags} ${r.notes}`, id));
/** The site files many drafted uploads as plain, although their own command or notes turn drafting on. */
const DRAFTS =
    /--speculative-(config|algo)|spec-type(=|\s)+(=\s*)?(?!none)\w|speculative (depth|decoding \()|\b(MTP(-\d)?|DFlash-?\d?|DSpark|EAGLE-?3?|n-gram[^,.]{0,6}) speculative decoding/i,
  PLAIN =
    /\b(no|without|not|non-?|disabled?|zero) ?(any )?(external |explicit )?(MTP|DFlash|DSpark|EAGLE|specul|draft|spec\b)|\b(spec|specul\w*|MTP|draft\w*|DSpark|DFlash\d?|EAGLE\w*)( decoding| heads?| drafting)*( was| is| were|:|=|-)? ?(off|disabled|none|false|not|unused|0\b)|num_speculative_tokens"?: ?0/i;
const drafts = (r: RawRun) => {
  const text = `${r.flags} ${r.notes}`;
  return !!(r.spec || r.mtp) || (DRAFTS.test(text) && !PLAIN.test(text));
};
const gguf = (q: string | null) => /(^|[^A-Z])I?Q\d/i.test(q ?? '');
/** Hyperflare's own short name is Flare. */
const FLARE = /hyperflare|\bflare\b/i;
/** The engine a run really used: people file the less common ones under "custom" or "vllm". Ollama and LM Studio run GGUF files on llama.cpp and MLX files on MLX. */
const engineOf = (r: RawRun) =>
  /basalt/i.test(`${r.ver} ${r.repo} ${r.flags}`)
    ? 'basalt'
    : r.engine === 'strata' || /strata/i.test(`${r.ver} ${r.repo}`)
      ? 'strata'
      : /tensorfold/i.test(`${r.ver} ${r.repo}`)
        ? 'tensorfold'
        : FLARE.test(`${r.ver} ${r.repo}`)
          ? 'hyperflare'
          : /^o?mlx/.test(r.engine)
            ? 'mlx'
            : ['ollama', 'lmstudio', 'lm studio'].includes(r.engine)
              ? /mlx/i.test(`${r.q} ${r.model}`)
                ? 'mlx'
                : gguf(r.q)
                  ? 'llama.cpp'
                  : r.engine
              : r.engine;
/** The engine in the open tables is free text, such as "llama.cpp b13016 (Vulkan)" or "vLLM TP2, NVLink, 1 stream". */
const NAMED: [RegExp, EngineId][] = [
  [/\bbasalt\b/i, 'basalt'],
  [/\bstrata\b/i, 'strata'],
  [/tensorfold/i, 'tensorfold'],
  [FLARE, 'hyperflare'],
  [/\bo?mlx\b/i, 'mlx'],
  [/llama\.cpp|llama-(server|bench)|lm studio|ollama/i, 'llama.cpp'],
  [/\bvllm\b/i, 'vllm'],
  [/sglang/i, 'sglang'],
];
/** What the open tables add to the words above: engines built on llama.cpp or MLX, and unmerged or altered builds. */
const ODD3: [RegExp, string][] = [
  [
    /capy|seppia|qengine|ninfer|loculus|exllama|splash|\bmaya\b|xolotl|\bbnk\b|chonkengine|gufo|hipfire|infernix|moeshift|engramhalo|rapid-mlx|mtplx|muse-inference|qwen4_fast|glimmer-turbo|open-jet|dwarfstar/i,
    'another engine',
  ],
  [
    /\bPR ?#\d+|\bfork\b|\bpatch|\bbranch\b|\bimage\b(?=[^.]*patch)|\boverlay|\bcustom\b|\bpatched\b|ringside|tf1214p|sm_?\d+ (patch|port)/i,
    'a changed build of the engine',
  ],
  [
    /stream(ing|ed) experts|expert stream|two different|\+ ?(RTX|RX|Arc)/i,
    'two different cards or experts streamed',
  ],
];
/** People who test what they make or sell. Their figures are shown as published by them, and only where nobody else ran it. */
const MAKERS: Record<string, string> = {
  jundot: 'the maker of oMLX',
  ashhart: 'the maker of TensorFold',
  'mia-ai.net': "Mia's AI Lab",
  'miaai-lab': "Mia's AI Lab",
  'machinelearning.apple.com': 'Apple',
  'unsloth.ai': 'Unsloth',
  geekom: 'GEEKOM',
  angelslim: 'Tencent',
  visualinference: 'VisualInference',
  incoai: 'Inco AI',
  'latencylabs.ai': 'Latency Labs',
  avifenesh: 'the maker of the file',
};
/** Labs that upload runs of the Hyperflare setups they publish, by what they write in the notes. */
const LAB = /\b(PureTensor) lab\b/;
/** Goes behind their name on those runs, because the same people's runs of ordinary engines do count as someone who ran it. */
export const OWN_SETUP = ' (own setup)';
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4 };
/** How many cards or computers an upload used. Linked Sparks arrive as one machine with 256 or 512 GB, or as one with the count only in the notes; and a computer with three cards is listed in full even when the notes say it ran on one. */
const counted = (r: RawRun): RawRun => {
  const spark = /gb10|spark/i.test(`${r.chip} ${r.gpu}`),
    said =
      /\b(one|two|three|four|[1-8])(?: ?[x×])? (?:NVIDIA |AMD |Intel |Radeon |GeForce )*(?:R9700|RTX|RX|Arc|GTX|Tesla|DGX|GB10)/i.exec(
        r.notes ?? '',
      )?.[1],
    n = said ? (NUMBER[said.toLowerCase()] ?? +said) : r.n;
  if (spark && r.uma && r.uma > 128) return { ...r, n: Math.round(r.uma / 128), uma: 128 };
  return (spark && r.n === 1) || n < r.n ? { ...r, n } : r;
};

/** Models released already compressed. People name that one file after its experts, its other half or both, so all of it becomes one version. */
const RELEASED: Record<string, RegExp> = {
  'deepseek-v4.1-flash': /^(?!.*NVFP4).*(FP8|MXFP4|FP4|release|original|native)/i,
  'mistral-5-flash': /MXFP4|release|original|native/i,
  'mistral-5-nano': /MXFP4|release|original|native/i,
};
/** Someone who changed an engine for one machine and published how. Anyone can do the same, but the ordinary engine will not match it. */
export const RECIPE = 'the author of a public recipe';

/** The machine a run used: one with shared memory, or a card. */
type Found =
  | { u: Pick<Unified, 'id'>; uma: number; g?: undefined }
  | { g: Pick<Gpu, 'id' | 'vram'>; u?: undefined };
const isRun = <T>(r: T | null): r is T => r !== null;

export function loadRuns(
  rd: Read,
  { hw, cur }: { hw: HardwareFile; cur: Pick<CurationFile, 'models' | 'reference'> },
): { runs: RawRun[]; left: Record<string, number> } {
  const ids = rd<EnginesFile>('data/engines.json').engines.basalt.ids ?? [];
  const all: (Listed | Reference)[] = [...cur.models, ...cur.reference],
    since: Record<string, string | undefined> = Object.fromEntries(
      all.filter((m) => m.since).map((m) => [m.id, m.since]),
    ),
    RX = all.map((m) => ({ m, x: new RegExp(m.match) })),
    // Both calibration and measurement need all the sources. A missing or
    // malformed cache must not silently erase that source on the next build.
    read = <T>(f: string): T[] => {
      const rows = rd<T[]>(f);
      if (!Array.isArray(rows)) throw new Error('Missing runs in ' + f);
      return rows;
    },
    left: Record<string, number> = {},
    no = (k: string) => {
      left[k] = (left[k] ?? 0) + 1;
      return null;
    };
  const find = (slug: string): Found | null => {
    const [, name = '', gb] = /^(.*?)(?:-(\d+)gb)?$/.exec(slug) ?? [],
      base = ALIAS[name] ?? name,
      u = hw.unified.find((x) => x.id === base);
    if (u) return { u, uma: +(gb ?? u.memory.at(-1)!) };
    const g = hw.gpus.find(
      (x) => (x.id === `${base}-${gb}` || x.id === base) && (!gb || Math.abs(x.vram - +gb) <= 1),
    );
    return g ? { g } : null;
  };
  const make = (
    h: Found,
    o: Pick<RawRun, 'id' | 'user' | 'q' | 'tps' | 'at'> & Partial<RawRun>,
  ): RawRun => ({
    hw: (h.u ?? h.g).id,
    cls: h.u ? 'UNIFIED' : 'DISCRETE_GPU',
    vram: h.g?.vram ?? null,
    uma: h.u ? h.uma : null,
    n: 1,
    engine: 'llama.cpp',
    prompt: 512,
    out: 128,
    spec: false,
    off: false,
    status: 'APPROVED',
    flags: '',
    ver: '',
    repo: '',
    ...o,
  });
  const mid = (r: RawRun) =>
    r.mid ?? RX.find(({ x }) => x.test(`${r.model} ${r.name ?? ''}`.toLowerCase()))?.m.id ?? '';
  const uploads = read<RawRun>('.cache/runs.json')
    .filter((r) => !/\bfreetoken\b/i.test(r.ver ?? '') || no('uploads: another engine'))
    .map((r) => counted({ ...r, engine: engineOf(r) }))
    .filter(
      (r) => !OWN[r.engine] || !changed(r, mid(r)) || no(`uploads: a changed build of ${r.engine}`),
    )
    .map((r) => ({
      ...r,
      spec: drafts(r),
      ...(r.engine === 'hyperflare' && LAB.test(r.notes ?? '')
        ? { user: r.user + OWN_SETUP, maker: LAB.exec(r.notes ?? '')![1] }
        : {}),
      hw: r.cls === 'UNIFIED' ? chipOf(r.chip ?? r.gpu) : cardOf(hw.gpus, r)?.id,
      url: `https://www.localmaxxing.com/en/runs/${r.id}`,
    }));
  const byHand = rd<HandFile>('data/by-hand.json'),
    skip = new Set(byHand.skip.map((s) => s.url)),
    hand = byHand.rows.map((r, i) => {
      const h = find(r.mem ? `${r.gpu}-${r.mem}gb` : r.gpu);
      if (!h) throw new Error(`by-hand.json row ${i}: no card ${r.gpu}`);
      return make(h, {
        id: `hand-${i}`,
        user: r.person ? `hand ${r.person}` : r.url,
        mid: r.model,
        engine: r.engine ?? 'llama.cpp',
        prompt: r.prompt ?? 512,
        n: r.n ?? 1,
        q: r.q,
        tps: r.tps,
        spec: !!r.draft,
        off: !!r.off,
        maker: r.recipe ? RECIPE : undefined,
        src: 'hand',
        url: r.url,
        at: r.at,
      });
    });
  const CHIPS: Record<string, string> = { gfx1151: 'strix-halo-128gb', gfx1201: 'r9700' }; // the llama.cpp team's two test machines
  const team = read<TeamRun>('.cache/ggml.json').map((r, i) => {
    const h = find(CHIPS[r.chip]);
    if (!h) throw new Error(`ggml.json row ${i}: no machine ${r.chip}`);
    return make(h, {
      id: `ggml-${i}`,
      user: 'ggml-org',
      mid: r.model,
      q: r.q,
      tps: r.tps,
      src: 'ggml',
      url: 'https://huggingface.co/buckets/ggml-org/install.sh-benches-data',
      at: r.at,
    });
  });
  const speed = read<SignedRun>('.cache/llmspeed.json')
    .map((r) => {
      if (r.runtime !== 'llama.cpp' || !/^chat|^agent/.test(r.workload) || !gguf(r.quant))
        return null;
      const m = RX.find(({ x }) => x.test(r.model.toLowerCase()))?.m;
      if (!m || !cur.models.some((x) => x.id === m.id)) return null;
      const h = find(
        (/^(RTX|RX) [^(]+?(?= \()/.exec(r.hardware)?.[0] ?? '').toLowerCase().replace(/ /g, '-'),
      );
      return h
        ? make(h, {
            id: r.run_id,
            user: 'llm-speed',
            mid: m.id,
            q: r.quant,
            tps: r.decode_tps,
            prompt: r.prompt_tokens,
            out: r.output_tokens,
            spec: /mtp-on/.test(r.model),
            src: 'llmspeed',
            at: r.date,
          })
        : no('llm-speed: card not listed');
    })
    .filter(isRun);
  // Basalt's own community list: everyone runs the same test, and sends in the file it writes. We take its chat figure, like everywhere else here.
  const bits = (q: string) => {
    const stq = /^STQ_P1_N(\d+)$/.exec(q)?.[1],
      exl = /EXL3-([\d.]+)$/.exec(q)?.[1];
    return stq ? `${+stq / 16} bpw` : exl ? `${exl} bpw` : q;
  };
  const club = read<BasaltRun>('.cache/basalt.json')
    .map((r): RawRun | null => {
      const m = cur.models.find((m) => r.model.toLowerCase().startsWith(m.id)),
        g = r.gpus[0],
        spark = g?.name === 'GB10';
      if (!m) return null;
      if (r.gpus.length > MOST) return no(`Basalt list: more than ${MOST} cards`);
      if (r.gpus.some((x) => x.name !== g.name)) return no('Basalt list: two different cards');
      if (!r.decode_conv_tps || !(r.decode_conv_tps > 0)) return no('Basalt list: no chat speed');
      if (!bitsOf(bits(r.quant))) return no('Basalt list: version not stated');
      const card = cardOf(hw.gpus, { gpu: g.name, vram: g.vram_gib });
      return {
        ...make(
          spark
            ? { u: { id: 'dgx-spark' }, uma: 128 }
            : { g: { id: card?.id ?? '', vram: g.vram_gib } },
          {
            id: r.path,
            user: `basalt ${r.submitter}`,
            mid: m.id,
            gpu: g.name,
            chip: spark ? 'GB10' : null,
            n: r.gpus.length,
            engine: 'basalt',
            q: bits(r.quant),
            tps: r.decode_conv_tps,
            spec: true,
            src: 'basalt',
            url: `https://github.com/jesdga95/basalt/blob/main/${r.path}`,
            at: r.date,
          },
        ),
        prose: r.decode_prose_tps,
        structured: r.decode_struct_tps,
      };
    })
    .filter(isRun);
  // oMLX's public list: the app runs one test, a prompt of 1,024 tokens, mostly code, and sends the result. On a novel instead, 18 matching setups ran at 1.02 times the speed, so both count. No names, so one kind of Mac counts as one person, however many runs it sent.
  const macs = read<OmlxRun>('.cache/omlx.json')
    .map((r) => {
      const m = cur.models.find((m) => m.id === r.mid),
        u = hw.unified.find((x) => x.id === r.hw);
      if (!m || !u) return no('oMLX list: model or Mac not listed');
      if (!(r.tps > 0)) return no('oMLX list: no speed');
      if (
        OTHER.test(r.model) ||
        /\bcoder\b/i.test(r.model) ||
        !new RegExp(m.match).test(r.model.toLowerCase())
      )
        return no('oMLX list: another size or a changed network');
      if (/offload|specprefill/i.test(r.how)) return no('oMLX list: experts read from the SSD');
      const name = r.model.replace(/^Qwen\d/i, '').replace(/oQh(\d)/i, 'oQ$1h'),
        q =
          /o?Q\d[\w.]*|(?<!\d_)\b\d(\.\d)?-?bit|[\d.]+ ?bpw/i.exec(name)?.[0] ??
          (/-\d+GB\b/i.test(name) ? '' : r.q);
      if (!bitsOf(q)) return no('oMLX list: version not stated');
      return make(
        { u, uma: r.mem },
        {
          id: r.id,
          user: `omlx ${r.chip} ${r.mem}`,
          mid: r.mid,
          engine: 'mlx',
          q,
          tps: r.tps,
          prompt: 1024,
          spec: /mtp|dflash|dspark|draft|specul/i.test(r.how),
          src: 'omlx',
          url: `https://omlx.ai/benchmarks/performance/${r.id}`,
          at: r.at,
        },
      );
    })
    .filter(isRun);
  // Reports of public posts. They name no author, so reports about one card on one day count as one person.
  const SLUG: Record<string, EngineId> = {
    'llama-cpp': 'llama.cpp',
    ollama: 'llama.cpp',
    'lm-studio': 'llama.cpp',
    vllm: 'vllm',
    sglang: 'sglang',
    mlx: 'mlx',
    omlx: 'mlx',
    basalt: 'basalt',
    strata: 'strata',
  };
  const posts = read<Report>('.cache/llamaperf-public.json')
    .map((r) => {
      const engine = SLUG[r.engine_slug];
      if (!engine) return no('posts: another engine');
      const f = r.model_family_slug,
        b = r.parameters_b,
        name = r.model,
        mid = OTHER.test(name)
          ? null
          : f === 'qwen3-8'
            ? b === 27
              ? 'qwen3.8-27b'
              : b === 125 || b === 122 || (b == null && /flash-next/i.test(name))
                ? 'qwen3.8-flash-next'
                : null
            : f === 'qwen4'
              ? b === 35 || /35B/.test(name)
                ? 'qwen4-35b'
                : null
              : f === 'muse' || f === 'muse-glimmer-1-5'
                ? /glimmer/i.test(name)
                  ? 'muse-glimmer-1.5'
                  : null
                : f === 'nanbeige4-3'
                  ? /\b3B\b/.test(name)
                    ? 'nanbeige4.3-3b'
                    : null
                  : f === 'minicpm5'
                    ? /\b15B\b/.test(name)
                      ? 'minicpm5-15b'
                      : null
                    : all.find((m) => m.llamaperf === f)?.id;
      if (!mid) return no('posts: another size or a changed network');
      if (r.gpu_count > MOST) return no(`posts: more than ${MOST} cards`);
      if (!(r.generation_tokens_per_second > 0)) return no('posts: no speed');
      if (!r.quant || !bitsOf(r.quant)) return no('posts: version not stated');
      if (r.run_kind === 'unknown') return no('posts: drafting or offloading not stated');
      if (engine === 'llama.cpp' && r.engine_slug !== 'llama-cpp' && !gguf(r.quant))
        return no('posts: LM Studio or Ollama without a GGUF file, so perhaps on MLX');
      if (skip.has(r.url)) return no('posts: read and left out');
      const text = r.notes,
        odd = [...ODD, ...(engine === 'llama.cpp' ? [] : ODD2)].find(([x]) => x.test(text));
      if (odd) return no(`posts: ${odd[1]}`);
      if (otherCount(text, r.gpu_count)) return no('posts: number of cards unclear');
      if (foreign(engine, r.quant)) return no('posts: a changed build of the engine');
      if (engine !== 'llama.cpp' && atPeak(text, r.generation_tokens_per_second))
        return no('posts: a peak, not an average');
      const h = find(r.hardware_slug);
      if (!h) return no('posts: card not listed');
      if (engine === 'basalt' && !ids.includes((h.u ?? h.g).id))
        return no('posts: Basalt on a card it does not support, so a changed build');
      return make(h, {
        engine,
        id: r.url,
        user: `post ${r.hardware_slug} ${r.reported_on}`,
        mid,
        n: r.gpu_count,
        q: r.quant,
        tps: r.generation_tokens_per_second,
        spec: r.run_kind === 'speculative' || (engine === 'basalt' && r.run_kind !== 'plain'), // Basalt drafts unless told not to
        off: weightsInRam(r.off, text),
        prompt: r.prompt || 512,
        src: 'posts',
        url: r.url,
        at: r.reported_on,
      });
    })
    .filter(isRun);
  // Tables published under an open licence. The same people often upload elsewhere too; measure.ts drops what turns out to be a copy.
  const tables = read<OpenRow>('.cache/open.json')
    .map((r) => {
      const name = r.model.toLowerCase().replace(/[\s_]+/g, '-'),
        m = RX.find(({ x }) => x.test(name))?.m;
      if (!m) return null;
      if (OTHER.test(`${r.model} ${r.q}`))
        return no('open tables: another size or a changed network');
      if (skip.has(r.url)) return no('open tables: read and left out');
      const engine = NAMED.find(([x]) => x.test(r.engine))?.[1],
        said = plainly(`${r.engine} ${r.note}`, m.id),
        odd = [
          ...ODD3.slice(0, 1),
          ...ODD,
          ...ODD3.slice(1),
          ...(engine === 'llama.cpp' ? [] : ODD2),
        ].find(([x]) => x.test(said));
      if (odd) return no(`open tables: ${odd[1]}`);
      if (!engine) return no('open tables: another engine');
      if (
        m.id.startsWith('mistral-5') &&
        engine === 'vllm' &&
        /trunk/i.test(r.q) &&
        !/\(stock\)/i.test(r.q)
      )
        return no('open tables: a changed build of the engine');
      const h = machineIn(hw, r.hw, r);
      if (!h) return no('open tables: card not listed, or two different ones');
      if (h.n > MOST) return no(`open tables: more than ${MOST} cards`);
      if (otherCount(said, h.n)) return no('open tables: number of cards unclear');
      if (!bitsOf(r.q)) return no('open tables: version not stated');
      if (foreign(engine, r.q)) return no('open tables: a changed build of the engine');
      if (engine === 'basalt' && !ids.includes(h.id))
        return no('open tables: Basalt on a card it does not support, so a changed build');
      // One tester lists the speed on code and gives prose in the note. Drafting helps code most, so take the middle.
      const prose = /measuredlocally/.test(r.user) && /\bprose ([\d.]+)/.exec(r.note)?.[1];
      return make(h.unified ? { u: h, uma: h.mem } : { g: { id: h.id, vram: h.mem } }, {
        engine,
        id: r.id,
        user: `${r.src} ${r.user}`,
        mid: m.id,
        n: h.n,
        q: r.q,
        tps: prose ? (r.tps + +prose) / 2 : r.tps,
        prompt: r.prompt || 512,
        spec: r.spec ?? (ALWAYS.includes(engine) || /\+ ?(DSpark|DFlash|MTP)\b/i.test(r.engine)),
        maker: MAKERS[r.user],
        off:
          !!r.off ||
          IN_RAM.test(said) ||
          /\b(offload|experts? (on|in) (the )?(cpu|ram)|cpu-moe|ram experts)/i.test(said),
        peak: r.peak ?? null,
        src: 'open',
        from: r.src,
        url: r.url,
        at: r.at ?? '2026-12-01',
      });
    })
    .filter(isRun);
  // One post can reach us twice. The hand-checked copy wins, then the first report.
  const key = (r: RawRun) => [r.engine, r.mid, r.hw, r.n, r.spec, r.off, tierOf(r.q)].join('|'),
    seen = new Map(hand.map((r) => [r.id, r])),
    same = (a: RawRun, b: RawRun) => key(a) === key(b) && Math.abs(a.tps / b.tps - 1) < 0.005;
  for (const r of posts)
    if (r.prompt > MAX_PROMPT) no('posts: a very long prompt');
    else if ([...seen.values()].some((s) => same(s, r))) no('posts: seen twice');
    else seen.set(r.id, r);
  const runs = [
    ...uploads,
    ...seen.values(),
    ...team,
    ...speed,
    ...club,
    ...macs,
    ...tables,
  ].filter((r) => {
    if (r.prompt > MAX_PROMPT) return no((r.src ?? 'uploads') + ': a very long prompt');
    const s = r.engine === 'llama.cpp' && r.src !== 'hand' && since[mid(r)];
    return !s || r.at >= s || no('older than the llama.cpp build that fixed its speed');
  });
  for (const r of runs)
    if (['vllm', 'sglang'].includes(r.engine) && RELEASED[mid(r)]?.test(r.q ?? '')) r.q = 'Release';
  return { runs, left };
}
