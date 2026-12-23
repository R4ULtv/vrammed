// Works out how much quality compression costs, from the Hugging Face "Local LLM Leaderboard", which runs agent benchmarks on the compressed files themselves.
// Writes data/quality-tests.json. What we expected before these tests is in data/quality-loss.json, by hand, and still counts.
import fs from 'node:fs';

import { tier } from '../src/lib/engine.ts';
import type {
  LossFile,
  LossRow,
  ModelsFile,
  QualityFile,
  TestedLoss,
  Tier,
  Tiers,
} from '../src/lib/types.ts';
import { at, read, today } from './files.ts';

const PAGE = 'https://huggingface.co/spaces/OpenEvals/local-llm-leaderboard',
  EPOCH = 'https://epoch.ai/data/edi_scores.csv';
/** The models listed here, by the name the leaderboard gives them. */
const NAMES: [RegExp, string][] = [
  [/^Qwen4-35B-A3B$/, 'qwen4-35b'],
  [/^DeepSeek-V4\.1-Flash$/, 'deepseek-v4.1-flash'],
  [/^Muse.Glimmer.1\.5/, 'muse-glimmer-1.5'],
  [/^Inkling 2 Mini$/, 'inkling-2-mini'],
  [/^Qwen3\.8-Flash-Next$/, 'qwen3.8-flash-next'],
  [/^NemoChonk-Nano-95B-A7B$/, 'mistral-5-nano'],
];
/** Who made the file: the lab itself, or someone who only compressed it. Fine-tunes, versions changed to refuse less, and files trained again for low bits are other models. */
const PLAIN =
  /^(Qwen|deepseek-ai|thinkingmachines|unsloth|nvidia|Mia-AiLab|ISTA-DASLab|Jundot|RadixArk)$/;
const LEVELS = ['Q4', 'Q3', 'Q2', 'Q1'] as const;
type Level = (typeof LEVELS)[number];

interface Entry {
  model: string;
  org: string;
  family: string;
  quant: string;
  harness: string;
  reasoning_effort: string;
  passed?: number;
  total?: number;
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
interface Estimate {
  x: number;
  v: number;
}

const get = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};
const rows = async (file: string) =>
  ((await (await get(`${PAGE}/resolve/main/${file}.json`)).json()) as { rows: Entry[] }).rows;
const [swe, tb21, tb41, edi] = await Promise.all([
  rows('results'),
  rows('tb21'),
  rows('tb41'),
  get(EPOCH).then((r) => r.text()),
]);
/** How fast Terminal-Bench scores move with ability, by Epoch. DeepSWE is not in its list, so it counts like this one: both are agents at work on code. */
const slope = Number(/^Terminal Bench,.*,([\d.]+)\s*$/m.exec(edi)?.[1]);
if (!(slope > 0.05 && slope < 0.5)) throw new Error(`Epoch's slope reads ${slope}`);

/** The version of a file. EXL3 ones go by their bits a weight, which some lists give only in the full name. */
const version = (e: Entry) => /EXL3 [\d.]+ bpw/.exec(e.model)?.[0] ?? e.quant;
const level = (q: string): Tier => {
  const bits = /([\d.]+) bpw/.exec(q)?.[1];
  return bits ? (`Q${Math.round(+bits)}` as Tier) : tier(q);
};
const result = (e: Entry, test: string, passed: number, total: number): Result[] => {
  const id = NAMES.find(([r]) => r.test(e.family))?.[1];
  if (!id || !PLAIN.test(e.org) || e.reasoning_effort !== 'default' || /1M ctx/.test(e.model))
    return [];
  const p = (passed + 0.5) / (total + 1);
  // What the lab itself serves is the full model, whatever its format
  const own = /\(API/.test(e.model);
  return [
    {
      id,
      test,
      file: version(e),
      level: own ? 'full' : level(version(e)),
      x: Math.log(p / (1 - p)),
      v: 1 / (total * p * (1 - p)),
    },
  ];
};
const all = [
  ...swe.flatMap((e) => result(e, `DeepSWE, ${e.harness}`, e.passed!, e.total!)),
  ...tb21.flatMap((e) =>
    e.tb21_score == null ? [] : result(e, 'Terminal-Bench 2.1', e.tb21_score * 0.88, 88),
  ),
  ...tb41.flatMap((e) =>
    e.tb41_score == null ? [] : result(e, 'Terminal-Bench 4.1', e.tb41_score / 2, 50),
  ),
];
/** Two estimates of one thing, the surer one counting more. */
const blend = (a: Estimate, b: Estimate): Estimate => {
  const v = 1 / (1 / a.v + 1 / b.v);
  return { x: v * (a.x / a.v + b.x / b.v), v };
};
const mean = (l: Estimate[]): Estimate => ({
  x: l.reduce((s, r) => s + r.x, 0) / l.length,
  v: l.reduce((s, r) => s + r.v, 0) / l.length ** 2,
});
/** Several estimates of one thing, the surer ones counting more. Where they disagree more than chance allows, the answer is less sure. */
const pool = (l: Estimate[]): Estimate => {
  const w = l.reduce((s, r) => s + 1 / r.v, 0),
    x = l.reduce((s, r) => s + r.x / r.v, 0) / w,
    chi = l.reduce((s, r) => s + (r.x - x) ** 2 / r.v, 0);
  return { x, v: Math.max(1, chi / Math.max(1, l.length - 1)) / w };
};

const { models } = read<ModelsFile>('data/models.json'),
  by = Object.fromEntries(models.map((m) => [m.id, m])),
  before = read<LossFile>('data/quality-loss.json').sizes.at(-1)!.tiers,
  // The ranges in the file hold about 8 in 10 cases
  Z = 1.28,
  expected = (q: Tier): Estimate => {
    const [low, mid, high] = before[q] ?? before.Q2;
    return { x: mid, v: ((high - low) / 2 / Z) ** 2 };
  },
  /** These tests are all of one kind, an agent at work on code. Other skills may suffer more, or less, so no result counts as surer than a point either way. */
  KIND = 1,
  /** Models differ at least this much from each other, in points, however alike a few of them look. */
  APART = 0.5;
const ids = [...new Set(all.map((r) => r.id))],
  tests = [...new Set(all.map((r) => r.test))];
/** Points a model lost at one level, against its fuller versions on the same benchmark. */
const lost = (id: string, q: Tier, against: Tier[]): Estimate | null => {
  const l = tests.flatMap((t) => {
    const mine = all.filter((r) => r.id === id && r.test === t),
      a = mine.filter((r) => r.level === q),
      b = mine.filter((r) => against.includes(r.level));
    if (!a.length || !b.length) return [];
    const [x, y] = [mean(a), mean(b)];
    return [{ x: (y.x - x.x) / slope, v: (x.v + y.v) / slope ** 2 }];
  });
  return l.length ? pool(l) : null;
};
/** What to expect of a model nobody tested: the average, and how far one model can be from it. */
interface Usual {
  x: number;
  v: number;
  spread: number;
}
const usual = {} as Record<Level, Usual>,
  seen = {} as Record<Level, Map<string, Estimate>>;
for (const q of LEVELS) {
  const m = (seen[q] = new Map<string, Estimate>());
  for (const id of ids) {
    const full = lost(id, q, ['full', 'Q8']),
      part = full || q === 'Q4' ? null : lost(id, q, ['Q4']);
    if (full) m.set(id, full);
    // Nobody tested its full version: compare with 4-bit, and add what 4-bit usually costs
    else if (part) m.set(id, { x: part.x + usual.Q4.x, v: part.v + usual.Q4.v + usual.Q4.spread });
  }
  // Only the experts of a mixture are compressed this hard, so ordinary models say little about them, and the other way round
  const l = [...m].flatMap(([id, r]) => (by[id]!.moe ? [r] : [])),
    w = l.map((r) => 1 / r.v),
    W = w.reduce((a, b) => a + b, 0),
    p = pool(l),
    chi = l.reduce((s, r) => s + (r.x - p.x) ** 2 / r.v, 0),
    real = (chi - (l.length - 1)) / (W - w.reduce((a, b) => a + b * b, 0) / W),
    spread = Math.max(APART ** 2, l.length > 1 ? real : 0),
    tested = pool(l.map((r) => ({ x: r.x, v: r.v + spread })));
  usual[q] = { ...blend({ x: tested.x, v: tested.v + KIND ** 2 }, expected(q)), spread };
}
/** A smaller file never does better than a bigger one: where the tests say so, both get the average. */
const falling = (l: Estimate[]): Estimate[] => {
  const out: { x: number; w: number; n: number }[] = [];
  for (const r of l) {
    out.push({ x: r.x, w: 1 / r.v, n: 1 });
    for (let b = out.at(-1)!, a = out.at(-2); a && a.x > b.x; b = out.at(-1)!, a = out.at(-2))
      out.splice(-2, 2, { x: (a.x * a.w + b.x * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n });
  }
  return out.flatMap((g) => Array<number>(g.n).fill(g.x)).map((x, i) => ({ x, v: l[i]!.v }));
};
const r1 = (x: number) => Math.round(Math.max(0, x) * 10) / 10,
  row = (r: Estimate, basis: LossRow[3]): LossRow => [
    r1(r.x - Z * Math.sqrt(r.v)),
    r1(r.x),
    r1(r.x + Z * Math.sqrt(r.v)),
    basis,
  ],
  /** Nothing above 4-bit was tested, so those rows stay, but never lose more than 4-bit does. */
  above = (q4: LossRow) =>
    Object.fromEntries(
      (['Q8', 'Q6', 'Q5'] as const).map((q) => {
        const [low, mid, high, basis] = before[q]!;
        return [q, [Math.min(low, q4[0]), Math.min(mid, q4[1]), Math.min(high, q4[2]), basis]];
      }),
    ) as Tiers,
  table = (l: Estimate[], tested: (q: Level) => boolean): Tiers => {
    const t = Object.fromEntries(
      falling(l).map((r, i) => [LEVELS[i]!, row(r, tested(LEVELS[i]!) ? 'tested' : 'measured')]),
    ) as Record<Level, LossRow>;
    return { ...above(t.Q4), ...t };
  };
const one = (id: string): Estimate[] =>
  LEVELS.map((q) => {
    const u = by[id]!.moe ? usual[q] : { ...expected(q), spread: 0 },
      own = seen[q].get(id),
      like = { x: u.x, v: u.v + u.spread };
    return own ? blend({ x: own.x, v: own.v + KIND ** 2 }, like) : like;
  });
const file: QualityFile = {
  page: PAGE,
  read: today(),
  slope: Math.round(slope * 1000) / 1000,
  moe: table(
    LEVELS.map((q) => ({ x: usual[q].x, v: usual[q].v + usual[q].spread })),
    () => false,
  ),
  models: Object.fromEntries(
    ids.map((id): [string, TestedLoss] => [
      id,
      {
        files: [
          ...new Set(all.flatMap((r) => (r.id === id && r.level !== 'full' ? [r.file] : []))),
        ],
        tiers: table(one(id), (q) => seen[q].has(id)),
      },
    ]),
  ),
};
fs.writeFileSync(at('data/quality-tests.json'), JSON.stringify(file, null, 1));
console.log(`Read ${all.length} results of ${ids.length} models on ${tests.join('; ')}`);
const show = (t: Tiers) =>
  LEVELS.map((q) => `${q} ${t[q]!.slice(0, 3).join('/')}${t[q]![3] === 'tested' ? '*' : ''}`).join(
    '  ',
  );
console.log('expected before'.padEnd(20), show(before));
console.log('mixtures now'.padEnd(20), show(file.moe));
for (const [id, m] of Object.entries(file.models))
  if (m) console.log(id.padEnd(20), show(m.tiers), '|', m.files.join(', '));
