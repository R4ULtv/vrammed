// Fits the speed model to community runs and scores it on submitters it never saw.
// Raw runs stay in .cache/ (LocalMaxxing states no reuse licence); only fitted constants and error figures are written to data/.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

import { type Place, type Setting, place, speed } from '../src/lib/engine.ts';
import { GIB, fitter } from '../src/lib/run.ts';
import type {
  Calibration,
  CalibrationFile,
  CardSpeed,
  EnginesFile,
  HardwareFile,
  Machine,
  ModelFile,
  Span,
} from '../src/lib/types.ts';
import { at, read, today } from './files.ts';
import { MOST, loadRuns } from './sources.ts';
import type { CurationFile, FullModel, RawRun } from './types.ts';

/** A run matched to a model, a version and a machine. */
interface Row {
  r: RawRun;
  m: FullModel;
  v: ModelFile;
  hw: Machine;
  /** Layers whose experts were left in system RAM, where the run says so. */
  moeLayers: number | null;
  kvBits: number;
  forced: boolean;
  ctx: number;
}
interface Placed extends Row {
  opt: Setting;
  p: Place;
}
/** The runs of one person on one setup. */
interface Case extends Placed {
  tps: number;
  n: number;
  limit: number;
}
/** A setup, and our figure for it as a share of the real one, worked out without that person's runs. */
interface Held {
  d: Case;
  e: number;
}

const hwDb = read<HardwareFile>('data/hardware.json'),
  models = read<FullModel[]>('.cache/models-full.json'),
  listed = Object.fromEntries(models.map((m) => [m.id, new Set(m.quants.map((q) => q.q))]));
const cur = read<CurationFile>('data/curation.json'),
  runs = loadRuns(read, { hw: hwDb, cur }).runs.filter((r) => r.status === 'APPROVED'),
  RX = Object.fromEntries(
    [...cur.models, ...cur.reference].map((m) => [m.id, new RegExp(m.match)]),
  );
const q0 = (q: string | null) => (q ?? '').toUpperCase().replace(/^UD-/, '');
export function ramBw(cpu: string | null | undefined) {
  // only CPUs whose memory type is not in doubt
  const c = cpu ?? '';
  const has = (r: RegExp) => r.test(c);
  if (has(/EPYC 7[0-9]{2}[23]/)) return 204;
  if (has(/Threadripper 99/)) return 205;
  if (has(/E5-26\d\d v4/)) return 77;
  if (has(/Gold 62/)) return 140;
  if (has(/Ryzen \d (3|5)\d{3}/)) return 51;
  if (has(/Ryzen \d (7|9)\d{3}(X|X3D|F)?\b(?!H)/)) return 90;
  if (has(/i\d-9\d{3}|i7 9700/)) return 42;
  if (has(/1920X/)) return 85;
  if (has(/6600H/)) return 75;
  return null;
}
const why: Record<string, number> = {},
  no = (k: string) => {
    why[k] = (why[k] ?? 0) + 1;
    return null;
  };
const rows = runs
  .map((r): Row | null => {
    if (r.cls === 'CPU_ONLY') return no('CPU only');
    if (!['llama.cpp', 'vllm'].includes(r.engine)) return no('other engine');
    if (r.spec || /spec-type (?!none)|draft-mtp|--model-draft|-md /i.test(r.flags))
      return no('speculative decoding');
    if (/moe-cache-mib|moe-cache fork/i.test(r.flags)) return no('expert cache (separate feature)');
    if ((r.conc ?? 1) > 1 || (r.batch ?? 1) > 1) return no('many users at once');
    if (!(r.tps > 0)) return no('no speed');
    const u = hwDb.unified.find((x) => x.id === r.hw),
      g: Machine | undefined =
        r.cls === 'UNIFIED'
          ? u && { ...u, unified: true, vram: r.uma ?? 0 }
          : hwDb.gpus.find((x) => x.id === r.hw);
    if (!g) return no('hardware not in list');
    if (r.n > MOST) return no(`more than ${MOST} cards`);
    if (r.n > 1 && r.engine === 'vllm') return no('vLLM on several cards');
    const s = `${r.model} ${r.name ?? ''}`.toLowerCase(),
      m = models.find((m) => (r.mid ? m.id === r.mid : RX[m.id].test(s)));
    if (!m) return no('model not in list');
    let v: ModelFile | null | undefined;
    if (r.engine === 'vllm') {
      const t = /FP8|INT8/i.test(r.q)
        ? 'FP8'
        : /NVFP4|INT4|W4A16|AWQ|4.?bit|GPTQ/i.test(r.q)
          ? '4'
          : null;
      v =
        m.vllm.find((x) => (t === '4' ? /NVFP4|INT4/.test(x.q) : x.q === t)) ??
        (m.nativeQuant || /MXFP4/i.test(r.q) ? m.vllm.find((x) => x.q === 'Release') : null);
    } else {
      const k = Object.keys(m.all).filter((q) => q0(q) === q0(r.q));
      const pick =
        k.find((q) => listed[m.id].has(q)) ?? (m.moe && !/moe/i.test(r.flags) ? null : k[0]);
      v = m.nativeQuant ? m.quants[0] : pick ? m.all[pick] : null;
    }
    if (!v) return no('quant not matched');
    const nm = /(?:n-cpu-moe|ncmoe)[ =]+(\d+)/i.exec(r.flags),
      moeLayers =
        m.moe && r.engine === 'llama.cpp'
          ? nm
            ? +nm[1]
            : /(^|\s)--?(cpu-moe|cmoe)\b/i.test(r.flags)
              ? m.layers
              : null
          : null;
    const kvBits =
      /q4/i.test(r.kv ?? '') || /(ctk|cache-type-k)[ =]q4/i.test(r.flags)
        ? 4.5
        : /q8/i.test(r.kv ?? '') || /(ctk|cache-type-k)[ =]q8/i.test(r.flags)
          ? 8.5
          : 16;
    const hw: Machine = { ...g, count: r.n || 1, ram: r.ram || 64, ramBw: ramBw(r.cpu), ssdBw: 0 },
      forced =
        r.off ||
        /cpu-moe|ncmoe|n-cpu|-ot |override-tensor|ngl [0-9]\b|ngl [1-3][0-9]\b/i.test(r.flags);
    return {
      r,
      m,
      v,
      hw,
      moeLayers,
      kvBits,
      forced: forced && moeLayers == null,
      ctx: Math.max(4096, r.prompt + r.out),
    };
  })
  .filter((x) => x !== null);
const CAL0: Calibration = {
  overhead: { base: 0.8, perGpu: 0.5 },
  usable: { 'llama.cpp': 0.97, vllm: 0.95, apple: 0.75, unified: 0.88 },
  osRam: 4,
  speed: {},
  ramEff: 0.6,
  ssdEff: 0.5,
  handoff: 0.0005,
};
// One vote per user, GPU, model and quant, so nobody dominates by submitting a hundred runs.
const med = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y),
    n = s.length;
  return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN;
};
const groups = new Map<string, Placed[]>(),
  nofit: Row[] = [];
for (const x of rows) {
  const opt: Setting = {
    engine: x.r.engine === 'vllm' ? 'vllm' : 'llama.cpp',
    ctx: x.ctx,
    fill: x.r.prompt + x.r.out / 2,
    kvBits: x.kvBits,
  };
  let p = place(x.m, x.v, x.hw, opt, CAL0);
  if (p && !x.hw.unified && x.moeLayers != null)
    p = {
      ...p,
      fExp: Math.min(1, x.moeLayers / x.m.layers),
      fOther: 0,
      fSsd: 0,
      mode: x.moeLayers ? 'split' : 'gpu',
    };
  if (!p) {
    no('would not fit by our maths');
    nofit.push(x);
    continue;
  }
  if (p.mode === 'gpu' && x.forced) {
    no('offloaded by choice');
    continue;
  }
  if (p.mode === 'split' && x.hw.ramBw == null) {
    no('RAM speed unknown');
    continue;
  }
  const k = [x.r.user, x.hw.id, x.moeLayers, x.r.n, x.m.id, x.v.q, x.r.engine, p.mode].join('|');
  const g = groups.get(k) ?? [];
  groups.set(k, g);
  g.push({ ...x, opt, p });
}
// The most the hardware could do if every byte moved at its rated speed with no other cost. Runs more than 15% above that (room for overclocked memory) used a trick they did not declare, such as speculative decoding.
const PERFECT: Calibration = {
    ...CAL0,
    ramEff: 1,
    handoff: 0,
    speed: new Proxy({}, { get: () => ({ eff: 1, dense: 0, moe: 0 }) }),
  },
  tooFast: Case[] = [];
const S = [...groups.values()]
  .map((g): Case => {
    const d = g[0];
    return {
      ...d,
      tps: med(g.map((x) => x.r.tps)),
      n: g.length,
      limit: speed(d.m, d.v, d.p, d.hw, d.opt, PERFECT),
    };
  })
  .filter((d) => {
    if (d.tps <= d.limit * 1.15) return true;
    tooFast.push(d);
    no('faster than its memory allows');
    return false;
  });
const err = (cal: Calibration, d: Case) => Math.log(speed(d.m, d.v, d.p, d.hw, d.opt, cal) / d.tps),
  cost = (cal: Calibration, ds: Case[]) =>
    ds.reduce((a, d) => a + Math.min(0.7, Math.abs(err(cal, d))), 0) / ds.length;
const span = (a: number, b: number, s: number) =>
  Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => a + i * s);
function fit(ds: Case[]): Calibration {
  const cal = structuredClone(CAL0),
    full = ds.filter((d) => d.p.mode === 'gpu');
  for (const key of new Set(full.map((d) => `${d.opt.engine}:${d.hw.vendor}`))) {
    const g = full.filter((d) => `${d.opt.engine}:${d.hw.vendor}` === key),
      dn = g.filter((d) => !d.m.moe),
      mo = g.filter((d) => d.m.moe);
    if (g.length < 6) continue;
    let best: { s: number; eff: number; dense: number; moe: number; n: number } | null = null;
    for (const eff of span(0.3, 1, 0.02)) {
      const one = (set: Case[]) => {
        let b: { c: number | null; s: number } = { c: null, s: 0 };
        if (!set.length) return b;
        for (const c of span(0, 0.02, 0.0005)) {
          const s = cost({ ...cal, speed: { [key]: { eff, dense: c, moe: c } } }, set) * set.length;
          if (b.c === null || s < b.s) b = { c, s };
        }
        return b;
      };
      const a = one(dn),
        b = one(mo),
        s = a.s + b.s;
      if (!best || s < best.s)
        best = { s, eff, dense: a.c ?? b.c ?? 0, moe: b.c ?? a.c ?? 0, n: g.length };
    }
    if (!best) continue;
    cal.speed[key] = {
      eff: +best.eff.toFixed(2),
      dense: +best.dense.toFixed(4),
      moe: +best.moe.toFixed(4),
      setups: best.n,
    };
  }
  // Makers with too few runs borrow the figures of NVIDIA cards.
  const lend = (s: CardSpeed | undefined): CardSpeed | undefined => s && { ...s, setups: 0 },
    nv = cal.speed['llama.cpp:nvidia'];
  for (const v of ['amd', 'intel', 'apple', 'amd-apu', 'nvidia-uma'])
    cal.speed[`llama.cpp:${v}`] ??= lend(nv);
  cal.speed['vllm:nvidia'] ??= lend(nv);
  for (const v of ['amd', 'intel']) cal.speed[`vllm:${v}`] ??= lend(cal.speed['vllm:nvidia']);
  const sp = ds.filter((d) => d.p.mode === 'split');
  if (sp.length) {
    // few setups, so many RAM efficiencies fit about equally well: take the middle of those within 2% of the best
    const bestAt = (e: number) =>
        span(0, 0.0015, 0.00005)
          .map((c) => ({ e, c, s: cost({ ...cal, ramEff: e, handoff: c }, sp) }))
          .reduce((a, b) => (b.s < a.s ? b : a)),
      all = span(0.2, 1, 0.05).map(bestAt),
      low = Math.min(...all.map((x) => x.s)),
      near = all.filter((x) => x.s <= low * 1.02);
    const b = bestAt((near[0].e + near[near.length - 1].e) / 2);
    cal.ramEff = +b.e.toFixed(2);
    cal.handoff = +b.c.toFixed(5);
  }
  return cal;
}
// The check on people it never saw. One split into eight groups moves the result by several points by luck, so it is done for six splits. A person's group depends only on that person, so a new run does not reshuffle the others.
const ROUNDS = 6,
  users = [...new Set(S.map((d) => d.r.user))].sort(),
  foldOf = (u: string, k: number) => createHash('sha1').update(`${k} ${u}`).digest()[0] % 8;
const held: Held[] = [];
for (let k = 0; k < ROUNDS; k++)
  for (let f = 0; f < 8; f++) {
    const cal = fit(S.filter((d) => foldOf(d.r.user, k) !== f));
    for (const d of S.filter((d) => foldOf(d.r.user, k) === f))
      held.push({ d, e: Math.exp(err(cal, d)) });
  }
const stat = (h: Held[]) => {
  const a = h.map((x) => Math.abs(x.e - 1)).sort((x, y) => x - y);
  return a.length
    ? {
        setups: a.length / ROUNDS,
        people: new Set(h.map((x) => x.d.r.user)).size,
        bias: +med(h.map((x) => x.e)).toFixed(2),
        typical: +med(a).toFixed(2),
        within25: +(a.filter((x) => x <= 0.25).length / a.length).toFixed(2),
        range: rng(h.map((x) => 1 / x.e)),
      }
    : null;
};
// where 8 in 10 real runs land, relative to the prediction
function rng(all: number[]): Span {
  const r = [...all].sort((x, y) => x - y),
    part = (q: number) => +r[Math.round(q * (r.length - 1))].toFixed(2);
  return [part(0.1), part(0.9)];
}
const kind = (d: Case) =>
  d.hw.unified
    ? 'unified'
    : `${d.opt.engine}:${d.p.mode === 'split' ? 'split' : d.m.moe ? 'moe' : 'dense'}`;
const error: CalibrationFile['error'] = {};
for (const k of [...new Set(held.map((h) => kind(h.d)))].sort())
  error[k] = stat(held.filter((h) => kind(h.d) === k));
error['llama.cpp:several'] = stat(
  held.filter(
    (h) => (h.d.hw.count ?? 1) > 1 && h.d.opt.engine === 'llama.cpp' && h.d.p.mode === 'gpu',
  ),
); // also counted in dense and moe above
const cal = fit(S),
  source: CalibrationFile['source'] = {
    runsRead: runs.length,
    runsUsed: S.reduce((a, d) => a + d.n, 0),
    setups: S.length,
    people: users.length,
    droppedTooFast: tooFast.length,
    fit: rows.length - nofit.length,
    fitOf: rows.length,
    date: today(),
    method: `8-fold, held out by person, ${ROUNDS} splits`,
  };
// What people's cards really held at the peak, next to the figure the site shows. Theirs also counts the desktop, image parts and bigger prompt chunks, so it is a check on ours, not a correction. One vote per person.
const fit2 = fitter({ cal, engines: read<EnginesFile>('data/engines.json') }),
  byUser: Record<string, number[]> = {};
for (const r of runs) {
  if (
    r.engine !== 'llama.cpp' ||
    r.cls === 'UNIFIED' ||
    !r.peak ||
    r.peak <= 1 ||
    !r.ctx ||
    r.n > MOST ||
    (r.conc ?? 1) > 1 ||
    r.off ||
    /cpu-moe|n-cpu|ngl [0-9]{1,2}\b|override-tensor|-ot /i.test(r.flags) ||
    /\b\d[- ]instances?\b/i.test(r.notes ?? '') // a copy of the model on every card
  )
    continue;
  const g = hwDb.gpus.find((g) => g.id === r.hw),
    m = models.find((m) =>
      r.mid ? m.id === r.mid : RX[m.id].test(`${r.model} ${r.name ?? ''}`.toLowerCase()),
    ),
    v = m && Object.values(m.all).find((v) => q0(v.q) === q0(r.q));
  if (!g || !v || r.peak > g.vram * (r.n || 1) * 1.02) continue;
  const said = `${r.kv ?? ''} ${r.flags}`,
    bits = /q4_|(ctk|cache-type-k)[ =]q4/i.test(said)
      ? 4
      : /q8_|(ctk|cache-type-k)[ =]q8/i.test(said)
        ? 8
        : 16,
    f = fit2('llama.cpp', m, v, { ...g, count: r.n || 1 }, r.ctx, !!(r.spec || r.mtp), bits);
  if (f.no) continue;
  (byUser[r.user] ??= []).push((r.peak * GIB) / f.need);
}
const peaks = Object.values(byUser)
    .map(med)
    .sort((a, b) => a - b),
  part = (p: number) => +peaks[Math.round(p * (peaks.length - 1))].toFixed(2);
const memory: CalibrationFile['memory'] = {
  people: peaks.length,
  runs: Object.values(byUser).flat().length,
  typical: part(0.5),
  range: [part(0.1), part(0.9)],
  half: [part(0.25), part(0.75)],
};
const file: CalibrationFile = { ...cal, error, source, memory };
fs.writeFileSync(at('data/calibration.json'), JSON.stringify(file, null, 1));
console.log('peak VRAM next to ours', memory);
console.log(why);
console.log(source);
console.table(cal.speed);
console.table(error);
console.log('ramEff', cal.ramEff, 'handoff ms per layer', cal.handoff * 1000);
const naive = held.map(({ d }) => ({ d, e: ((d.hw.bw / d.v.gb) * 0.7) / d.tps }));
console.log('naive bandwidth/size*0.7');
console.table(
  Object.fromEntries(
    [...new Set(held.map((h) => kind(h.d)))]
      .sort()
      .map((k) => [k, stat(naive.filter((h) => kind(h.d) === k))]),
  ),
);
if (process.argv.includes('-v'))
  for (const { d, e } of held.slice(0, S.length).sort((a, b) => a.e - b.e))
    console.log(
      e.toFixed(2),
      kind(d),
      d.hw.id,
      'x' + d.hw.count,
      d.m.id,
      d.v.q,
      'real',
      d.tps.toFixed(1),
      'prompt',
      d.r.prompt,
      d.p.mode,
      d.hw.ramBw,
      d.r.user.slice(-4),
      d.r.flags.slice(0, 90).replace(/\s+/g, ' '),
    );
for (const x of nofit)
  console.log(
    'NOFIT',
    x.hw.id,
    'x' + x.hw.count,
    x.hw.vram,
    'ram',
    x.r.ram,
    x.m.id,
    x.v.q,
    x.v.gb.toFixed(1),
    'ctx',
    x.ctx,
    'kvBits',
    x.kvBits,
    'peak',
    x.r.peak,
    x.r.engine,
    x.r.tps,
  );
console.log('fit check: real runs we agree fit', rows.length - nofit.length, 'of', rows.length);
