// What runs on a machine, on which engine, and how fast. Pure functions, no I/O.
// Rule: the model itself stays in VRAM. Only parts that cost little speed may leave it: lookup tables, and the context where that was measured.
import { kept, loss, scoreAt, speed } from './engine.ts';
import type {
  Bench,
  Calibration,
  EngineId,
  EnginesFile,
  Factors,
  Fit,
  HardwareFile,
  InRam,
  InVram,
  KvBits,
  LimitKey,
  Limits,
  LossFile,
  Machine,
  MeasuredFile,
  Miss,
  Model,
  Offer,
  Option,
  Pace,
  PricesFile,
  Quant,
  Run,
  Setup,
  Span,
  Target,
  Tier,
  Version,
} from './types.ts';

export const GIB = 1.073741824;
export const size = (name: string, gb: number) => `${name.replace(/ \d+ GB$/, '')}, ${gb}\u00a0GB`;
/** How much of its 16-bit size a context takes when it is stored smaller. The list uses 8-bit. */
export const SHARE: Record<KvBits, number> = { 16: 1, 8: 0.53, 4: 0.3 };
/** Working memory of llama.cpp that grows with the context, in bytes a token. Runs that differ only in context length show 1 KB in 16-bit and 1 to 3 KB below that. */
const WORK: Record<KvBits, number> = { 16: 1024, 8: 2048, 4: 2048 };

/** The engine most people use. It is shown wherever it reaches the target at about the same quality. After it come the other common ones (`common` in engines.json), then the rest. Faster ones are named next to it. */
export const MAIN: EngineId = 'llama.cpp';

/** The list counts context in 8-bit, except on MLX: it has no such setting, only a choice of 16-bit or a rougher 4-bit. */
export const kvBits = (e: EngineId): KvBits => (e === 'mlx' ? 16 : 8);

/** Memory: what must be in VRAM, and what may stay outside. `full` is with the whole context in VRAM, `room` the longest context that fits there. */
export const fitter =
  ({
    cal,
    engines: E,
  }: {
    cal: Calibration;
    engines: Pick<EnginesFile, 'context' | 'kv' | 'table'>;
  }) =>
  (
    e: EngineId,
    x: Pick<Model, 'id' | 'ctx' | 'kvTok' | 'kvFixed'>,
    v: Version,
    m: Pick<Machine, 'vram' | 'vendor' | 'count' | 'unified'>,
    ctx: number,
    draft: boolean,
    bits: KvBits = kvBits(e),
  ): Fit => {
    const n = m.count ?? 1,
      k = e === 'tensorfold' ? n : 1,
      own = e === 'basalt' ? E.context[x.id] : v.kv; // Basalt and some setups publish their bytes per token in 8-bit, drafter included
    const work = e === 'llama.cpp' ? WORK[bits] / 1e9 : 0,
      per = (((own ? own / SHARE[8] : x.kvTok) * SHARE[bits]) / 1e9 + work) * k,
      kv = per * ctx + x.kvFixed * k;
    const inGpu = v.vram ?? 0; // Basalt and TensorFold publish what a version holds in VRAM
    const done = (need: number, cap: number, out: number): Fit => ({
      need,
      full: need,
      cap,
      kv,
      out,
      room: Math.max(0, Math.min(x.ctx, Math.floor((cap - need) / per + ctx))),
      no: need > cap,
    });
    if (e === 'basalt') {
      const f = done(
          (inGpu + (v.work ?? 1) * n) * GIB + kv,
          m.vram * n * GIB * (m.unified ? 0.88 : 1),
          Math.max(0, v.gb - inGpu * GIB),
        ),
        less = f.need - per * Math.max(0, ctx - 32768);
      return f.no && E.kv[x.id]?.engine === e && less <= f.cap && !m.unified
        ? { ...f, need: less, kvOut: f.need - less, no: false }
        : f; // the rest of the context streams from RAM
    }
    if (e === 'tensorfold')
      // published setups only: weights as loaded, plus the few GB per machine their authors measured on top. Linux on a Spark sees 121.7 of its 128 GB.
      return done(
        (inGpu + (v.work ?? (m.unified ? 5 : 1.5) * n)) * GIB + kv,
        m.vram * n * GIB * (m.unified ? 0.95 : 1),
        Math.max(0, v.gb - inGpu * GIB),
      );
    const server = e === 'vllm' || e === 'sglang',
      out =
        e === 'mlx'
          ? (v.cpuOnly ?? 0)
          : server
            ? (E.table[x.id]?.vllm ?? 0)
            : m.unified && !E.table[x.id]
              ? 0
              : (v.cpuOnly ?? 0);
    // The fixed overhead was measured around 32K of context, so it already holds that much working memory
    return done(
      v.gb -
        out +
        kv +
        cal.overhead.base -
        work * 32768 +
        cal.overhead.perGpu * (n - 1) +
        (draft ? 1 : 0),
      m.vram *
        n *
        GIB *
        (m.unified
          ? cal.usable[m.vendor === 'apple' ? 'apple' : 'unified']
          : cal.usable[server ? 'vllm' : 'llama.cpp']),
      out,
    );
  };

/** Everything on the GPU. */
const FULL = { fExp: 0, fOther: 0, fSsd: 0 };

/** Bits per weight from a version label, or null when the label does not say. */
export function bitsOf(label: string | null | undefined): number | null {
  const q = (label ?? '').toUpperCase();
  const b = /(\d+(?:\.\d+)?) ?BPW/.exec(q) ?? /(\d\.\d+)-?BIT/.exec(q);
  if (b) return +b[1];
  if (/BF16|FP16|F16/.test(q)) return 16;
  if (/NVFP4/.test(q)) return 4.8;
  const n = /(?:^|[^\d.])([2-8])-?BIT/.exec(q) ?? /(?:INT|OQ)([2-8])/.exec(q);
  if (n) return +n[1] === 8 ? 8.5 : +n[1] === 4 ? 4.8 : +n[1] + 0.6;
  if (/FP8|INT8|W8|Q8/.test(q)) return 8.5;
  if (/NVFP4|W4|INT4|AWQ|GPTQ|MXFP4|4.?BIT|RELEASE/.test(q)) return 4.8;
  const k = /Q(\d)/.exec(q);
  return k ? +k[1] + 0.6 : null;
}
/** Versions of similar size share a tier, so runs of one inform the others. */
export const tierOf = (q: string, bits: number | null = bitsOf(q)): Tier => {
  const b = bits ?? 0;
  const k = /BPW|\d-?BIT|NVFP4/i.test(q) ? null : /Q([1-8])/i.exec(q);
  return k
    ? `Q${k[1]}`
    : b >= 10
      ? 'full'
      : b >= 7.5
        ? 'Q8'
        : b >= 5.8
          ? 'Q6'
          : b >= 5
            ? 'Q5'
            : b >= 3.9
              ? 'Q4'
              : b >= 2.9
                ? 'Q3'
                : b >= 1.9
                  ? 'Q2'
                  : 'Q1';
};

const mix = (hi: readonly [number, number] | undefined, lo: number, k = 3) =>
  hi ? (hi[0] * hi[1] + lo * k) / (hi[1] + k) : lo;
/** How much faster (log) an engine is than plain llama.cpp: the model's own figure, pulled towards the engine's when few people measured it. */
export const predict = (
  F: Factors,
  s: { engine: EngineId; draft: boolean; model: string; moe: boolean; n: number },
) =>
  mix(
    F.model[`${s.engine}|${s.draft}|${s.model}|${s.n}`],
    mix(
      F.cards[`${s.engine}|${s.draft}|${s.moe}|${s.n}`],
      mix(F.engine[`${s.engine}|${s.draft}|${s.moe}`], F.any[`${s.draft}|${s.moe}`]?.[0] ?? 0),
    ),
  );

/** Smartest first. Models without a score come last, in the order of Epoch's index, then by speed. */
export const smarter = (a: { x: Model; o: Option }, b: { x: Model; o: Option }) =>
  (b.o.score ?? 0) - (a.o.score ?? 0) || (b.x.epoch ?? 0) - (a.x.epoch ?? 0) || b.o.tps - a.o.tps;

/** What someone runs, before the speed is known. */
type Found = Omit<InRam, 'v' | 'ram' | 'loss' | 'kept' | 'score' | 'f' | 'cards'> & {
  q: { q: string };
  gb: number;
  side: number;
};
export type Runner = ReturnType<typeof runner>;

export function runner({
  models,
  hw,
  cal,
  table,
  prices,
  engines: E,
  measured: M,
}: {
  models: Model[];
  hw: HardwareFile;
  cal: Calibration;
  table: LossFile;
  prices: PricesFile;
  engines: EnginesFile;
  measured: MeasuredFile;
}) {
  const exact = new Map<string, Run>(),
    near = new Map<string, Run>(),
    has = new Set<string>(),
    pairs = new Set<string>(),
    memo = new Map<string, { list: InVram[]; least: Fit | null }>(),
    fit = fitter({ cal, engines: E }),
    LIST = Object.keys(E.engines) as EngineId[],
    COMMON = LIST.filter((e) => E.engines[e].common),
    RARE = LIST.filter((e) => !E.engines[e].common);
  for (const t of [...M.rows, ...E.bench])
    if (t.n === 2 && !t.spill) pairs.add(`${t.engine}|${t.model}|${t.gpu}`);
  for (const r of M.rows) {
    has.add(`${r.engine}|${r.model}|${r.draft}`);
    if (r.spill) continue;
    exact.set([r.model, r.gpu, r.n, r.engine, r.draft, r.tier].join('|'), r);
    const k = [r.model, r.gpu, r.n, r.engine, r.draft].join('|'),
      o = near.get(k);
    if (!o || r.people > o.people) near.set(k, r);
  }
  const onCard = (e: EngineId, m: Pick<Machine, 'id' | 'vendor' | 'old'>): boolean => {
    if (m.old && !['llama.cpp', 'strata'].includes(e)) return false;
    const { ids, vendors } = E.engines[e];
    return ids ? ids.includes(m.id) : !!vendors?.includes(m.vendor);
  };
  const drafts = (e: EngineId, id: string) =>
    e === 'basalt' || e === 'tensorfold'
      ? [true]
      : [false, true].filter(
          (d) => has.has(`${e}|${id}|${d}`) || ((e === 'llama.cpp' || e === 'mlx') && !d),
        );
  const files = (e: EngineId, x: Model, m: Machine): (Version | Setup)[] =>
    e === 'basalt'
      ? (E.packs[x.id] ?? [])
      : e === 'tensorfold'
        ? (E.setups[x.id] ?? []).filter((s) => s.gpu === m.id && s.n <= (m.count ?? 1))
        : e === 'vllm' || e === 'sglang'
          ? x.vllm
          : e === 'mlx'
            ? x.mlx
            : x.quants;
  const nearest = (x: Model, b: number): Quant =>
    x.quants.reduce((a, v) => (Math.abs(v.bits - b) < Math.abs(a.bits - b) ? v : a));
  /** Every engine's test machines are on our list. */
  const machine = (id: string) =>
    [...hw.gpus, ...hw.unified.map((u) => ({ ...u, vram: 0 }))].find((g) => g.id === id)!;
  const bitsFor = (v: Version) => v.bits ?? bitsOf(v.q) ?? 4.8;
  /** Speed of plain llama.cpp with everything in VRAM, from the bytes read per word. */
  const base = (x: Model, b: number, m: Machine) =>
    speed(x, nearest(x, b), FULL, m, { engine: 'llama.cpp', ctx: 4096, fill: 800, kvBits: 8 }, cal);

  /** Where real runs of one setup land. A handful of people says little about the spread, so then it is how far people usually differ; and nobody is within 5% every time. */
  const land = (r: Run): { tps: number; lo: number; hi: number } =>
    r.people > 3
      ? { tps: r.tps, lo: Math.min(r.lo, r.tps * 0.95), hi: Math.max(r.hi, r.tps * 1.05) }
      : { tps: r.tps, lo: r.tps * M.spread[0], hi: r.tps * M.spread[1] };
  /** Speed for one user: a real run on this card if there is one, else the closest evidence. */
  function pace(e: EngineId, x: Model, v: Version | Setup, m: Machine, draft: boolean): Pace {
    const n = m.count ?? 1,
      b = bitsFor(v),
      k = [x.id, m.id, n, e, draft].join('|'),
      hit = exact.get(
        `${k}|${tierOf(v.tier ?? v.q, v.tier ? undefined : v.bits && !/Q\d|\d-bit/.test(v.q) ? v.bits : undefined)}`,
      ),
      setup = e === 'tensorfold' ? (v as Setup) : null,
      test: Bench | undefined = E.bench.find(
        (t) =>
          t.engine === e &&
          t.model === x.id &&
          t.gpu === m.id &&
          (t.n ?? 1) === n &&
          !t.spill &&
          (t.draft ?? draft) === draft &&
          (!t.tier || t.tier === tierOf(v.tier ?? v.q)),
      ),
      around = (tps: number, [lo, hi]: Span) => ({ tps, lo: tps * lo, hi: tps * hi });
    if (hit)
      return {
        ...land(hit),
        ...(hit.by
          ? { basis: 'bench', test: { by: hit.by, url: hit.url } }
          : {
              basis: 'measured',
              people: hit.people,
              runs: hit.runs,
              test: hit.prose
                ? {
                    by: hit.people > 1 ? `The same ${hit.people} people` : 'The same person',
                    chat: hit.tps,
                    prose: hit.prose,
                    structured: hit.structured,
                    url: hit.url ?? E.engines[e].runs,
                  }
                : (setup ?? test),
              url: hit.url,
            }),
      };
    if (setup)
      return {
        tps: setup.prose,
        lo: setup.low ?? setup.prose * M.spread[0],
        hi: setup.structured ?? setup.code ?? setup.prose * M.spread[1],
        basis: 'bench',
        test: setup,
      };
    const o = near.get(k);
    if (o) {
      const gain = base(x, b, m) / base(x, bitsOf(o.tier) ?? 4.8, m);
      return {
        ...around(o.tps * (e === 'basalt' ? Math.min(1, gain) : gain), M.spread),
        basis: 'near',
        people: o.people,
        runs: o.runs,
        test,
      };
    }
    if (test)
      return {
        tps: test.chat,
        lo: test.low ?? Math.min(test.prose ?? test.chat, test.chat),
        hi: test.high ?? test.structured ?? test.chat,
        basis: 'bench',
        test,
      };
    const ref =
        e === 'basalt' && E.bench.find((t) => t.engine === e && t.model === x.id && !t.spill),
      its = M.error[`${e}|${draft}`],
      err = its && its.setups >= 10 ? its : M.error[`all|${draft}`]!;
    if (ref) {
      // Basalt: scale what people got on another card, else its own chat figure. Nobody published speeds for its low-bit packs, so fewer bits earn no extra speed.
      const run = M.rows
          .filter((r) => r.engine === e && r.model === x.id && !r.spill && r.n === 1)
          .sort((a, c) => c.people - a.people)[0],
        bits = Math.max(b, 4.5),
        at = (id: string) => base(x, bits, m) / base(x, bits, machine(id)),
        mid = run ? run.tps * at(run.gpu) : ref.chat * at(ref.gpu);
      return {
        tps: mid,
        lo: Math.min(mid, ref.chat * at(ref.gpu)) * err.range[0],
        hi: mid * err.range[1],
        basis: 'estimate',
      };
    }
    return {
      ...around(
        base(x, b, m) *
          Math.exp(
            predict(M.factors, { engine: e, draft, model: x.id, moe: !!x.moe, n: Math.min(n, 2) }),
          ),
        err.range,
      ),
      basis: 'estimate',
    };
  }
  /** Every engine and version of a model that stays in this machine's VRAM. */
  function options(x: Model, m: Machine, ctx: number): { list: InVram[]; least: Fit | null } {
    const key = `${x.id}|${m.id}|${m.vram}|${m.bw}|${m.count ?? 1}|${ctx}`,
      old = memo.get(key);
    if (old) return old;
    const list: InVram[] = [],
      count = m.count ?? 1;
    let least: Fit | null = null;
    for (const e of LIST)
      if (onCard(e, m))
        for (const draft of drafts(e, x.id))
          for (const v of files(e, x, m))
            for (const n of 'n' in v
              ? [v.n]
              : count > 1 && (e === 'basalt' || m.unified)
                ? pairs.has(`${e}|${x.id}|${m.id}`)
                  ? [1, 2]
                  : [1]
                : [count]) {
              // Basalt and linked Sparks use both only where someone ran or published that
              const one = { ...m, count: n },
                f = fit(e, x, v, one, ctx, draft);
              if (!least || f.need < least.need) least = f;
              if (f.no) continue;
              const L = loss(x, { q: v.tier ?? v.q }, table),
                l: typeof L = v.est ? { ...L, basis: 'estimated' } : L,
                p = pace(e, x, v, one, draft),
                slow = f.kvOut ? (E.kv[x.id]?.keep ?? 1) : 1;
              list.push({
                e,
                name: E.engines[e].name,
                draft,
                v,
                f,
                cards: n,
                ...p,
                tps: p.tps * slow,
                lo: p.lo * slow,
                hi: p.hi * slow,
                loss: l,
                kept: kept(l.mid, table.slope),
                score: x.score ? scoreAt(x.score.value, l.mid, table.slope) : null,
              });
            }
    list.sort((a, b) => b.tps - a.tps);
    const r = { list, least };
    memo.set(key, r);
    return r;
  }
  const smart = (o: Pick<Option, 'score'>, t: Limits) =>
    !t.score || (o.score != null && Math.round(o.score) >= t.score);
  const meets = (x: Model, o: Option, t: Target) =>
    x.ctx >= t.ctx &&
    o.tps >= t.tps &&
    smart(o, t) &&
    (!t.gb || o.v.gb <= t.gb) &&
    (!t.eng || t.eng === 'fast' || (t.eng === 'common' && COMMON.includes(o.e)) || t.eng === o.e);
  /** The speed we can count on: guesses, and figures scaled from another version, only get the low end of their range. */
  const sure = (o: Option) => (o.basis === 'estimate' || o.basis === 'near' ? o.lo : o.tps);
  /** The fastest option on firm evidence. Weaker evidence wins only when even its low end is faster. */
  const firmest = <O extends Option>(l: O[]): O | null =>
    [['measured', 'bench'], ['near'], ['estimate']].reduce<O | null>((a, kinds) => {
      const b = l
        .filter((o) => kinds.includes(o.basis))
        .reduce<O | null>((x, o) => (!x || sure(o) > sure(x) ? o : x), null);
      return b && (!a || sure(b) > a.tps) ? b : a;
    }, null);
  const pick = <O extends Option>(ok: O[]): O | null => {
    const good = ok.filter((o) => o.kept >= 0.9);
    if (good.length) return firmest(good);
    const top = Math.max(...ok.map((o) => o.kept));
    return firmest(ok.filter((o) => o.kept === top));
  };
  /** `pick`, but the main engine goes first, then the other common ones, unless a less common one keeps clearly more of the model. */
  const mainFirst = <O extends Option>(ok: O[], t: Target): O | null => {
    const b = pick(ok);
    if (b && !t.eng)
      for (const g of [[MAIN], COMMON]) {
        const a = pick(ok.filter((o) => g.includes(o.e)));
        if (a && (a.kept >= 0.9 || a.kept >= b.kept - 0.05)) return a;
      }
    return b;
  };
  /** The option to show: reaches the target and keeps at least 9 in 10 of the full model's hard tasks; else the one that keeps most. `eng` is an engine, 'common' or 'fast' for whichever is fastest, or nothing for the main one first. */
  function best(x: Model, m: Machine, t: Target): InVram | null {
    if (x.ctx < t.ctx) return null;
    return mainFirst(
      options(x, m, t.ctx).list.filter((o) => meets(x, o, t)),
      t,
    );
  }
  /** Real runs with a part of the model in RAM, where several people did it: one odd machine proves little. */
  const often = (x: Model, m: Machine, t: Target) =>
    outside(x, m, t).filter((q) => (q.people ?? 0) >= 3);
  /** Engines clearly faster than the option shown, at about the same quality: the best of the common ones and the best of the rest. Guesses count with their low end, and are never enough to suggest a less common engine. */
  const quicker = (x: Model, m: Machine, t: Target, o: Option): Option[] => {
    if (t.eng) return [];
    const all: Option[] = o.f
        ? [...options(x, m, t.ctx).list, ...often(x, m, t)]
        : outside(x, m, t),
      ok = all.filter(
        (q) => q.e !== o.e && meets(x, q, t) && (q.kept >= 0.9 || q.kept >= o.kept - 0.05),
      ),
      best = (l: Option[]) => {
        const a = pick(l);
        return a && sure(a) > o.tps * 1.2 ? a : null;
      };
    const a = best(ok.filter((q) => COMMON.includes(q.e))),
      b = best(ok.filter((q) => RARE.includes(q.e) && q.basis !== 'estimate'));
    return [a, b && (!a || b.tps > a.tps * 0.9) ? b : null].filter((q) => q !== null);
  };
  /** A version that keeps clearly more of the model, which several people run on this card with a part of it in RAM. */
  const fuller = (x: Model, m: Machine, t: Target, o: Option): InRam | null => {
    const a = o.f && o.kept < 0.9 ? pick(often(x, m, t).filter((q) => meets(x, q, t))) : null;
    return a && a.kept > o.kept + 0.05 ? a : null;
  };
  /** The best version on each engine, drafting on and off, whatever the speed target. Real figures first, then estimates. */
  const perEngine = (x: Model, m: Machine, t: Target): InVram[] => {
    const by: Record<string, InVram[]> = {};
    for (const o of options(x, m, Math.min(t.ctx, x.ctx)).list)
      (by[`${o.e}|${o.draft}|${o.cards}`] ??= []).push(o);
    return Object.values(by)
      .flatMap((l) => pick(l) ?? [])
      .sort((a, b) => +(a.basis === 'estimate') - +(b.basis === 'estimate') || b.tps - a.tps);
  };
  /** Too big for the VRAM, but someone ran it at speed on this same card with experts in system RAM. Real runs only, never an estimate. */
  function outside(x: Model, m: Machine, t: Target): InRam[] {
    if (m.unified || x.ctx < t.ctx) return [];
    const n = m.count ?? 1,
      out: Found[] = [],
      like = (b: number | null) => {
        const v = nearest(x, b ?? 4.8);
        return { gb: v.gb, side: E.table[x.id] ? v.cpuOnly : 0 };
      }; // `side`: that version's own lookup table, which can stay on the SSD. It shrinks with the version
    for (const r of M.rows)
      if (r.spill && r.model === x.id && r.gpu === m.id && r.n === n)
        out.push({
          e: r.engine,
          name: E.engines[r.engine].name,
          draft: r.draft,
          ...land(r),
          people: r.people,
          runs: r.runs,
          url: r.url,
          basis: 'measured',
          q: {
            q:
              (r.engine === 'basalt' &&
                E.packs[x.id]?.find((p) => tierOf(p.tier ?? p.q, p.bits) === r.tier)?.q) ||
              r.tier,
          },
          ...like(bitsOf(r.tier)),
        });
    if (n === 1)
      for (const b of E.bench)
        if (b.spill && b.model === x.id && b.gpu === m.id)
          out.push({
            e: b.engine,
            name: E.engines[b.engine].name,
            draft: true,
            tps: b.chat,
            lo: b.low ?? b.prose ?? b.chat,
            hi: b.high ?? b.structured ?? b.chat,
            basis: 'bench',
            test: b,
            q: { q: E.packs[x.id]?.[0].q ?? 'NVFP4' },
            ...like(4.8),
            gb: E.packs[x.id]?.[0].gb ?? like(4.8).gb,
          });
    return out
      .map(({ q, gb, side, ...o }): InRam => {
        const l = loss(x, q, table),
          ram = Math.max(0, gb - side - m.vram * n * GIB * 0.9);
        return {
          ...o,
          v: { q: q.q, gb },
          ram,
          kept: kept(l.mid, table.slope),
          loss: l,
          score: x.score ? scoreAt(x.score.value, l.mid, table.slope) : null,
        };
      })
      .filter((o) => meets(x, o, t) && (m.ram ?? 0) * GIB >= o.ram + cal.osRam);
  }
  /** The same list as `perEngine`, for runs with a part of the model in RAM. */
  const perEngineRam = (x: Model, m: Machine, t: Target): InRam[] => {
    const by: Record<string, InRam[]> = {};
    for (const o of outside(x, m, { ...t, tps: 0, score: 0, gb: 0, eng: null }))
      (by[`${o.e}|${o.draft}`] ??= []).push(o);
    return Object.values(by)
      .flatMap((l) => pick(l) ?? [])
      .sort((a, b) => b.tps - a.tps);
  };
  const spilled = (x: Model, m: Machine, t: Target): InRam | null => {
    const all = outside(x, m, t);
    return all.length ? mainFirst(all, t) : null;
  };
  /** Why a model is not on the list. */
  function miss(x: Model, m: Machine, t: Target): Miss {
    if (x.ctx < t.ctx) return { what: 'ctx', value: x.ctx };
    const { list, least } = options(x, m, t.ctx);
    if (!list.length) return { what: 'memory', value: least?.need ?? null, cap: least?.cap };
    const only = t.eng && t.eng !== 'fast',
      its = (o: Option) => (t.eng === 'common' ? COMMON.includes(o.e) : o.e === t.eng);
    if (only && !list.some(its)) return { what: 'engine' };
    if (t.score && !x.score) return { what: 'unscored' };
    const a = list.filter((o) => !only || its(o)),
      b = a.filter((o) => smart(o, t));
    if (!b.length) return { what: 'score', value: Math.max(...a.map((o) => o.score ?? 0)) };
    const c = b.filter((o) => !t.gb || o.v.gb <= t.gb);
    return c.length
      ? { what: 'tps', value: Math.max(...c.map((o) => o.tps)) }
      : { what: 'gb', value: Math.min(...b.map((o) => o.v.gb)) };
  }
  // Machines someone could buy, cheapest first
  const shop: Offer[] = [
    ...hw.gpus.flatMap((g) =>
      [1, 2].map((count) => ({
        ...g,
        count,
        label: `${count > 1 ? '2 x ' : ''}${size(g.name, g.vram)}`,
        usd: (prices.gpus[g.id]?.usd ?? 0) * count,
      })),
    ),
    ...hw.unified.flatMap((u) =>
      u.memory.flatMap((gb) =>
        (u.pair ? [1, 2] : [1]).map((count) => ({
          ...u,
          unified: true,
          count,
          vram: gb,
          bw: u.bwAt?.[gb] ?? u.bw,
          label: `${count > 1 ? '2 x ' : ''}${size(u.name, gb)}`,
          usd: (prices.unified[`${u.id}:${gb}`]?.usd ?? 0) * count,
        })),
      ),
    ),
  ]
    .filter((m) => m.usd > 0)
    .sort((a, b) => a.usd - b.usd);
  /** Skips versions so compressed that they lose over 3 in 10 hard tasks: nobody should buy a machine for those. */
  const cheapest = (x: Model, t: Target): { m: Offer; o: InVram } | null => {
    for (const m of shop) {
      const o = best(x, m, t);
      if (o && o.kept >= 0.7) return { m, o };
    }
    return null;
  };
  /** When nothing fits: for each limit alone, the smallest step back that gives at least one model. */
  const relax = (
    m: Machine,
    t: Target,
    stops: Record<LimitKey, number[]>,
  ): { key: LimitKey; value: number; n: number }[] =>
    (Object.keys(stops) as LimitKey[]).flatMap((key) => {
      const s = stops[key],
        i = s.indexOf(t[key]);
      for (const value of key === 'gb' ? s.slice(i + 1) : s.slice(0, i).reverse()) {
        const n = models.filter((x) => best(x, m, { ...t, [key]: value })).length;
        if (n) return [{ key, value, n }];
      }
      return [];
    });
  return {
    fit,
    options,
    best,
    quicker,
    fuller,
    perEngine,
    perEngineRam,
    spilled,
    miss,
    cheapest,
    relax,
    shop,
    engines: E.engines,
    onCard,
  };
}
