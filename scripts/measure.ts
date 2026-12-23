// Groups real runs by model, card and engine into data/measured.json, and learns how much faster each engine is than plain llama.cpp.
// Raw runs stay in .cache/; only medians, counts and factors are written.
import fs from 'node:fs';

import { type Place, type Setting, place, speed } from '../src/lib/engine.ts';
import { bitsOf, predict, tierOf } from '../src/lib/run.ts';
import type {
  Calibration,
  EngineId,
  EnginesFile,
  Factor,
  Factors,
  HardwareFile,
  Machine,
  MeasuredFile,
  Misses,
  Quant,
  Run,
  Span,
  Tier,
} from '../src/lib/types.ts';
import { at, read, today } from './files.ts';
import { loadRuns } from './sources.ts';
import type { CurationFile, FullModel, RawRun } from './types.ts';

/** One run of a setup. `x`: its speed next to our maths for plain llama.cpp (log). */
interface Timed extends Pick<RawRun, 'tps' | 'url' | 'prose' | 'structured'> {
  x: number;
}
/** A setup's runs, by person. */
type ByPerson = Map<string, Timed[]>;
/** One person's result on a setup, to learn the engine factors from. */
interface Vote {
  user: string;
  model: string;
  moe: boolean;
  engine: EngineId;
  draft: boolean;
  n: number;
  x: number;
}

const cur = read<CurationFile>('data/curation.json'),
  models = read<FullModel[]>('.cache/models-full.json'),
  listed = new Set(cur.models.map((m) => m.id)),
  hw = read<HardwareFile>('data/hardware.json'),
  cal = read<Calibration>('data/calibration.json'),
  { packs, engines } = read<EnginesFile>('data/engines.json'),
  isEngine = (e: string): e is EngineId => Object.hasOwn(engines, e);
const RX = Object.fromEntries(
  [...cur.models, ...cur.reference].map((m) => [m.id, new RegExp(m.match)]),
);
const med = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y),
      n = s.length;
    return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN;
  },
  rank = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.round(p * (a.length - 1))];
/** Does the model stay in the card's own memory? The figures of runs that spill into system RAM are kept apart. */
const spills = (
  r: RawRun,
  e: EngineId,
  m: FullModel,
  g: Machine,
  p: Place | null,
  v: Quant,
  b: number,
): boolean => {
  const n = r.n || 1,
    near = <T extends { bits: number }>(a: T[] | undefined) =>
      a?.length
        ? a.reduce((x, y) => (Math.abs(y.bits - b) < Math.abs(x.bits - b) ? y : x))
        : undefined;
  if (e === 'tensorfold') return r.off;
  if (e === 'mlx') {
    const f = near(m.mlx);
    return r.off || (!!f && f.gb - f.cpuOnly > g.vram * n * 1.073741824);
  }
  const pack = e === 'basalt' ? near(packs[m.id]) : undefined;
  if (pack) return pack.vram + 1 > g.vram * n || /expert streaming/i.test(r.flags);
  const byHand =
    r.off ||
    /cpu-moe|ncmoe|n-cpu|override-tensor(?!.*(ple|per_layer|ngram))|ngl [1-3]?[0-9]\b/i.test(
      r.flags,
    );
  return !p || byHand || p.ram - v.cpuOnly > (e === 'vllm' || e === 'sglang' ? 3 : 0.05);
}; // vLLM files differ a little in size from the GGUF used here
const PERFECT: Calibration = {
    ...cal,
    ramEff: 1,
    handoff: 0,
    speed: new Proxy({}, { get: () => ({ eff: 1, dense: 0, moe: 0 }) }),
  },
  makers = new Map<string, string>(),
  why: Record<string, number> = {},
  no = (k: string) => {
    why[k] = (why[k] ?? 0) + 1;
  },
  G = new Map<string, ByPerson>();
const { runs, left } = loadRuns(read, { hw, cur });
for (const r of runs) {
  if (r.status !== 'APPROVED') {
    no('not approved');
    continue;
  }
  if (
    (r.conc ?? 1) > 1 ||
    ((r.batch ?? 1) > 1 && !(r.engine === 'llama.cpp' && r.conc == null && (r.batch ?? 1) >= 256))
  ) {
    no('many users at once');
    continue;
  } // llama.cpp calls the size of its prompt chunks "batch" too: 512 or 2048
  if (!(r.tps > 0 && r.tps < 3000) || r.out < 64) {
    no('no usable speed');
    continue;
  }
  if (r.n > 2) {
    no('3+ cards');
    continue;
  }
  const e = r.engine;
  if (!isEngine(e)) {
    no('other engine');
    continue;
  }
  const m = models.find((m) =>
    r.mid ? m.id === r.mid : RX[m.id].test(`${r.model} ${r.name ?? ''}`.toLowerCase()),
  );
  if (!m) {
    no('model not listed');
    continue;
  }
  const u = r.cls === 'UNIFIED' ? hw.unified.find((x) => x.id === r.hw) : undefined,
    g: Machine | undefined = u
      ? { ...u, unified: true, vram: r.uma || u.memory.at(-1)! }
      : hw.gpus.find((g) => g.id === r.hw);
  if (!g) {
    no('card not listed');
    continue;
  }
  const b = bitsOf(r.q);
  if (!b || b > 10) {
    no('version unclear or uncompressed');
    continue;
  }
  const v = [...m.quants].sort((x, y) => Math.abs(x.bits - b) - Math.abs(y.bits - b))[0],
    h: Machine = { ...g, count: r.n || 1, ram: 256, ramBw: 80, ssdBw: 0 },
    o: Setting = {
      engine: 'llama.cpp',
      ctx: Math.max(4096, r.prompt + r.out),
      fill: r.prompt + r.out / 2,
      kvBits: 8,
    },
    p = place(m, v, h, o, cal);
  const spill = spills(r, e, m, g, p, v, b);
  const q = p?.mode === 'gpu' ? p : { fExp: 0, fOther: 0 },
    base = speed(m, v, q, h, o, cal),
    limit = speed(m, v, q, h, o, PERFECT),
    draft = !!(r.spec || r.mtp) || r.tps > limit * 1.15; // faster than the memory allows means it drafted, declared or not
  if (e === 'llama.cpp' && !spill && r.tps < base * 0.3) {
    no('under a third of what the card can do: partly in RAM, not stated');
    continue;
  }
  if (r.src === 'posts' && !draft && !spill && r.tps > base * 1.4) {
    no('posts: too fast without drafting, not stated');
    continue;
  }
  const k = [m.id, g.id, r.n || 1, e, +draft, tierOf(r.q, b), +spill].join('|'),
    set: ByPerson = G.get(k) ?? new Map();
  G.set(k, set);
  if (
    (r.src === 'open' || r.src === 'hand') &&
    [...set].some(([u, a]) => u !== r.user && a.some((q) => Math.abs(q.tps / r.tps - 1) < 0.005))
  ) {
    no('a copy of a run we already have');
    continue;
  }
  if (r.maker) makers.set(r.user, r.maker);
  const mine = set.get(r.user) ?? [];
  set.set(r.user, mine);
  mine.push({
    tps: r.tps,
    x: Math.log(r.tps / base),
    url: r.url,
    prose: r.prose,
    structured: r.structured,
  });
}
const nearest = (a: Timed[], tps: number) =>
  a.reduce((x, y) => (Math.abs(y.tps - tps) < Math.abs(x.tps - tps) ? y : x)); // the run to link to when a figure rests on one person
const TEAM = 'ggml-org'; // the makers of llama.cpp: their runs count, but not as a person who tried it at home
/** Basalt's test gives a speed for chat, for plain prose and for structured text such as JSON, where drafting pays most. */
const kinds = (set: ByPerson) => {
  const one = (k: 'prose' | 'structured') =>
      [...set.values()].map((a) => med(a.map((x) => x[k] ?? 0).filter(Boolean))).filter(Boolean),
    p = one('prose'),
    s = one('structured');
  return p.length && s.length
    ? { prose: +med(p).toPrecision(3), structured: +med(s).toPrecision(3) }
    : {};
};
// With a handful of people the range is lowest to highest. With many it is where 8 in 10 land, so one odd run does not stretch it.
for (const [, set] of G)
  if ([...set.keys()].some((u) => !makers.has(u)))
    for (const u of set.keys()) if (makers.has(u)) set.delete(u); // a maker's own figure gives way to anyone else's
const alone = (set: ByPerson) =>
    [...set.keys()].every((u) => u === TEAM || makers.has(u))
      ? set.has(TEAM)
        ? 'the llama.cpp team'
        : makers.get([...set.keys()][0])
      : null,
  crowd = (set: ByPerson) => [...set.keys()].filter((u) => u !== TEAM && !makers.has(u)).length;
const rows = [...G].map(([k, set]): Run & { per: number[]; set: ByPerson } => {
  const [model, gpu, n, engine, draft, tier, spill] = k.split('|'),
    per = [...set.values()].map((a) => med(a.map((x) => x.tps))),
    by = alone(set);
  return {
    model,
    gpu,
    n: +n,
    engine: engine as EngineId,
    draft: +draft === 1,
    tier: tier as Tier,
    spill: +spill === 1,
    tps: +med(per).toPrecision(3),
    lo: +rank(per, per.length < 8 ? 0 : 0.1).toPrecision(3),
    hi: +rank(per, per.length < 8 ? 1 : 0.9).toPrecision(3),
    people: crowd(set),
    ...kinds(set),
    ...(by ? { by } : {}),
    ...(set.size === 1 || by ? { url: nearest([...set.values()][0], per[0]).url } : {}),
    runs: [...set.values()].reduce((a, x) => a + x.length, 0),
    per,
    set,
  };
});
// How far one person's figure sits from everyone else's on the same setup
const apart = rows
    .filter((r) => r.people > 1)
    .flatMap((r) => r.per.map((x, i) => x / med(r.per.filter((_, j) => j !== i)))),
  middle = (a: number[]): Span => [+rank(a, 0.1).toFixed(2), +rank(a, 0.9).toFixed(2)],
  spread = middle(apart);
// Engine factors: one vote per person and setup, checked on people the factors never saw
const S = rows
  .filter((r) => !r.spill)
  .flatMap((r) =>
    [...r.set].map(([user, a]): Vote => ({
      user,
      model: r.model,
      moe: !!models.find((m) => m.id === r.model)?.moe,
      engine: r.engine,
      draft: r.draft,
      n: r.n,
      x: med(a.map((q) => q.x)),
    })),
  );
const learn = (tr: Vote[]): Factors => {
  const by = (f: (s: Vote) => string) => {
    const o: Record<string, number[]> = {};
    for (const s of tr) (o[f(s)] ??= []).push(s.x);
    return Object.fromEntries(
      Object.entries(o).map(([k, v]): [string, Factor] => [k, [+med(v).toFixed(3), v.length]]),
    );
  };
  return {
    any: by((s) => `${s.draft}|${s.moe}`),
    engine: by((s) => `${s.engine}|${s.draft}|${s.moe}`),
    cards: by((s) => `${s.engine}|${s.draft}|${s.moe}|${s.n}`),
    model: by((s) => `${s.engine}|${s.draft}|${s.model}|${s.n}`),
  };
};
const users = [...new Set(S.map((s) => s.user))].sort(),
  held: { s: Vote; r: number }[] = [];
for (const u of users) {
  const F = learn(S.filter((s) => s.user !== u));
  for (const s of S) if (s.user === u) held.push({ s, r: Math.exp(s.x - predict(F, s)) });
}
const heldBy: Record<string, typeof held> = {},
  error: Record<string, Misses> = {};
for (const h of held)
  for (const k of [`${h.s.engine}|${h.s.draft}`, `all|${h.s.draft}`]) (heldBy[k] ??= []).push(h);
for (const [k, v] of Object.entries(heldBy)) {
  const r = v.map((h) => h.r);
  error[k] = {
    setups: v.length,
    people: new Set(v.map((h) => h.s.user)).size,
    typical: +med(r.map((x) => Math.abs(1 / x - 1))).toFixed(2),
    range: middle(r),
  };
}
// Reference models taught the factors above. From here on only the listed ones count.
const own = rows.filter((r) => listed.has(r.model)),
  total = (a: Run[]) => a.reduce((s, r) => s + r.runs, 0),
  factors = learn(S);
for (const k in factors.model) if (!listed.has(k.split('|')[2])) delete factors.model[k];
const clean = own
  .map(({ per: _per, set: _set, ...r }) => r)
  .sort((a, b) => a.model.localeCompare(b.model) || a.gpu.localeCompare(b.gpu) || b.tps - a.tps);
const file: MeasuredFile = {
  updated: today(),
  people: new Set(own.flatMap((r) => [...r.set.keys()])).size - 1,
  runs: total(own),
  learned: {
    people: new Set(rows.flatMap((r) => [...r.set.keys()])).size - 1,
    runs: total(rows),
  },
  spread,
  factors,
  error,
  rows: clean,
};
fs.writeFileSync(
  at('data/measured.json'),
  JSON.stringify(file).replace(/\},\{"model"/g, '},\n{"model"'),
);
console.log('left out', { ...left, ...why });
console.log(
  'setups',
  clean.length,
  'runs',
  total(own),
  'of',
  total(rows),
  'people',
  users.length,
  'one person vs the rest',
  spread,
);
console.table(error);
for (const r of clean.filter((r) => r.gpu === 'rtx-5090' && r.n === 1))
  console.log(
    r.model.padEnd(18),
    r.engine.padEnd(10),
    r.draft ? 'draft' : 'plain',
    r.tier,
    r.spill ? 'SPILL' : 'vram ',
    r.tps,
    `(${r.lo}-${r.hi})`,
    r.people + 'p',
    r.runs + 'r',
  );
