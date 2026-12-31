// What runs on a machine, on which engine, and how fast. Pure functions, no I/O.
// Rule: the model itself stays in VRAM. Only parts that cost little speed may leave it: lookup tables, and the context where that was measured.
import { kept, loss, scoreAt, speed, tier } from './engine.ts';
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
  LossTable,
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
/** "4 x ", or nothing for one. */
export const times = (n: number | undefined) => ((n ?? 1) > 1 ? `${n} x ` : '');
/** A small number in words. */
export const tally = (n: number | undefined) =>
  ['one', 'two', 'three', 'four'][(n ?? 1) - 1] ?? String(n);
/** How much of its 16-bit size a context takes when it is stored smaller. The list uses 8-bit. */
export const SHARE: Record<KvBits, number> = { 16: 1, 8: 0.53, 4: 0.3 };
/** Working memory of llama.cpp that grows with the context, in bytes a token. Runs that differ only in context length show 1 KB in 16-bit and 1 to 3 KB below that. */
const WORK: Record<KvBits, number> = { 16: 1024, 8: 2048, 4: 2048 };

/** The engine most people use. It is shown wherever it reaches the target at about the same quality. After it come the other common ones (`common` in engines.json), then the rest. Faster ones are named next to it. */
export const MAIN: EngineId = 'llama.cpp';

/** Good enough to let speed decide: 4-bit or more, and at least 9 in 10 of the full model's hard tasks. Mixtures of experts do well below 4-bit too, but the tests that say so are few and all of one kind, so a smaller version is only for where these do not fit. */
export const good = (o: Pick<Option, 'kept' | 'v'>) =>
  o.kept >= 0.9 && !/^Q[123]$/.test(('tier' in o.v && o.v.tier) || tier(o.v.q));
/** As good as another option: good enough by itself, or about level where neither is. */
export const alike = (a: Pick<Option, 'kept' | 'v'>, b: Pick<Option, 'kept' | 'v'>) =>
  good(a) || (!good(b) && a.kept >= b.kept - 0.05);

/** Engines whose files are prepared for one kind of card at a time. They are listed only where someone published a complete setup, and never estimated. */
export const SETUPS: EngineId[] = ['tensorfold', 'hyperflare'];
/** Engines that always draft, so nobody needs telling. */
export const ALWAYS: EngineId[] = ['basalt', ...SETUPS];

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
      k = e === 'tensorfold' ? n : 1, // it keeps the whole context on each machine
      own = e === 'basalt' ? E.context[x.id] : v.kv; // Basalt and some setups publish their bytes per token in 8-bit, drafter included
    const work = e === 'llama.cpp' ? WORK[bits] / 1e9 : 0,
      per = (((own ? own / SHARE[8] : x.kvTok) * SHARE[bits]) / 1e9 + work) * k,
      kv = per * ctx + x.kvFixed * k;
    const inGpu = v.vram ?? 0; // Basalt and the published setups say what a version holds in VRAM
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
    if (SETUPS.includes(e)) {
      // weights as loaded, plus the few GB per machine their authors measured on top. Linux on a Spark sees 121.7 of its 128 GB.
      const f = done(
        (inGpu + (v.work ?? (m.unified ? 5 : 1.5) * n)) * GIB + kv,
        m.vram * n * GIB * (m.vendor === 'apple' ? cal.usable.apple : m.unified ? 0.95 : 1),
        Math.max(0, v.gb - inGpu * GIB),
      );
      return v.ctx ? { ...f, room: Math.min(f.room, v.ctx), no: f.no || ctx > v.ctx } : f;
    }
    const server = e === 'vllm' || e === 'sglang',
      out = e === 'mlx' || server || !m.unified || E.table[x.id] ? (v.cpuOnly ?? 0) : 0;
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
  if (/NVFP4|MXFP4/.test(q)) return 4.8; // the experts, which are nearly all of the file, whatever the rest is stored in
  const n = /(?:^|[^\d.])([2-8])-?BIT/.exec(q) ?? /(?:INT|OQ)([2-8])/.exec(q);
  if (n) return +n[1] === 8 ? 8.5 : +n[1] === 4 ? 4.8 : +n[1] + 0.6;
  if (/FP8|INT8|W8|Q8/.test(q)) return 8.5;
  if (/W4|INT4|AWQ|GPTQ|4.?BIT|RELEASE/.test(q)) return 4.8;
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
/** How much faster (log) an engine is than plain llama.cpp: the model's own figure, pulled towards the engine's when few people measured it. Few ran three or four cards, so those start from what we expect of two. */
export const predict = (
  F: Factors,
  s: { engine: EngineId; draft: boolean; model: string; moe: boolean; n: number },
): number =>
  mix(
    F.model[`${s.engine}|${s.draft}|${s.model}|${s.n}`],
    mix(
      F.cards[`${s.engine}|${s.draft}|${s.moe}|${s.n}`],
      s.n > 2
        ? predict(F, { ...s, n: 2 })
        : mix(F.engine[`${s.engine}|${s.draft}|${s.moe}`], F.any[`${s.draft}|${s.moe}`]?.[0] ?? 0),
    ),
  );

/** Worth picking today: it has a score, and nothing better has replaced it. The home page offers only these. */
export const current = (x: Model) => !!x.score && !x.supersededBy;

/** Smartest first. Models without a score come last, in the order of Epoch's index, then by speed. */
export const smarter = (a: { x: Model; o: Option }, b: { x: Model; o: Option }) =>
  (b.o.score ?? 0) - (a.o.score ?? 0) || (b.x.epoch ?? 0) - (a.x.epoch ?? 0) || b.o.tps - a.o.tps;

/** What someone runs, before the speed is known. */
type Found = Omit<InRam, 'v' | 'ram' | 'loss' | 'kept' | 'score' | 'f'> & {
  said?: number;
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
  table: LossTable;
  prices: PricesFile;
  engines: EnginesFile;
  measured: MeasuredFile;
}) {
  const exact = new Map<string, Run>(),
    near = new Map<string, Run>(),
    has = new Set<string>(),
    /** On how many cards or computers people ran each model, by engine. */
    ran = new Map<string, Set<number>>(),
    memo = new Map<string, { list: InVram[]; least: Fit | null }>(),
    fit = fitter({ cal, engines: E }),
    LIST = Object.keys(E.engines) as EngineId[],
    COMMON = LIST.filter((e) => E.engines[e].common),
    RARE = LIST.filter((e) => !E.engines[e].common);
  for (const t of [...M.rows, ...E.bench]) {
    const k = `${t.engine}|${t.model}|${t.gpu}`;
    if (!t.spill) ran.set(k, (ran.get(k) ?? new Set()).add(t.n ?? 1));
  }
  for (const r of M.rows) {
    has.add(`${r.engine}|${r.model}|${r.draft}`);
    if (r.spill) continue;
    exact.set([r.model, r.gpu, r.n, r.engine, r.draft, r.tier].join('|'), r);
    const k = [r.model, r.gpu, r.n, r.engine, r.draft].join('|'),
      o = near.get(k);
    if (!o || r.people > o.people) near.set(k, r);
  }
  /** How many of someone's cards to try. All of them, and fewer where people ran it on fewer, as a real figure on one card beats a guess for four. Basalt and linked computers count together only where someone ran or published that. vLLM and SGLang cannot divide most models by three, so with three cards they use two. */
  const counts = (e: EngineId, x: Model, m: Machine): number[] => {
    const known = onList(e, m),
      most = m.count ?? 1,
      seen = ran.get(`${e}|${x.id}|${m.id}`),
      linked = e === 'basalt' || !!m.unified,
      all = most === 3 && (e === 'vllm' || e === 'sglang') ? 2 : most;
    return [1, 2, 3, 4].filter(
      (n) => n <= most && (seen?.has(n) || (known && (linked ? n === 1 : n === all))),
    );
  };
  /** The engine is made for this card. */
  const onList = (e: EngineId, m: Pick<Machine, 'id' | 'vendor' | 'old'>): boolean => {
    if (m.old && !['llama.cpp', 'strata'].includes(e)) return false;
    const { ids, vendors } = E.engines[e];
    return ids ? ids.includes(m.id) : !!vendors?.includes(m.vendor);
  };
  /** It is, or someone got this model to run on it anyway. */
  const onCard = (e: EngineId, x: Model, m: Machine) =>
    onList(e, m) || ran.has(`${e}|${x.id}|${m.id}`);
  const drafts = (e: EngineId, id: string) =>
    ALWAYS.includes(e)
      ? [true]
      : [false, true].filter(
          (d) => has.has(`${e}|${id}|${d}`) || ((e === 'llama.cpp' || e === 'mlx') && !d),
        );
  const files = (e: EngineId, x: Model, m: Machine): (Version | Setup)[] =>
    e === 'basalt'
      ? (E.packs[x.id] ?? [])
      : SETUPS.includes(e)
        ? (E.setups[x.id] ?? []).filter(
            (s) => s.engine === e && s.gpu === m.id && s.n <= (m.count ?? 1),
          )
        : e === 'vllm' || e === 'sglang'
          ? x.vllm
          : e === 'mlx'
            ? x.mlx
            : x.fork
              ? [] // the ordinary llama.cpp and Strata do not open its files yet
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
      setup = SETUPS.includes(e) ? (v as Setup) : null,
      several = !!hit?.recipes && hit.recipes > 1,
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
    if (hit && !(setup && hit.by && !several))
      return {
        ...land(hit),
        ...(hit.by
          ? {
              basis: 'bench',
              ...(several ? { lo: hit.lo, hi: hit.hi } : {}),
              test: {
                by: hit.by,
                url: hit.url,
                needs:
                  setup?.needs ??
                  (hit.recipes
                    ? `A changed build of ${E.engines[e].name}, which ${several ? 'they' : 'its author'} published. We know of nobody who ran the ordinary one like this.`
                    : undefined),
              },
            }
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
    if (setup) {
      const tps = setup.chat ?? setup.prose ?? 0;
      return {
        tps,
        lo: setup.low ?? tps * M.spread[0],
        hi: setup.structured ?? setup.code ?? tps * M.spread[1],
        basis: 'bench',
        test: setup,
      };
    }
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
      err =
        (n > 2 && M.error[`several|${draft}`]) ||
        (its && its.setups >= 10 ? its : M.error[`all|${draft}`]!);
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
          Math.exp(predict(M.factors, { engine: e, draft, model: x.id, moe: !!x.moe, n })),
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
    const list: InVram[] = [];
    let least: Fit | null = null;
    for (const e of LIST)
      if (onCard(e, x, m))
        for (const draft of drafts(e, x.id))
          for (const v of files(e, x, m))
            for (const n of 'n' in v ? [v.n] : counts(e, x, m)) {
              const one = { ...m, count: n },
                f = fit(e, x, v, one, ctx, draft);
              if (!least || f.need < least.need) least = f;
              if (f.no) continue;
              const L = loss(x, { q: v.tier ?? v.q }, table),
                l: typeof L = v.est ? { ...L, basis: 'estimated' } : L,
                p = pace(e, x, v, one, draft);
              if (p.basis === 'estimate' && !onList(e, m)) continue;
              const slow = f.kvOut ? (E.kv[x.id]?.keep ?? 1) : 1;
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
    const fine = ok.filter(good);
    if (fine.length) return firmest(fine);
    const top = Math.max(...ok.map((o) => o.kept));
    return firmest(ok.filter((o) => o.kept === top));
  };
  const real = (o: Option) => o.basis === 'measured' || o.basis === 'bench';
  /** `pick`, but the main engine goes first, then the other common ones, unless a less common one keeps clearly more of the model. Where the main engine's speed would be a guess and someone ran another common one, that goes first. */
  const mainFirst = <O extends Option>(ok: O[], t: Target): O | null => {
    const b = pick(ok);
    if (b && !t.eng) {
      const main = ok.filter((o) => o.e === MAIN),
        common = ok.filter((o) => COMMON.includes(o.e));
      for (const g of [
        main.filter((o) => o.basis !== 'estimate'),
        common.filter(real),
        main,
        common,
      ]) {
        const a = pick(g);
        if (a && alike(a, b)) return a;
      }
    }
    return b;
  };
  /** The option to show: reaches the target with a `good` version; else the one that keeps most. `eng` is an engine, 'common' or 'fast' for whichever is fastest, or nothing for the main one first. */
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
  /** Engines clearly faster than the option shown, at about the same quality: the best of the common ones and the best of the rest. Guesses count with their low end, and are never enough to suggest a less common engine, or three or four cards. */
  const quicker = (x: Model, m: Machine, t: Target, o: Option): Option[] => {
    if (t.eng) return [];
    const all: Option[] = o.f
        ? [...options(x, m, t.ctx).list, ...often(x, m, t)]
        : outside(x, m, t),
      ok = all.filter((q) => q.e !== o.e && meets(x, q, t) && alike(q, o)),
      best = (l: Option[]) => {
        const a = pick(l);
        return a && sure(a) > o.tps * 1.2 ? a : null;
      };
    const a = best(
        ok.filter((q) => COMMON.includes(q.e) && (q.cards < 3 || q.basis !== 'estimate')),
      ),
      b = best(ok.filter((q) => RARE.includes(q.e) && q.basis !== 'estimate'));
    return [a, b && (!a || b.tps > a.tps * 0.9) ? b : null].filter((q) => q !== null);
  };
  /** Where no good version fits: a good one, or one that keeps clearly more, which several people run on this card with a part of it in RAM. */
  const fuller = (x: Model, m: Machine, t: Target, o: Option): InRam | null => {
    const a = o.f && !good(o) ? pick(often(x, m, t).filter((q) => meets(x, q, t))) : null;
    return a && (good(a) || a.kept > o.kept + 0.05) ? a : null;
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
  /** Too big for the VRAM, but someone ran it at speed on this same card with experts in system RAM. Real runs only, never an estimate. Someone with four cards can also do what others did on one, unless there is a run of the same thing on more. */
  function outside(x: Model, m: Machine, t: Target): InRam[] {
    if (m.unified || x.ctx < t.ctx) return [];
    const mine = <T extends { model: string; gpu: string; n?: number; spill?: boolean }>(r: T) =>
        !!r.spill && r.model === x.id && r.gpu === m.id && (r.n ?? 1) <= (m.count ?? 1),
      same = (r: Run | Bench) => [r.engine, r.draft ?? true, r.tier].join('|'),
      most = new Map<string, number>(),
      out: Found[] = [],
      like = (b: number | null) => {
        const v = nearest(x, b ?? 4.8);
        return { gb: v.gb, side: E.table[x.id] ? v.cpuOnly : 0 };
      }; // `side`: that version's own lookup table, which can stay on the SSD. It shrinks with the version
    for (const r of [...M.rows, ...E.bench])
      if (mine(r)) most.set(same(r), Math.max(r.n ?? 1, most.get(same(r)) ?? 0));
    for (const r of M.rows)
      if (mine(r) && r.n === most.get(same(r))) {
        const pack =
          r.engine === 'basalt'
            ? E.packs[x.id]?.find((p) => tierOf(p.tier ?? p.q, p.bits) === r.tier)
            : undefined;
        out.push({
          cards: r.n,
          e: r.engine,
          name: E.engines[r.engine].name,
          draft: r.draft,
          ...land(r),
          people: r.people,
          runs: r.runs,
          url: r.url,
          basis: 'measured',
          q: {
            q: pack?.q ?? r.tier,
          },
          ...like(bitsOf(r.tier)),
          ...(pack?.gb ? { gb: pack.gb } : {}),
        });
      }
    // A maker's own figure gives way where someone else ran the same setup on as many cards
    const beaten = (b: Bench) =>
      M.rows.some(
        (r) =>
          mine(r) &&
          r.people > 0 &&
          r.engine === b.engine &&
          r.draft === (b.draft ?? true) &&
          r.tier === (b.tier ?? 'Q4') &&
          r.n === (b.n ?? 1),
      );
    for (const b of E.bench)
      if (mine(b) && (b.n ?? 1) === most.get(same(b)) && !beaten(b))
        out.push({
          cards: b.n ?? 1,
          e: b.engine,
          name: E.engines[b.engine].name,
          draft: b.draft ?? true,
          tps: b.chat,
          lo: b.low ?? Math.min(b.prose ?? b.chat, b.chat),
          hi: b.high ?? Math.max(b.structured ?? b.chat, b.chat),
          basis: 'bench',
          test: b,
          said: b.ram,
          ...(b.q
            ? { q: { q: b.tier ?? b.q }, ...like(bitsOf(b.q)), ...(b.gb ? { gb: b.gb } : {}) }
            : {
                q: { q: E.packs[x.id]?.[0].q ?? 'NVFP4' },
                ...like(4.8),
                gb: E.packs[x.id]?.[0].gb ?? like(4.8).gb,
              }),
        });
    return out
      .map(({ q, gb, side, said, ...o }): InRam => {
        const l = loss(x, q, table),
          ram = said ?? Math.max(0, gb - side - m.vram * o.cards * GIB * 0.9);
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
      [1, 2, 3, 4].map((count) => ({
        ...g,
        count,
        label: times(count) + size(g.name, g.vram),
        usd: (prices.gpus[g.id]?.usd ?? 0) * count,
      })),
    ),
    ...hw.unified.flatMap((u) =>
      u.memory.flatMap((gb) =>
        (u.link ? [1, 2, 3, 4] : [1]).map((count) => ({
          ...u,
          unified: true,
          count,
          vram: gb,
          bw: u.bwAt?.[gb] ?? u.bw,
          label: times(count) + size(u.name, gb),
          usd: (prices.unified[`${u.id}:${gb}`]?.usd ?? 0) * count,
        })),
      ),
    ),
  ]
    .filter((m) => m.usd > 0)
    .sort((a, b) => a.usd - b.usd);
  /** Keep at least 85% of hard tasks. Older cards and sets of three or four
   * need a measured or published speed before we recommend buying them. */
  const cheapest = (x: Model, t: Target): { m: Offer; o: InVram } | null => {
    for (const m of shop) {
      const o = best(x, m, t);
      if (o && o.kept >= 0.85 && ((!m.old && m.count < 3) || real(o))) return { m, o };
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
        const n = models.filter((x) => current(x) && best(x, m, { ...t, [key]: value })).length;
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
