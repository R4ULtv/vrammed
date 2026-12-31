// Only compare a file with a baseline that ran the same tasks with the same agent and effort.
import { tier } from '../src/lib/engine.ts';
import type { Tier } from '../src/lib/types.ts';

/** The models listed here, by the name the leaderboard gives them. */
const NAMES: [RegExp, string][] = [
  [/^Qwen4-35B-A3B$/, 'qwen4-35b'],
  [/^DeepSeek-V4\.1-Flash$/, 'deepseek-v4.1-flash'],
  [/^Muse[ -]Glimmer[ -]1\.5(?:-30B)?$/, 'muse-glimmer-1.5'],
  [/^Inkling 2 Mini$/, 'inkling-2-mini'],
  [/^Qwen3\.8-Flash-Next$/, 'qwen3.8-flash-next'],
  [/^NemoChonk-Nano-95B-A7B$/, 'mistral-5-nano'],
  [/^Nanbeige4\.3-3B$/, 'nanbeige4.3-3b'],
];
/** Who made the file: the lab itself, or someone who only compressed it. Fine-tunes, versions changed to refuse less, and files trained again for low bits are other models. */
const PLAIN =
  /^(Qwen|deepseek-ai|thinkingmachines|unsloth|nvidia|Mia-AiLab|ISTA-DASLab|Jundot|RadixArk|Nanbeige)$/;
export interface Entry {
  model: string;
  org: string;
  family: string;
  quant: string;
  harness: string;
  reasoning_effort: string;
  passed?: number;
  total?: number;
  graded_tasks?: number | null;
  tb21_status?: string;
  tb21_total?: number;
  tb21_scored?: number;
  tb41_status?: string;
  tb41_total?: number;
  tb41_scored?: number;
  tb21_score?: number | null;
  tb41_score?: number | null;
}
/** One file on one benchmark: the log-odds of its pass rate, and how uncertain that is. */
interface Result {
  id: string;
  test: string;
  file: string;
  level: Tier;
  x: number;
  v: number;
}
/** The version of a file. EXL3 ones go by their bits a weight, which some lists give only in the full name. */
const version = (e: Entry) => /EXL3 [\d.]+ bpw/.exec(e.model)?.[0] ?? e.quant;
const level = (q: string): Tier => {
  const bits = /([\d.]+) bpw/.exec(q)?.[1];
  return bits ? (`Q${Math.round(+bits)}` as Tier) : tier(q);
};

type Benchmark = 'results' | 'tb21' | 'tb41';
const tasks = { results: 113, tb21: 88, tb41: 50 };

function result(e: Entry, bench: Benchmark): Result[] {
  const id = NAMES.find(([r]) => r.test(e.family))?.[1];
  if (
    !id ||
    !PLAIN.test(e.org) ||
    !e.harness ||
    !e.reasoning_effort ||
    /1M ctx|uncensored|abliterated|super-adapter/i.test(e.model)
  )
    return [];

  const total = tasks[bench];
  let passed: number;
  if (bench === 'results') {
    // Older, completed DeepSWE runs omit graded_tasks.
    if (
      e.total !== total ||
      (e.graded_tasks != null && e.graded_tasks !== total) ||
      e.passed == null ||
      !Number.isInteger(e.passed)
    )
      return [];
    passed = e.passed;
  } else {
    const score = e[`${bench}_score`];
    if (
      e[`${bench}_status`] !== 'done' ||
      e[`${bench}_total`] !== total ||
      e[`${bench}_scored`] !== total ||
      score == null ||
      !Number.isFinite(score)
    )
      return [];
    passed = (score * total) / 100;
  }
  if (passed < 0 || passed > total) return [];
  const file = version(e);
  if (!/Q[1-8]|BF16|F16|FP8|(?:NV|MX)?FP4|[\d.]+ bpw/.test(file)) return [];
  const p = (passed + 0.5) / (total + 1);
  return [
    {
      id,
      test: [bench, e.harness, e.reasoning_effort].join(', '),
      file,
      level: /\(API/.test(e.model) ? 'full' : level(file),
      x: Math.log(p / (1 - p)),
      v: 1 / (total * p * (1 - p)),
    },
  ];
}

export function comparisons(bench: Benchmark, entries: Entry[]): Result[] {
  const data = entries.flatMap((e) => result(e, bench));
  const groups = Object.groupBy(data, (r) => r.id + '|' + r.test);
  const matched = Object.values(groups).flatMap((group) => {
    if (!group) return [];
    const full = group.some((r) => r.level === 'full' || r.level === 'Q8');
    const four = group.some((r) => r.level === 'Q4');
    const lower = group.some((r) => ['Q1', 'Q2', 'Q3'].includes(r.level));
    return (full && (four || lower)) || (four && lower) ? group : [];
  });
  if (!matched.length)
    throw new Error(bench + ': no complete comparisons with a matching baseline');
  return matched;
}
