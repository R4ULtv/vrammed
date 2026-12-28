// Benchmark tables that people and sites publish under an open licence, read into one plain shape. sources.ts then puts every row through the same rules as the other sources.
// One entry per publisher: licence, what to download, and how to read a row. Nothing here is estimated: a row without a measured speed is dropped.
import type { OpenRow } from './types.ts';

/** What a publisher's row gives. The rest is filled in by `open`. */
type Partly = Pick<OpenRow, 'id' | 'hw' | 'engine' | 'q'> &
  Partial<Omit<OpenRow, 'tps' | 'user' | 'model'>> & {
    model?: string;
    user?: string | null;
    tps: number | null;
  };
export interface OpenSource {
  id: string;
  name: string;
  licence: string;
  page: string;
  files: string[];
  /** Gets the text of the files, in the same order. */
  read: (texts: string[]) => Partly[];
}
/** A line of GPUwerk's file. */
interface ChatRun {
  model: string;
  engine: string;
  precision: string;
  concurrency: number;
  failed_requests: number;
  decode_mean_tok_s: number;
  drafting: string;
  date: string;
}
/** A row of GEEKOM's table. */
interface MiniPc {
  model: string;
  processor: string;
  memory_gb: number;
  deployment: string;
  acceleration: string;
  input_tokens_nominal: number;
  decode_tokens_per_s: number;
}
/** A line of WeyAr's files. */
interface Repeated {
  ok: boolean;
  row: string;
  decode_med: number;
  tests?: { draft_acc_pct: number }[];
}

const HF = (set: string, file: string) =>
    `https://huggingface.co/datasets/${set}/resolve/main/${file}`,
  page = (set: string) => `https://huggingface.co/datasets/${set}`;
/** CSV with quoted fields. */
export function csv(t: string): Record<string, string>[] {
  const out: string[][] = [];
  let row: string[] = [],
    c = '',
    q = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) {
      if (x !== '"') c += x;
      else if (t[i + 1] === '"') {
        c += '"';
        i++;
      } else q = false;
    } else if (x === '"') q = true;
    else if (x === ',') {
      row.push(c);
      c = '';
    } else if (x === '\n') {
      row.push(c.replace(/\r$/, ''));
      out.push(row);
      row = [];
      c = '';
    } else c += x;
  }
  if (c || row.length) {
    row.push(c);
    out.push(row);
  }
  const head = out.shift() ?? [];
  return out
    .filter((r) => r.length > 1)
    .map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}
const lines = <T>(t: string) =>
    t
      .trim()
      .split('\n')
      .map((x) => JSON.parse(x) as T),
  num = (x: string | undefined) => (x === '' || x == null ? null : +x);
/** How long the prompt was, where the text says so. "262K ctx" or "1M" alone is the space set aside, not the prompt, so it gives nothing. */
export const promptIn = (t: string) => {
  const m =
    /([\d.,]+) ?(k)?[- ]?(?:tokens?)?[- ](?:prompts?|occupied|filled)\b/i.exec(t) ??
    /\bdepth (?:of )?([\d.,]+) ?(k)?/i.exec(t) ??
    /\bpp([\d,]+)()/i.exec(t) ??
    /^([\d.,]+) ?(k)? tokens/i.exec(t);
  return m ? parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1024 : 1) : null;
};
/** Who measured it: the site, or the account on GitHub, Hugging Face or Reddit. */
const who = (u: string) => {
  try {
    const x = new URL(u),
      p = x.pathname.split('/').filter(Boolean);
    return /github\.com|huggingface\.co/.test(x.hostname)
      ? `${p[0] === 'datasets' ? p[1] : p[0]}`.toLowerCase()
      : /reddit|youtu/.test(x.hostname)
        ? u
        : /^(www\.)?(x|twitter)\.com$/.test(x.hostname)
          ? `x ${p[0]}`.toLowerCase()
          : x.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

export const OPEN: OpenSource[] = [
  // Copies speeds out of public posts, one link each, and says it re-read every one. Rows copied from lists we read ourselves are left out here.
  {
    id: 'rigbase',
    name: 'RigBase',
    licence: 'CC BY 4.0',
    page: page('rigbase/rigbase-local-llm-benchmarks'),
    files: [HF('rigbase/rigbase-local-llm-benchmarks', 'builds.csv')],
    read: ([t]) =>
      csv(t)
        .filter(
          (r) =>
            r.source_checked_by_rigbase === 'yes' &&
            !/omlx\.ai|localmaxxing\.com|llamaperf\.com|llm-speed\.com|doesitrunlocal\.com|rapidmlx\.com|jesdga95\/basalt/.test(
              r.source,
            ),
        )
        .map((r, i) => ({
          id: `${r.build_slug}-${i}`,
          user: who(r.source),
          url: r.source,
          model: r.model,
          hw: r.gpus,
          mem: num(r.vram_gb),
          engine: r.engine,
          q: r.quant,
          tps: num(r.tps),
          // A tester of a drafter lists the plain speed next to the drafted one, and both rows name the drafter.
          spec:
            !!r.spec_decode && r.spec_decode !== 'none' && !/^plain decode/i.test(r.how_measured),
          prompt: promptIn(r.context),
          note: `${r.how_measured} ${r.context}`,
          at: /(\d{4}-\d\d-\d\d)/.exec(r.how_measured)?.[1],
        })),
  },
  // llama-bench on the publisher's own machines. "context_depth" rows with a filled context are left out.
  {
    id: 'khadim',
    name: 'llama-bench on consumer GPUs',
    licence: 'CC BY 4.0',
    page: page('khadim-hussain/llama-bench-consumer-gpus'),
    files: [HF('khadim-hussain/llama-bench-consumer-gpus', 'data/measurements.csv')],
    read: ([t]) => {
      // It also tries fewer and fewer layers on the card. Of those only the fastest counts, and only where the whole model did not fit.
      const L = csv(t)
          .filter((r) => r.context_depth === '0' && r.concurrency === '1')
          .map((row) => ({ row, part: +row.n_cpu_moe > 0 || +row.n_gpu_layers < 99 })),
        same = (a: Record<string, string>, b: Record<string, string>) =>
          a.model_raw === b.model_raw && a.hardware === b.hardware;
      return L.filter(
        (r) =>
          !r.part ||
          !L.some((x) => same(x.row, r.row) && (!x.part || +x.row.tg_tps > +r.row.tg_tps)),
      ).map(({ row: r, part }, i) => ({
        id: i,
        model: r.model,
        hw: r.hardware,
        mem: num(r.vram_gb),
        n: num(r.gpu_count),
        engine: r.engine,
        q: r.quant,
        tps: num(r.tg_tps),
        off: part,
        peak: +r.peak_vram_mib / 1024 || null,
        at: r.retrieved,
      }));
    },
  },
  {
    id: 'advisor',
    name: 'Local LLM Advisor',
    licence: 'CC BY 4.0',
    page: page('LocalLLMAdvisor/local-llm-advisor-benchmarks'),
    files: ['own_measurements.csv', 'strata_measurements.csv'].map((f) =>
      HF('LocalLLMAdvisor/local-llm-advisor-benchmarks', f),
    ),
    read: ([a, b]) => [
      ...csv(a)
        .filter((r) => +r.depth === 0 && +r.tg_n >= 64)
        .map((r, i) => ({
          id: i,
          model: r.model,
          hw: r.device_raw,
          n: num(r.device_count),
          engine: r.engine,
          q: r.quant,
          tps: num(r.tg_tps),
          off: +r.ngl < 99,
          at: r.date,
        })),
      ...csv(b).map((r, i) => ({
        id: `s${i}`,
        model: r.model,
        hw: r.device_raw,
        n: 1,
        engine: 'strata',
        q: r.quant,
        tps: num(r.tg_tps),
        spec: r.mtp !== 'off',
        prompt: num(r.prompt_tokens),
        at: r.date,
      })),
    ],
  },
  {
    id: 'gpuwerk',
    name: 'GPUwerk',
    licence: 'CC BY 4.0',
    page: page('gpuwerkcom/dgx-spark-vllm-benchmarks'),
    files: [HF('gpuwerkcom/dgx-spark-vllm-benchmarks', 'data/chat_runs.jsonl')],
    read: ([t]) =>
      lines<ChatRun>(t)
        .filter((r) => r.concurrency === 1 && !r.failed_requests)
        .map((r, i) => ({
          id: i,
          model: r.model,
          hw: 'DGX Spark',
          n: 1,
          engine: r.engine,
          q: r.precision,
          tps: r.decode_mean_tok_s,
          spec: r.drafting !== 'none',
          at: r.date,
        })),
  },
  // A maker of mini PCs, testing its own. The engine is only named where it is not llama.cpp.
  {
    id: 'geekom',
    name: 'GEEKOM',
    licence: 'CC BY 4.0',
    page: page('geekom-ai/a9-mega-local-llm-benchmarks'),
    files: [
      'https://datasets-server.huggingface.co/rows?dataset=geekom-ai%2Fa9-mega-local-llm-benchmarks&config=default&split=train&offset=0&length=100',
    ],
    read: ([t]) =>
      (JSON.parse(t) as { rows: { row: MiniPc }[] }).rows
        .map((x) => x.row)
        .filter((r) => !/node/i.test(r.deployment) && r.input_tokens_nominal <= 4096)
        .map((r, i) => ({
          id: i,
          model: r.model,
          hw: r.processor,
          mem: r.memory_gb,
          n: 1,
          engine: /strata/i.test(r.deployment) ? 'strata' : 'llama.cpp',
          q: r.model,
          tps: r.decode_tokens_per_s,
          spec: /^yes/i.test(r.acceleration),
          prompt: r.input_tokens_nominal,
          off: /SSD/.test(r.deployment),
          at: '2026-11-11',
        })),
  },
  {
    id: 'doesitrun',
    name: 'Does It Run Local',
    licence: 'CC BY 4.0',
    page: page('DoesItRunLocal/measured-local-llm-benchmarks'),
    files: [HF('DoesItRunLocal/measured-local-llm-benchmarks', 'benchmarks.csv')],
    read: ([t]) =>
      csv(t)
        .filter((r) => r.streams === '1')
        .map((r) => ({
          id: r.id,
          url: r.receipt_url,
          model: r.model,
          hw: r.hardware_full,
          mem: num(/(\d+) ?GiB/.exec(r.hardware_full)?.[1]),
          engine: r.engine,
          q: r.quant,
          tps: num(r.tok_s),
          peak: num(r.peak_memory_gib),
          note: `${r.method_family} ${r.decode_method}`,
          spec: /mtp|draft|spec/i.test(`${r.engine} ${r.decode_method}`) || null,
          at: r.run_date,
        })),
  },
  // One person's RTX 3090, 5060 Ti and 5090. They also upload to LocalMaxxing, so many rows turn out to be copies.
  {
    id: 'ronb',
    name: 'Local LLM Hardware Benchmark Hub',
    licence: 'Apache 2.0',
    page: page('ronburgundyswanson/local-llm-hardware-benchmarks-data'),
    files: [HF('ronburgundyswanson/local-llm-hardware-benchmarks-data', 'data/benchmarks.csv')],
    read: ([t]) =>
      csv(t).flatMap((r) =>
        ['r1', 'c1'].map((k) => ({
          id: `${r.id}-${k}`,
          model: r.model_family,
          hw: r.hardware_tier,
          n: num(r.gpu_count),
          mem: +r.vram_gb / (num(r.gpu_count) || 1),
          engine: `${r.engine} ${r.checkpoint}`,
          q: r.precision,
          tps: num(r[`lmx_${k}_tps`]),
          spec: !!r.drafter && !/^(none|no|-)/i.test(r.drafter),
          note: `${r.name} ${r.best_for}`,
          at: r.verified_date,
        })),
      ),
  },
  // One Windows machine with an RTX 5090. Each engine started three times per setup; the median of the long answers counts.
  {
    id: 'weyar',
    name: 'WeyAr',
    licence: 'CC BY 4.0',
    page: page('WeyAr/benchmarks-local-llm'),
    files: [
      'strata_v0231_speed_results_2026-12-17.jsonl',
      'results_basalt_v073.jsonl',
      'raw/strata_v0238_speed_results_2026-12-23.jsonl',
    ].map((f) => HF('WeyAr/benchmarks-local-llm', f)),
    read: (T) =>
      T.flatMap((t, k) =>
        lines<Repeated>(t)
          .filter((r) => r.ok && r.decode_med > 0)
          .map((r, i) => ({
            id: `${k}-${i}`,
            model: r.row,
            hw: 'RTX 5090',
            mem: 32,
            n: 1,
            engine: k === 1 ? 'basalt' : 'strata',
            q: r.row,
            tps: r.decode_med,
            spec: r.tests?.some((x) => x.draft_acc_pct > 0) ?? k === 1,
            at: ['2026-12-17', '2026-12-12', '2026-12-23'][k],
          })),
      ),
  },
];
/** Downloads one publisher's files and returns rows in the common shape. */
export async function open(
  o: OpenSource,
  get: (url: string) => Promise<Response>,
): Promise<OpenRow[]> {
  const T = await Promise.all(o.files.map(async (f) => (await get(f)).text()));
  return o
    .read(T)
    .filter((r): r is Partly & { model: string; tps: number } => !!r.model && (r.tps ?? 0) > 0)
    .map((r) => ({
      src: o.id,
      page: o.page,
      ...r,
      id: `${o.id}-${r.id}`,
      user: r.user ?? o.id,
      url: r.url ?? o.page,
      note: (r.note ?? '').slice(0, 400),
    }));
}
