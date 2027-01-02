import fs from 'node:fs';

import { assert, expect, test } from 'vitest';

import { at, read } from '../scripts/files.ts';
import { publicReports } from '../scripts/llamaperf.ts';
import { machineIn } from '../scripts/machines.ts';
import { omlxReport } from '../scripts/omlx.ts';
import { OPEN, csv, promptIn } from '../scripts/open-data.ts';
import { loadRuns } from '../scripts/sources.ts';
import type { BasaltRun, CurationFile, OmlxRun, RawRun, Report } from '../scripts/types.ts';
import { BRANDS, ofEngine, ofMachine, ofModel } from '../src/lib/brands.ts';
import { loss, scoreAt, tier } from '../src/lib/engine.ts';
import {
  PROOF,
  SCALE,
  about,
  basis,
  day,
  engine,
  inUse,
  keeps,
  others,
  range,
  released,
  rough,
  scoreProof,
  speedProof,
  tok,
} from '../src/lib/format.ts';
import { isSort, leaders, orders } from '../src/lib/ranking.ts';
import {
  GIB,
  MAIN,
  SETUPS,
  SHARE,
  alike,
  bitsOf,
  current,
  good,
  kvBits,
  runner,
  smarter,
  tierOf,
} from '../src/lib/run.ts';
import type {
  CalibrationFile,
  EngineId,
  EnginesFile,
  HandFile,
  HardwareFile,
  InVram,
  KvBits,
  LimitKey,
  LossFile,
  QualityFile,
  Machine,
  MeasuredFile,
  Model,
  ModelsFile,
  PricesFile,
  Run,
  Target,
} from '../src/lib/types.ts';
import { found, need } from './helpers.ts';

const text = (p: string) => fs.readFileSync(at(`data/${p}`), 'utf8');
const { models, anchors, waiting, updated } = read<ModelsFile>('data/models.json'),
  hw = read<HardwareFile>('data/hardware.json'),
  cal = read<CalibrationFile>('data/calibration.json'),
  table = {
    ...read<LossFile>('data/quality-loss.json'),
    tests: read<QualityFile>('data/quality-tests.json'),
  },
  prices = read<PricesFile>('data/prices.json'),
  engines = read<EnginesFile>('data/engines.json'),
  measured = read<MeasuredFile>('data/measured.json'),
  ENGINES = Object.keys(engines.engines) as EngineId[];
const R = runner({ models, hw, cal, table, prices, engines, measured }),
  T = (x: Partial<Target> = {}): Target => ({
    score: 0,
    tps: 20,
    ctx: 32768,
    gb: 0,
    eng: null,
    ...x,
  }),
  ANY = T({ tps: 0, ctx: 8192 });
type Counted = Machine & { count: number };
/** They divide a model evenly over the cards, which few models allow for three. */
const SERVERS: EngineId[] = ['vllm', 'sglang'];
const M = (id: string) => found(models, id),
  own = (id: string, x: Partial<Machine> = {}): Counted => ({
    ...found(hw.gpus, id),
    count: 1,
    ram: 64,
    ...x,
  });
const ALL: Counted[] = [
    ...hw.gpus.flatMap((g) => [1, 2, 3, 4].map((count) => own(g.id, { count }))),
    ...hw.unified.flatMap((u) =>
      u.memory.flatMap((gb) =>
        (u.link ? [1, 2, 3, 4] : [1]).map((count) => ({
          ...u,
          unified: true,
          count,
          vram: gb,
          bw: u.bwAt?.[gb] ?? u.bw,
        })),
      ),
    ),
  ],
  spark = (count: number) =>
    found(
      ALL.filter((m) => m.count === count),
      'dgx-spark',
    );
const COMMON = [
    own('rtx-5090'),
    own('rtx-3090'),
    own('rtx-3060'),
    own('rtx-5060-ti-16'),
    own('rx-9070-xt'),
    own('rtx-3090', { count: 2 }),
    ALL[ALL.length - 1],
  ],
  count = (m: Machine, t: Target) => models.filter((x) => R.best(x, m, t)).length;
/** The best way to run a model, where there must be one. */
const best = (x: Model, m: Machine, t: Target) => need(R.best(x, m, t), `${x.id} on ${m.id}`),
  packsOf = (id: string) => need(engines.packs[id]),
  setupsOf = (id: string) => need(engines.setups[id]);
const every = (f: (o: InVram, x: Model, m: Counted, ctx: number) => void, ctx = [8192, 131072]) => {
  let n = 0;
  for (const m of ALL)
    for (const x of models)
      for (const c of ctx)
        if (x.ctx >= c)
          for (const o of R.options(x, m, c).list) {
            f(o, x, m, c);
            n++;
          }
  assert.ok(n > 5000, `only ${n} checked`);
};

test('the model stays in VRAM: every option fits, and only tables or context sit outside', () => {
  every((o, x, m) => {
    const id = `${m.id} x${m.count} ${x.id} ${o.e} ${o.v.q}`;
    assert.ok(o.f.need <= o.f.cap && o.f.cap <= m.vram * m.count * GIB + 1e-9, id);
    if (!engines.table[x.id])
      assert.ok(
        o.f.out < 4.2,
        `${id}: ${o.f.out} GB outside VRAM is more than a word table and an image encoder`,
      );
    if (o.f.kvOut) assert.ok(engines.kv[x.id]?.engine === o.e, id);
  });
});
test('numbers are sane and ranges contain them', () =>
  every((o, x, m) => {
    const id = `${m.id} x${m.count} ${x.id} ${o.e} ${o.v.q} ${o.basis} ${o.lo} ${o.tps} ${o.hi}`;
    assert.ok(o.tps > 0.3 && o.tps < 2500, id);
    assert.ok(o.lo <= o.tps && o.tps <= o.hi, id);
    assert.ok(o.kept > 0 && o.kept <= 1, id);
    for (const s of [tok(o), range(o), basis(o), keeps(o), engine(o)])
      assert.notMatch(s, /NaN|undefined|null/, id);
  }));
test('context size per token matches what people measured and what engines publish', () => {
  const near = (a: number, b: number, tol: number, what: string) =>
      assert.ok(Math.abs(a / b - 1) <= tol, `${what}: we say ${Math.round(a)}, real ${b}`),
    card = (id: string, gb = 32) => own(id, { vram: gb });
  const per = (e: EngineId, id: string, bits: KvBits) => {
    const f = (c: number) => R.fit(e, M(id), M(id).quants[0], card('rtx-5090'), c, false, bits).kv;
    return ((f(102400) - f(0)) * 1e9) / 102400;
  };
  near(per('llama.cpp', 'qwen3.8-27b', 16), 66566, 0.01, 'Qwen3.8 27B, 8K to 128K');
  near(per('strata', 'qwen3.8-flash-next', 8), 16499, 0.03, 'Flash Next on Strata');
  // It runs its 22 layers twice and keeps a context for each pass: 8 heads, a key and a value of 128, two bytes each
  assert.strictEqual(M('nanbeige4.3-3b').kvTok, 2 * 22 * 8 * 2 * 128 * 2);
  const pack = (id: string, vram: number, bits: KvBits) =>
    R.fit('basalt', M(id), packsOf(id)[0], card('rtx-5090', vram), 8192, true, bits);
  const full = (id: string) => {
    const f = (c: number) =>
      R.fit('basalt', M(id), packsOf(id)[0], card('rtx-pro-6000', 96), c, true, 8).kv;
    return (f(1048576) - f(0)) / GIB;
  };
  near(full('hy4-flash'), 8.4, 0.02, 'Hy4-flash, 1M on Basalt, GiB');
  near(full('mistral-5-nano'), 6.4, 0.02, 'Mistral 5 Nano, 1M on Basalt, GiB');
  near(
    R.fit('tensorfold', M('glm-5.3-flash'), setupsOf('glm-5.3-flash')[0], spark(1), 8192, true)
      .room,
    805888,
    0.03,
    'GLM-5.3-Flash on one Spark',
  );
  near(pack('qwen3.8-27b', 32, 16).room, 190000, 0.06, 'Qwen3.8 27B, 32 GB, 16-bit');
  assert.strictEqual(pack('qwen4-35b', 32, 4).room, 1048576, 'Basalt holds 1M in 4-bit on a 5090');
  assert.ok(pack('qwen4-35b', 32, 8).room < 1e6);
  assert.ok(SHARE[4] < SHARE[8] && SHARE[8] < SHARE[16]);
});
test('the longest context shown is the longest that fits', () =>
  every((o, x, m, c) => {
    const id = `${m.id} x${m.count} ${x.id} ${o.e} ${o.v.q}`,
      at = (n: number) => {
        const f = R.fit(o.e, x, o.v, { ...m, count: o.cards }, n, o.draft);
        return f.full <= f.cap + 1e-6;
      };
    assert.ok(o.f.room <= x.ctx && at(o.f.room), id);
    if (o.f.room < Math.min(x.ctx, o.v.ctx ?? x.ctx)) assert.ok(!at(o.f.room + 2), id);
    assert.ok(!o.v.ctx || o.f.room <= o.v.ctx, id);
    if (!o.f.kvOut) assert.ok(o.f.room >= c, id);
  }));
test('engines only appear on hardware they support', () =>
  every(
    (o, x, m) => {
      const e = engines.engines[o.e];
      if (e.ids) {
        assert.ok(e.ids.includes(m.id), `${o.e} on ${m.id}`);
        assert.ok(
          SETUPS.includes(o.e) ? setupsOf(x.id).some((s) => s === o.v) : engines.packs[x.id],
        );
      } else assert.ok(e.vendors?.includes(m.vendor), `${o.e} on ${m.id}`);
    },
    [8192],
  ));
test('best reaches the target', () => {
  for (const m of ALL)
    for (const t of [
      T(),
      T({ score: 20 }),
      T({ tps: 100, gb: 20 }),
      T({ ctx: 262144 }),
      T({ eng: 'llama.cpp' }),
      T({ eng: 'fast' }),
    ])
      for (const x of models) {
        const o = R.best(x, m, t);
        if (!o) continue;
        assert.ok(
          o.tps >= t.tps &&
            x.ctx >= t.ctx &&
            (!t.gb || o.v.gb <= t.gb) &&
            (!t.eng || t.eng === 'fast' || o.e === t.eng),
          `${m.id} ${x.id}`,
        );
        if (t.score) assert.ok(Math.round(need(o.score)) >= t.score);
      }
});
const common = (e: EngineId) => !!engines.engines[e].common;
test('llama.cpp comes first wherever it does the job, then the other common engines, and faster ones are named only when they clearly are', () => {
  let main = 0,
    other = 0,
    named = 0;
  for (const m of ALL)
    for (const t of [T(), T({ tps: 100 }), T({ ctx: 131072 })])
      for (const x of models) {
        const o = R.best(x, m, t);
        if (!o) continue;
        const id = `${m.id} x${m.count} ${x.id}`,
          ok = R.options(x, m, t.ctx).list.filter((q) => q.tps >= t.tps);
        if (o.e === MAIN) main++;
        else {
          other++;
          assert.ok(
            !ok.some(
              (q) =>
                q.e === MAIN &&
                alike(q, o) &&
                !(q.basis === 'estimate' && common(o.e) && speedProof(o) !== 'estimate'),
            ),
            `${id}: llama.cpp could do it`,
          );
          if (!common(o.e))
            assert.ok(
              !ok.some((q) => common(q.e) && alike(q, o)),
              `${id}: a common engine could do it`,
            );
        }
        const l = R.quicker(x, m, t, o);
        assert.ok(l.length < 3 && new Set(l.map((q) => common(q.e))).size === l.length, id);
        for (const q of l) {
          named++;
          assert.ok(
            common(q.e) || q.basis !== 'estimate',
            `${id}: a guess is not enough to suggest ${q.e}`,
          );
          if (!q.f) assert.ok((q.people ?? 0) >= 3, id);
          assert.ok(
            q.e !== o.e && q.tps > o.tps * 1.2 && q.tps >= t.tps && alike(q, o),
            `${id}: ${q.e} ${q.tps} against ${o.tps}`,
          );
        }
        for (const eng of ['fast', 'vllm'] as const)
          assert.deepEqual(
            R.quicker(x, m, { ...t, eng }, o),
            [],
            'someone who chose an engine gets no other',
          );
      }
  assert.ok(main > other * 3 && other > 0 && named > 100, `${main} ${other} ${named}`);
});
test('Qwen4 35B on an RTX 5090: llama.cpp is shown, a server engine and Basalt are clearly faster', () => {
  const x = M('qwen4-35b'),
    m = own('rtx-5090'),
    by = Object.fromEntries(R.perEngine(x, m, T()).map((o) => [o.e + (o.draft ? '+' : ''), o])),
    o = best(x, m, T({ eng: 'basalt' })),
    a = best(x, m, T());
  assert.deepEqual([a.e, a.draft, a.basis], ['llama.cpp', true, 'measured']);
  assert.ok(a.tps > 200 && a.tps < 400 && (a.people ?? 0) >= 3);
  // vLLM and SGLang are close, so new runs can swap them
  const server = best(x, m, T({ eng: 'common' })).e;
  assert.include(['vllm', 'sglang'], server);
  assert.deepEqual(
    R.quicker(x, m, T(), a).map((q) => q.e),
    [server, 'basalt'],
  );
  assert.ok(by['llama.cpp'].tps > 170 && by['llama.cpp'].tps < 230, `plain ${by['llama.cpp'].tps}`);
  assert.strictEqual(o.e, 'basalt');
  assert.strictEqual(o.basis, 'measured');
  assert.ok((o.people ?? 0) > 20 && o.tps > 450 && o.tps < 650 && o.hi < 900, `${o.tps} ${o.hi}`);
  const { prose = 0, structured = 0 } = o.test ?? {};
  assert.ok(
    prose > 0 && prose < o.tps && structured > o.tps * 1.5,
    'the same people, by kind of text',
  );
  assert.ok(by['llama.cpp+'].tps > 200 && by['llama.cpp+'].tps < 400);
  assert.ok(by['vllm+'].tps > by['llama.cpp+'].tps * 1.2);
  assert.ok(o.f.out > 10, 'its lookup table sits outside VRAM');
});
test('Basalt: same chip, same speed; smaller cards are slower, and 16 GB cards get the largest pack that fits', () => {
  const x = M('qwen4-35b'),
    on = (id: string) => R.options(x, own(id), 32768).list.filter((o) => o.e === 'basalt'),
    top = (id: string) => on(id)[0].tps,
    pack = (id: string) => need(on(id).find((o) => o.v.q === 'NVFP4')).tps,
    a = pack('rtx-5090'),
    b = pack('rtx-pro-6000');
  assert.ok(Math.abs(b / a - 1) < 0.1, `PRO 6000 ${b}, 5090 ${a}`);
  for (const id of ['rtx-5080', 'rtx-5070-ti', 'rtx-5060-ti-16']) {
    assert.ok(top(id) < a * 0.85, `${id} ${top(id)}`);
    assert.strictEqual(best(x, own(id), T({ eng: 'basalt' })).v.q, 'STQ 2.75-bit', id);
  }
});
test('DeepSeek V4.1 Flash: 2.92-bit EXL3 on two linked DGX Sparks, 1.55-bit on one', () => {
  const x = M('deepseek-v4.1-flash'),
    two = best(x, spark(2), T()),
    one = best(x, spark(1), T());
  assert.deepEqual(
    [two.e, two.v.q, two.cards, Math.round(two.tps)],
    ['tensorfold', 'EXL3 2.92 bpw', 2, 65],
  );
  assert.deepEqual([one.e, one.v.q, one.cards, one.tps], ['tensorfold', 'EXL3 1.55 bpw', 1, 34]);
  assert.ok(two.kept > one.kept && need(two.score) > need(one.score));
  assert.strictEqual(
    models
      .map((y) => R.best(y, spark(2), T()))
      .filter((o) => o !== null)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0].v.q,
    'EXL3 2.92 bpw',
    'smartest on two Sparks',
  );
  assert.ok(two.f.need > 128 * GIB, 'needs both');
  assert.ok(two.f.out > 190 && one.f.out > 190, 'the lookup table stays on the SSD');
  for (const n of [1, 2])
    assert.ok(R.best(x, spark(n), T({ ctx: 1048576 })), 'the full 1M context fits');
  for (const id of ['rtx-5090', 'rtx-pro-6000'])
    assert.strictEqual(R.best(x, own(id), T({ tps: 0 })), null, id);
});
test('GLM-5.3-Flash, Mistral 5 Flash and Hy4-flash on DGX Spark follow the published setups', () => {
  const on = (id: string, n: number, t = T()) => {
    const o = R.best(M(id), spark(n), t);
    return o && ([o.e, o.v.q, o.cards, Math.round(o.tps), speedProof(o)] as const);
  };
  assert.deepEqual(on('glm-5.3-flash', 1), ['llama.cpp', 'UD-Q2_K_XL', 1, 29, 'published']);
  const flash = M('glm-5.3-flash'),
    alone = need(R.best(flash, spark(1), T()));
  assert.deepEqual(
    R.quicker(flash, spark(1), T(), alone).map((q) => [q.e, q.v.q, Math.round(q.tps)]),
    [['tensorfold', 'EXL3 2.5 bpw', 45]],
    'about as good and faster, so it is named next to it',
  );
  assert.deepEqual(
    need(on('glm-5.3-flash', 2)).filter((_, i) => i !== 3),
    ['vllm', 'NVFP4', 2, 'verified'],
    'six people ran the common engine',
  );
  const pair = need(on('glm-5.3-flash', 2, T({ eng: 'fast' })));
  assert.deepEqual(
    [pair[0], pair[1], pair[2], pair[4]],
    ['tensorfold', 'EXL3 4 bpw', 2, 'verified'],
    'the 2.5-bit file is faster but strays twice as far from the original',
  );
  assert.ok(pair[3] > 42 && pair[3] < 62, `three people got 41 to 61, we say ${pair[3]}`);
  for (const id in engines.setups)
    for (const s of setupsOf(id))
      if (s.bits < 3.5 && id !== 'deepseek-v4.1-flash')
        assert.notStrictEqual(
          s.tier,
          'Q4',
          `${id} ${s.q}: a small file needs a measurement to count as 4-bit`,
        );
  assert.deepEqual(
    on('mistral-5-flash', 1),
    ['hyperflare', 'EXL3 1.90 bpw', 1, 31, 'published'],
    'one engine squeezes it into a single Spark',
  );
  assert.deepEqual(on('mistral-5-flash', 2), ['tensorfold', 'EXL3 3.0 bpw', 2, 44, 'published']);
  const h = best(M('hy4-flash'), spark(1), T());
  assert.deepEqual([h.e, h.draft, h.tps, h.test?.by], ['llama.cpp', true, 32.8, 'sxuff']);
  const b = need(R.options(M('hy4-flash'), spark(1), 32768).list.find((o) => o.e === 'basalt'));
  assert.ok(
    b.basis === 'measured' && b.tps > 25 && b.tps < 40,
    'people get more than the first published 22',
  );
  for (const o of R.options(M('hy4-flash'), spark(1), 32768).list)
    if (o.e === 'llama.cpp' && (!o.draft || tierOf(o.v.q) !== 'Q4'))
      assert.notStrictEqual(
        o.basis,
        'bench',
        `${o.v.q}: that test was one 4-bit file, drafting on`,
      );
  const pro = own('rtx-pro-6000', { count: 2 }),
    glm = M('glm-5.3-flash');
  for (const o of [
    best(glm, pro, T({ eng: 'fast' })),
    need(R.quicker(glm, pro, T(), best(glm, pro, T())).at(-1)),
  ])
    assert.ok(o.e === 'tensorfold' && o.tps > 235 && o.tps < 250, `${o.e} ${o.tps}`);
  for (const id of ['glm-5.3-flash', 'mistral-5-flash'])
    assert.strictEqual(R.best(M(id), own('rtx-pro-6000'), T({ tps: 0 })), null, id);
});
test('Hy4.1 on Basalt needs system RAM, and what people got replaces the published result', () => {
  const run = (ram: number) =>
    R.perEngineRam(M('hy4.1-flash'), own('rtx-5090', { ram }), T()).find((o) => o.e === 'basalt');
  assert.strictEqual(run(64), undefined);
  const o = need(run(128));
  assert.deepEqual([o.basis, o.draft, o.v.q, o.v.gb], ['measured', true, 'NVFP4', 158.8]);
  assert.ok(need(o.people) >= 2 && o.tps > 54, 'faster than the first published 54');
  assert.ok(o.ram > 80, 'the experts alone take 84 GB');
});
test('Hyperflare: its own setups only, up to the context they were built for, and RAM where its makers say so', () => {
  const list = (id: string, m: Counted, ctx = 32768) =>
    R.options(M(id), m, ctx).list.filter((o) => o.e === 'hyperflare');
  for (const e of SETUPS)
    for (const x of models)
      for (const m of [own('rtx-pro-6000', { count: 4 }), own('rtx-5090'), spark(4)])
        for (const o of R.options(x, m, 8192).list)
          if (o.e === e) assert.strictEqual(setupsOf(x.id).find((s) => s === o.v)?.engine, e, x.id);
  const pair = own('rtx-pro-6000', { count: 2 });
  assert.strictEqual(list('hy4-flash', pair)[0]?.f.room, 131072);
  assert.strictEqual(list('hy4-flash', pair, 262144).length, 0, 'it was built for 128K');
  assert.ok(list('qwen4-35b', own('rtx-5090'))[0].tps > 400);
  assert.strictEqual(list('qwen4-35b', own('rtx-4090')).length, 0, 'not made for older cards');
  const alone = (ram: number) =>
    R.perEngineRam(M('deepseek-v4.1-flash'), own('rtx-pro-6000', { ram }), T()).find(
      (o) => o.e === 'hyperflare',
    );
  assert.strictEqual(alone(128), undefined, 'its makers ask for 192 GB of RAM');
  assert.strictEqual(alone(256)?.ram, 185);
  assert.strictEqual(ofEngine('hyperflare'), 'nvidia');
});
test('TensorFold and Hyperflare show published setups only, and another Spark never makes anything slower', () => {
  every(
    (o, x, m) => {
      if (SETUPS.includes(o.e)) {
        assert.ok(['bench', 'measured'].includes(o.basis));
        assert.ok(o.test?.by && o.test.url?.startsWith('https:'));
        assert.strictEqual(setupsOf(x.id).find((s) => s === o.v)?.gpu, m.id);
      } else if (
        o.cards > 1 &&
        (m.unified || o.e === 'basalt' || (o.cards === 3 && SERVERS.includes(o.e)))
      )
        assert.ok(
          [...measured.rows, ...engines.bench].some(
            (r) =>
              r.engine === o.e && r.model === x.id && r.gpu === m.id && r.n === o.cards && !r.spill,
          ),
          `${m.id} ${x.id} ${o.e}: nobody showed it on ${o.cards}`,
        );
    },
    [8192],
  );
  for (const x of models) {
    for (const n of [2, 3, 4]) {
      const a = R.best(x, spark(n - 1), T()),
        b = R.best(x, spark(n), T());
      if (a) assert.ok(b && (b.tps >= a.tps || b.kept > a.kept), `${x.id} on ${n}`);
    }
  }
  assert.strictEqual(
    R.shop.find((m) => m.id === 'dgx-spark' && m.count === 2)?.usd,
    2 * need(prices.unified['dgx-spark:128']).usd,
  );
});
test('a guess only beats a real run when it is clearly faster', () => {
  for (const m of COMMON)
    for (const x of models)
      for (const eng of [null, 'fast'] as const) {
        const o = R.best(x, m, { ...ANY, eng });
        if (!o || speedProof(o) !== 'estimate') continue;
        for (const q of R.options(x, m, ANY.ctx).list)
          if (speedProof(q) !== 'estimate' && good(q) && (eng || q.e === o.e))
            assert.ok(o.lo >= q.tps, `${m.id} ${x.id}: guess ${o.lo}, real ${q.tps} on ${q.e}`);
      }
});
test('models with a part in RAM come only from real runs on that same card', () => {
  let n = 0;
  for (const m of ALL)
    for (const x of models) {
      const o = R.spilled(x, { ...m, ram: 256 }, ANY);
      if (!o) continue;
      n++;
      assert.ok(
        measured.rows.some(
          (r) =>
            r.spill && r.model === x.id && r.gpu === m.id && r.engine === o.e && r.tps === o.tps,
        ) ||
          engines.bench.some(
            (b) => b.spill && b.model === x.id && b.gpu === m.id && b.chat === o.tps,
          ),
        `${m.id} ${x.id}`,
      );
    }
  assert.ok(n > 10);
  assert.strictEqual(
    R.spilled(M('mistral-5-nano'), own('rtx-5090', { ram: 16 }), T()),
    null,
    'needs the RAM for it',
  );
  // An open card compares the engines there too, and the one it shows is among them
  for (const id of ['rtx-5090', 'rtx-5070-ti', 'rtx-3090'])
    for (const x of models) {
      const m = own(id, { ram: 256 }),
        o = R.spilled(x, m, T());
      if (!o) continue;
      const l = R.perEngineRam(x, m, T());
      assert.ok(
        l.some((q) => q.e === o.e && q.draft === o.draft && q.tps === o.tps),
        `${id} ${x.id}`,
      );
      assert.strictEqual(new Set(l.map((q) => q.e + q.draft)).size, l.length);
    }
  // Its lookup table is smaller in the smaller versions, so the rest of the file needs more RAM than it once seemed
  const deep = M('deepseek-v4.1-flash');
  for (const id of ['rtx-5090', 'rtx-5070-ti']) {
    assert.strictEqual(
      R.spilled(deep, own(id, { ram: 64 }), T()),
      null,
      `${id}: 64 GB of RAM is far too little`,
    );
    assert.ok(need(R.spilled(deep, own(id, { ram: 256 }), T())).ram > 90, id);
  }
});
test("with a part in RAM, people's runs replace the maker's own figure, at the size of the maker's file", () => {
  const x = M('mistral-5-nano'),
    row = measured.rows.find(
      (r) => r.spill && r.model === x.id && r.gpu === 'rtx-5090' && r.engine === 'basalt',
    )!,
    o = need(R.spilled(x, own('rtx-5090', { ram: 64 }), { ...ANY, eng: 'basalt' }));
  assert.ok(row.people > 0);
  assert.strictEqual(o.basis, 'measured');
  assert.strictEqual(o.tps, row.tps);
  assert.strictEqual(o.v.gb, engines.packs[x.id]![0].gb);
});
test('a harder target never finds more, and a second card never finds less', () => {
  for (const m of COMMON)
    for (const [k, v] of [
      ['score', [0, 10, 20, 30]],
      ['tps', [0, 20, 60, 200]],
      ['ctx', [8192, 131072, 262144, 1048576]],
      ['gb', [0, 40, 20, 8]],
    ] as [LimitKey, number[]][]) {
      const n = v.map((x) => count(m, { ...ANY, [k]: x }));
      n.reduce((a, b) => {
        assert.ok(b <= a, `${m.id} ${k}: ${n.join(', ')}`);
        return b;
      });
    }
  for (const g of hw.gpus)
    assert.ok(count(own(g.id, { count: 2 }), ANY) >= count(own(g.id), ANY), g.id);
});
test('every model is listed or has a reason', () => {
  for (const m of ALL)
    for (const t of [
      T(),
      T({ score: 34, tps: 200 }),
      T({ gb: 8 }),
      T({ ctx: 1048576 }),
      T({ eng: 'basalt' }),
    ])
      for (const x of models)
        if (!R.best(x, m, t)) {
          const w = R.miss(x, m, t);
          assert.ok(
            w.what === 'engine' ||
              w.what === 'unscored' ||
              ('value' in w && Number.isFinite(w.value)) ||
              (w.what === 'memory' && w.value === null),
            `${m.id} ${x.id} ${JSON.stringify(w)}`,
          );
        }
  for (const x of models.filter((x) => !x.score))
    assert.strictEqual(
      R.best(x, own('rtx-5090'), T({ score: 4 })),
      null,
      'no score, no intelligence match',
    );
});
test('an impossible target offers one step back that works', () => {
  const stops = {
      score: [0, 10, 20, 30],
      tps: [0, 20, 60, 200, 700],
      ctx: [8192, 32768],
      gb: [8, 20, 40, 0],
    },
    m = own('rtx-3060'),
    t = T({ score: 10, tps: 200 });
  assert.strictEqual(count(m, t), 0);
  const s = R.relax(m, t, stops);
  assert.ok(s.length);
  for (const { key, value, n } of s) {
    const to = { ...t, [key]: value };
    assert.strictEqual(models.filter((x) => current(x) && R.best(x, m, to)).length, n);
  }
});
test("someone's own card, not in the list, works too", () => {
  const m: Machine = {
    id: 'custom',
    name: 'Your card',
    vendor: 'nvidia',
    vram: 24,
    bw: 900,
    count: 1,
    ram: 64,
  };
  assert.strictEqual(count(m, T()), count(own('rtx-3090'), T()));
  assert.strictEqual(best(M('qwen4-35b'), m, T()).basis, 'estimate');
});
test('the cheapest card is the cheapest, and every price has a source', () => {
  R.shop.reduce((a, b) => {
    assert.ok(b.usd >= a.usd);
    return b;
  });
  assert.ok(R.shop.length > 50);
  assert.match(prices.updated, /^\d{4}-\d\d-\d\d$/);
  for (const x of models) {
    const c = R.cheapest(x, T());
    if (c?.m.old) assert.ok(['measured', 'bench'].includes(c.o.basis));
    if (c)
      for (const m of R.shop)
        if (m.usd < c.m.usd) {
          const o = R.best(x, m, T());
          assert.ok(
            !o ||
              o.kept < 0.85 ||
              ((m.old || m.count > 2) && !['measured', 'bench'].includes(o.basis)),
            `${x.id} ${m.label}`,
          );
        }
  }
  for (const g of hw.gpus) {
    const p = prices.gpus[g.id];
    if (g.sold) assert.ok(p, `${g.id} has a sales page but no price`);
    if (p) assert.ok(p.usd > 50 && p.usd < 40000 && p.url && p.date && p.kind, g.id);
  }
});
test('runs collected by hand are complete, and reports we rejected stay out', () => {
  const h = read<HandFile>('data/by-hand.json'),
    gone = new Set(h.skip.map((s) => s.url));
  for (const r of h.rows) {
    const id = `${r.model} ${r.gpu} ${r.q}`;
    assert.ok(M(r.model), id);
    assert.ok(
      ALL.some((m) => m.id === r.gpu),
      id,
    );
    assert.ok(
      bitsOf(r.q) && r.tps > 0 && r.url.startsWith('https:') && /^2026-\d\d-\d\d$/.test(r.at),
      id,
    );
    assert.ok(engines.engines[r.engine ?? 'llama.cpp'], id);
    assert.ok(
      r.person === undefined || Number.isInteger(r.person),
      `${id}: a number, never a name`,
    );
    assert.ok((r.prompt ?? 0) <= 16384, `${id}: a very long prompt`);
  }
  for (const s of h.skip) assert.ok(s.why.length > 10, s.url);
  const kept = (r: Run) =>
    h.rows.some(
      (k) =>
        k.url === r.url &&
        k.model === r.model &&
        k.gpu === r.gpu &&
        Math.abs(k.tps / r.tps - 1) < 0.005,
    );
  for (const r of measured.rows)
    assert.ok(
      !r.url || !gone.has(r.url) || kept(r),
      `${r.url}: only the figure we took by hand may be shown`,
    );
});
test('version labels are read correctly', () => {
  for (const [q, bits, tier] of [
    ['UD-Q4_K_M', 4.6, 'Q4'],
    ['Q8_0', 8.5, 'Q8'],
    ['FP8', 8.5, 'Q8'],
    ['NVFP4', 4.8, 'Q4'],
    ['BF16', 16, 'full'],
    ['UD-IQ3_XXS', 3.6, 'Q3'],
    ['4.25bpw', 4.25, 'Q4'],
    ['MLX-8bit', 8.5, 'Q8'],
    ['4-bit', 4.8, 'Q4'],
    ['oQ6e', 6.6, 'Q6'],
    ['oQ2.5e', 2.6, 'Q2'],
    ['3.1-bit', 3.1, 'Q3'],
    ['MXFP8', 8.5, 'Q8'],
    ['NVFP4-DQ8', 4.8, 'Q4'],
    ['3.375 bpw', 3.375, 'Q3'],
  ] as [string, number, string][]) {
    assert.strictEqual(bitsOf(q), bits, q);
    assert.strictEqual(tierOf(q), tier, q);
  }
  assert.strictEqual(bitsOf('custom'), null);
  // What a Mac file loses is read from its name too.
  for (const [q, t] of [
    ['8-bit', 'Q8'],
    ['4-bit', 'Q4'],
    ['3-bit', 'Q3'],
    ['2.5-bit', 'Q2'],
    ['3.07bpw', 'Q3'],
    ['oQ2.5e', 'Q2'],
  ] as const)
    assert.strictEqual(tier(q), t, q);
});
test('estimates stay close to runs of people they never saw', () => {
  const typical = (k: string) => need(measured.error[k], k).typical;
  assert.ok(
    typical('llama.cpp|false') <= 0.2 &&
      typical('llama.cpp|true') <= 0.35 &&
      typical('vllm|true') <= 0.4 &&
      typical('vllm|false') <= 0.35,
  );
  assert.ok(typical('basalt|true') <= 0.25 && typical('mlx|true') <= 0.35);
  assert.ok(measured.runs > 2000 && measured.people > 400);
});
test('no names of the people who shared runs are published', () => {
  for (const { by, url, recipes, prose: _p, structured: _s, ...r } of measured.rows) {
    assert.deepEqual(Object.keys(r).sort(), [
      'draft',
      'engine',
      'gpu',
      'hi',
      'lo',
      'model',
      'n',
      'people',
      'runs',
      'spill',
      'tier',
      'tps',
    ]);
    assert.ok(by === undefined || (typeof by === 'string' && r.people === 0 && url));
    assert.ok(recipes === undefined || by);
    assert.ok(url === undefined || (url.startsWith('https:') && r.people < 2));
  }
  assert.notMatch(text('measured.json'), /"user/);
});
test('every model, machine and engine has its logo, in both modes', () => {
  for (const [n, b] of [
    ...[...models, ...waiting].map((x) => [x.name, ofModel(x)]),
    ...ENGINES.map((id) => [engines.engines[id].name, ofEngine(id)]),
    ...[...hw.gpus, ...hw.unified].map((m) => [m.name, ofMachine(m)]),
  ]) {
    if (!b) throw new Error(`no logo for ${n}`);
    assert.ok(BRANDS[b], n);
    for (const f of [
      BRANDS[b].file,
      ...(BRANDS[b].dark ? [BRANDS[b].file.replace('.', '-dark.')] : []),
    ])
      assert.ok(fs.existsSync(new URL('../public/brands/' + f, import.meta.url)), f);
  }
});
test('the interface stays neutral: only data, the logo and focus rings have colour', () => {
  const css = fs.readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8'),
    free = new Set(['brand', 'score', 'speed', 'context', 'ring', 'destructive']);
  for (const [, k, v] of css.matchAll(/^\s*--([a-z-]+): (#[0-9a-f]{6}|oklch\([^)]*\));/gm))
    if (!free.has(k)) assert.match(v, /^oklch\(\S+ 0 0/, `--${k} is ${v}`);
});
test('no score runs off the end of its bar', () => {
  for (const m of [...models, ...waiting]) if (m.score) assert.ok(m.score.value <= SCALE, m.id);
});
test('reference scores are in order', () => {
  assert.ok(anchors.length > 5);
  anchors.reduce((a, b) => {
    assert.ok(b.value >= a.value);
    return b;
  });
});
test('the list and the model page give a version the same score', () =>
  every(
    (o, x) => {
      if (x.score)
        assert.strictEqual(
          o.score,
          scoreAt(x.score.value, loss(x, { q: o.v.tier ?? o.v.q }, table).mid, table.slope),
          `${x.id} ${o.v.q}`,
        );
      else assert.strictEqual(o.score, null);
    },
    [8192],
  ));
test('memory and context rankings use the selected setup and share first place on ties', () => {
  const x = M('muse-glimmer-1.5'),
    o = need(R.best(x, own('rtx-5090'), T())),
    setup = (need: number, room: number) => ({
      x,
      o: { ...o, f: { ...o.f, need, room } },
      usd: null,
    }),
    small = setup(17.1, 65536),
    long = setup(17.2, 131072),
    both = setup(17.1, 131072),
    rows = [long, small, both],
    lead = leaders(rows.map((r) => r.o));
  assert.deepEqual(rows.toSorted(orders.memory), [small, both, long]);
  assert.deepEqual(rows.toSorted(orders.context), [long, both, small]);
  assert.deepEqual(lead(both.o), { smart: false, fast: false, memory: true, context: true });
  assert.isFalse(lead(long.o).memory);
  assert.isFalse(lead(small.o).context);
  assert.isFalse(leaders([o])(o).memory);
  assert.isFalse(leaders([o])(o).context);
  assert.isTrue(isSort('memory'));
  assert.isTrue(isSort('context'));
  assert.isTrue(isSort('new'));
  assert.isFalse(isSort('constructor'));
});
test('smartest: scored models first, then Epoch order, never just the fastest', () => {
  const on = (id: string) =>
      models
        .flatMap((x) => {
          const o = R.best(x, own(id), T());
          return o ? [{ x, o }] : [];
        })
        .sort(smarter),
    top = (id: string) => on(id)[0].x.id;
  assert.deepEqual(['rtx-5060-ti-16', 'rtx-3090', 'rtx-5090', 'rtx-pro-6000'].map(top), [
    'muse-glimmer-1.5',
    'muse-glimmer-1.5',
    'muse-glimmer-1.5',
    'mistral-5-nano',
  ]);
  for (const g of hw.gpus) {
    const s = on(g.id).map((e) => e.o.score);
    assert.ok(s.findLastIndex((v) => v !== null) < (s.indexOf(null) + 1 || Infinity), g.id);
  }
});
test('every model says when it came out, and newest first follows that day', () => {
  for (const x of models) {
    for (const d of [x.released, x.updated ?? x.released]) {
      assert.strictEqual(new Date(d).toISOString().slice(0, 10), d, x.id);
      assert.ok(d <= updated, x.id);
    }
    // The page says so: "all of them came out in August 2026 or later"
    assert.ok(x.released >= '2026-08-01', x.id);
    assert.ok(!x.updated || x.updated > x.released, x.id);
  }
  const m = own('rtx-5090'),
    rows = models.flatMap((x) => {
      const o = R.best(x, m, T());
      return o ? [{ x, o, usd: null }] : [];
    }),
    days = rows.toSorted(orders.new).map((r) => r.x.released);
  assert.ok(new Set(days).size > 2);
  assert.deepEqual(days, days.toSorted().reverse());
  assert.strictEqual(released(M('muse-glimmer-1.5')), 'Dec 2026');
  assert.strictEqual(released(M('deepseek-v4.1-flash')), 'Sep 2026, updated Dec 2026');
  assert.strictEqual(released(M('hy4-flash'), day), '17 November 2026');
});
test('models that are not ready yet stay out of the list, and say what they wait for', () => {
  assert.deepEqual(
    waiting.map((w) => [w.id, !!w.score]),
    [
      ['kimi-k3.2-flash', true],
      ['minimax-m4', true],
      ['xing4.1-flash', true],
      ['dory-2.0-4b', false],
    ],
  );
  for (const w of waiting) {
    assert.ok(!models.some((x) => x.id === w.id), w.id);
    assert.ok(w.needs && w.url.startsWith('https://'), w.id);
    // Nobody can tell when the page was written, so a promise like "in the coming weeks" says nothing
    assert.notMatch(w.needs, /soon|coming|weeks|promised/i, w.id);
  }
});
test('the list is the chosen one, and dropped models are gone from everything the site shows', () => {
  assert.deepEqual(models.map((m) => m.id).sort(), [
    'cascade-3-30b',
    'deepseek-v4.1-flash',
    'ernie-5.5-flash',
    'glm-5.3-flash',
    'glm-5.4',
    'hy4-flash',
    'hy4.1-flash',
    'inkling-2-mini',
    'inkling-2-small',
    'ling-3.3-flash',
    'minicpm5-15b',
    'mistral-5-flash',
    'mistral-5-nano',
    'muse-glimmer-1.5',
    'nanbeige4.3-3b',
    'qwen3.8-27b',
    'qwen3.8-flash-next',
    'qwen4-35b',
  ]);
  for (const f of ['models.json', 'measured.json', 'engines.json']) {
    const t = f === 'models.json' ? JSON.stringify(models) : text(f);
    assert.notMatch(t, /gemma-4|qwen3\.[56]|gpt-oss/i, f);
  }
  assert.ok(measured.learned.runs > measured.runs, 'their runs still teach the engine speeds');
  const used = new Set([
    ...[...models, ...waiting].map(ofModel),
    ...ENGINES.map(ofEngine),
    ...[...hw.gpus, ...hw.unified].map(ofMachine),
  ]);
  for (const b in BRANDS) assert.ok(used.has(b), `${b} logo is not used`);
});
test('a model whose files need a changed llama.cpp never gets a speed on the ordinary one', () => {
  const forked = models.filter((x) => x.fork);
  assert.deepEqual(forked.map((x) => x.id).sort(), ['ernie-5.5-flash', 'ling-3.3-flash']);
  for (const x of forked) {
    assert.match(x.fork!, /^https:\/\/github\.com\//);
    for (const m of ALL)
      for (const o of [...R.options(x, m, 8192).list, ...R.perEngineRam(x, m, ANY)])
        assert.ok(o.e !== 'llama.cpp' && o.e !== 'strata', `${x.id} on ${m.id}: ${o.e}`);
    assert.ok(
      ALL.some((m) => R.best(x, m, ANY)),
      x.id,
    );
  }
});
test('the home page offers only models worth picking, and what replaced the others is better', () => {
  assert.deepEqual(
    models
      .filter(current)
      .map((x) => x.id)
      .sort(),
    [
      'deepseek-v4.1-flash',
      'inkling-2-mini',
      'ling-3.3-flash',
      'mistral-5-flash',
      'mistral-5-nano',
      'muse-glimmer-1.5',
      'nanbeige4.3-3b',
      'qwen4-35b',
    ],
  );
  const old = models.filter((x) => x.supersededBy);
  assert.strictEqual(old.length, 8);
  for (const x of old) {
    const by = M(x.supersededBy!);
    assert.ok(current(by), `${by.id} is itself not on the home page`);
    // Its page says so: "scores higher on nearly all the same hardware"
    const on = ALL.filter((m) => R.best(x, m, T())),
      both = on.filter((m) => R.best(by, m, T()));
    assert.ok(both.length >= 0.9 * on.length, `${by.id} fits ${both.length} of ${on.length}`);
    for (const m of both)
      assert.ok(best(by, m, T()).score! > best(x, m, T()).score!, `${x.id} on ${m.id}`);
  }
});
test('no speed or memory figure reads like a promise', () => {
  assert.strictEqual(tok({ tps: 347 }), '~350 tok/s');
  assert.strictEqual(tok({ tps: 0.4 }), 'under 1 tok/s');
  assert.strictEqual(about(24 * GIB), '~24 GB');
  assert.deepEqual([2.68, 7.3, 88.6, 347, 1234].map(rough), ['2.7', '7', '89', '350', '1,200']);
  assert.strictEqual(range({ lo: 238, hi: 436 }), '240 to 440');
  assert.strictEqual(range({ lo: 100, hi: 101 }), '');
  const [lo, hi] = inUse(20);
  assert.ok(lo > 17 && lo <= 20.5 && hi > 20.5 && hi < 28, `${lo} ${hi}`);
  assert.strictEqual(inUse(20, 21)[1], 21);
  assert.ok(cal.memory.people >= 20);
  let n = 0;
  every(
    (o, x, m) => {
      n++;
      if (o.basis !== 'bench')
        assert.ok(range(o), `${m.id} ${x.id} ${o.e}: a speed without a range`);
    },
    [8192],
  );
  assert.ok(n > 1000);
});
test('free-text machine names find the right card, or none', () => {
  const id = (t: string, o?: { mem: number }) => {
    const m = machineIn(hw, t, o);
    return m && `${m.id} x${m.n}`;
  };
  for (const [t, want, o] of [
    ['NVIDIA GeForce RTX 5090', 'rtx-5090 x1'],
    ['2x Zotac RTX 3090 24GB', 'rtx-3090 x2'],
    ['RTX 5060 Ti 16 GB', 'rtx-5060-ti-16 x1'],
    ['RTX 5060 Ti', 'rtx-5060-ti-8 x1', { mem: 8 }],
    ['RTX 3090 x2', 'rtx-3090 x2'],
    ['Radeon RX 7900 XTX', 'rx-7900-xtx x1'],
    ['Apple M5 Max (40-core GPU)', 'm5-max x1', { mem: 128 }],
    ['AMD Ryzen AI Max+ 395', 'strix-halo x1', { mem: 128 }],
    ['1x Nvidia GB10 (unified, DGX Spark)', 'dgx-spark x1'],
    ['RTX 5090 Laptop GPU', 'rtx-5090-laptop x1'],
    ['RTX 3090 + RTX 3060', null],
    ['RTX 9999', null],
    ['RTX 5060 Ti eGPU on an M1 Max', null],
  ] as [string, string | null, { mem: number }?][])
    assert.strictEqual(id(t, o), want, t);
});
test('open tables are read as written', () => {
  assert.deepEqual(csv('a,b\n"x, ""y""",2\n'), [{ a: 'x, "y"', b: '2' }]);
  assert.deepEqual(['32K-token prompt', 'depth 4096', '262K ctx', '1M'].map(promptIn), [
    32768,
    4096,
    null,
    null,
  ]);
  for (const o of OPEN)
    assert.ok(
      /^(CC BY 4\.0|Apache 2\.0|MIT)$/.test(o.licence) &&
        o.page.startsWith('https:') &&
        o.files.length,
      o.id,
    );
  assert.strictEqual(new Set(OPEN.map((o) => o.id)).size, OPEN.length);
});
test('a badge never says more than the evidence', () => {
  const seen = new Set<string>();
  every(
    (o, x, m) => {
      const id = `${m.id} x${m.count} ${x.id} ${o.e} ${o.v.q}`,
        p = speedProof(o),
        s = scoreProof(o.loss);
      seen.add(p);
      seen.add(s);
      assert.ok(PROOF[p] && PROOF[s], id);
      if (p === 'verified')
        assert.ok(
          (o.people ?? 0) > 0 &&
            measured.rows.some(
              (r) =>
                r.model === x.id &&
                r.gpu === m.id &&
                r.engine === o.e &&
                r.draft === o.draft &&
                !r.spill &&
                r.tier ===
                  tierOf(
                    o.v.tier ?? o.v.q,
                    o.v.tier
                      ? undefined
                      : o.v.bits && !/Q\d|\d-bit/.test(o.v.q)
                        ? o.v.bits
                        : undefined,
                  ),
            ),
          id,
        );
      if (p === 'published') assert.match(o.test?.url ?? '', /^https:/, id);
      if (s === 'verified')
        assert.strictEqual(o.score, x.score?.value, `${id}: only an untouched score is verified`);
    },
    [8192],
  );
  assert.deepEqual([...seen].sort(), ['estimate', 'published', 'verified']);
});
test('every card holds a model with 32K of context, and the rest say how much memory they need', () => {
  for (const g of hw.gpus.filter((g) => g.vram === 8))
    for (const x of models) {
      if (R.best(x, own(g.id), ANY)) continue;
      const w = R.miss(x, own(g.id), ANY);
      assert(w.what === 'memory', `${g.id} ${x.id}`);
      if (w.value) assert.ok(w.value > need(w.cap), x.id);
    }
  for (const g of hw.gpus) assert.ok(count(own(g.id), ANY) > 0, g.id);
  assert.ok(R.best(M('nanbeige4.3-3b'), own('rtx-4060'), T({ tps: 0 })), 'the one for 8 GB');
});
test('the engines come in two groups, the common ones first', () => {
  assert.deepEqual(ENGINES.filter(common), ['llama.cpp', 'vllm', 'sglang']);
  assert.deepEqual(ENGINES.slice(0, 3), ['llama.cpp', 'vllm', 'sglang']);
  assert.deepEqual(ENGINES.slice(3), ['mlx', 'basalt', 'strata', 'tensorfold', 'hyperflare']);
  for (const e of Object.values(engines.engines))
    assert.ok(e.name && e.about.length > 20 && e.url.startsWith('https:'));
  for (const e in engines.engines)
    assert.ok(
      measured.rows.some((r) => r.engine === e),
      `${e} has no real runs`,
    );
});
test('MLX runs on Macs only, with the context in 16-bit and the lookup table on the SSD', () => {
  let n = 0;
  every(
    (o, x, m) => {
      if (o.e !== 'mlx') return;
      n++;
      assert.strictEqual(m.vendor, 'apple');
      assert.ok(x.mlx.some((f) => f === o.v));
      assert.strictEqual(o.f.out, o.v.cpuOnly);
    },
    [32768],
  );
  assert.ok(n > 100);
  assert.strictEqual(kvBits('mlx'), 16);
  assert.strictEqual(kvBits('llama.cpp'), 8);
  for (const x of models) {
    assert.ok(x.mlx.length, x.id);
    for (const f of x.mlx)
      assert.ok(
        f.gb > 3 &&
          f.cpuOnly < f.gb &&
          !!engines.table[x.id] === f.cpuOnly > 1 &&
          /^[\w.-]+\/[\w.-]+$/.test(f.repo ?? ''),
        `${x.id} ${f.q}`,
      );
  }
});
test('a better version with a part in RAM is named only when several people run it and the one shown loses a lot', () => {
  let n = 0;
  for (const m of ALL)
    for (const x of models) {
      const o = R.best(x, m, T()),
        a = o && R.fuller(x, m, T(), o);
      if (!a) continue;
      n++;
      assert.ok(
        !good(o) &&
          a.kept > o.kept &&
          (good(a) || a.kept > o.kept + 0.05) &&
          (a.people ?? 0) >= 3 &&
          !a.f &&
          a.tps >= 20,
        `${m.id} ${x.id}`,
      );
      for (const l of others(R.quicker(x, m, T(), o), a))
        assert.notMatch(l.text, /undefined|NaN|null/);
    }
  assert.ok(n > 3, String(n));
  const m = own('rtx-5070-ti'),
    x = M('qwen4-35b'),
    a = need(R.fuller(x, m, T(), best(x, m, T())));
  assert.deepEqual([a.e, a.v.q], ['basalt', 'NVFP4']);
  assert.ok((a.people ?? 0) > 20);
});
test("changed builds, mixed cards and other people's forks never reach the figures", () => {
  const up: Omit<RawRun, 'id' | 'engine'> = {
      user: 'u',
      status: 'APPROVED',
      cls: 'DISCRETE_GPU',
      gpu: 'RTX 5090',
      n: 1,
      vram: 32,
      model: 'Qwen/Qwen4-35B-A3B',
      name: '',
      q: 'NVFP4',
      tps: 100,
      prompt: 100,
      out: 200,
      spec: true,
      flags: '',
      ver: '',
      repo: '',
      notes: '',
      off: false,
      at: '2026-12-20',
    },
    git = 'https://github.com/';
  const club: BasaltRun = {
      path: 'docs/a.json',
      submitter: 's',
      date: '2026-12-20',
      model: 'Qwen4-35B-A3B',
      quant: 'NVFP4',
      gpus: [{ name: 'RTX 5090', vram_gib: 32 }],
      decode_conv_tps: 500,
      decode_prose_tps: 400,
      decode_struct_tps: 1300,
    },
    mac: OmlxRun = {
      id: 'a',
      mid: 'qwen4-35b',
      hw: 'm5-max',
      chip: 'M5 Max (40c)',
      mem: 128,
      model: 'Qwen4-35B-A3B-oQ4e-mtp',
      q: '4bit',
      tps: 120,
      how: 'Lightning MTP',
      at: '2026-12-20',
    },
    post: Report = {
      url: 'p1',
      engine_slug: 'llama-cpp',
      model: 'Qwen4 35B-A3B',
      model_family_slug: 'qwen4',
      parameters_b: 35,
      hardware_slug: 'rtx-5090',
      gpu_count: 1,
      quant: 'UD-Q4_K_XL',
      run_kind: 'speculative',
      off: false,
      notes: 'All of it on the card.',
      generation_tokens_per_second: 100,
      reported_on: '2026-12-20',
    };
  const files: Record<string, unknown> = {
    'data/engines.json': engines,
    'data/by-hand.json': { rows: [], skip: [] },
    '.cache/llamaperf-public.json': [
      post,
      { ...post, url: 'p2', notes: 'The engram table stays in system RAM.', off: true },
      { ...post, url: 'p3', notes: 'The table and 12 experts per layer run from RAM.', off: true },
      { ...post, url: 'p4', notes: 'Part of it did not fit.', off: true },
      { ...post, url: 'p5', prompt: 40000 },
    ].map((r, i) => ({ ...r, generation_tokens_per_second: 100 + i * 10 })),
    '.cache/open.json': [],
    '.cache/ggml.json': [],
    '.cache/llmspeed.json': [],
    '.cache/basalt.json': [
      club,
      { ...club, path: 'b', gpus: [club.gpus[0], { name: 'RTX 5060 Ti', vram_gib: 16 }] },
      { ...club, path: 'c', quant: 'STQ_P1_N48' },
      { ...club, path: 'd', decode_conv_tps: null },
    ],
    '.cache/omlx.json': [
      mac,
      { ...mac, id: 'b', how: 'expert offload' },
      { ...mac, id: 'c', model: 'Qwen4-35B-A3B-REAP-4bit' },
    ],
    '.cache/runs.json': [
      { ...up, id: 1, engine: 'strata', repo: git + 'MistVVK/XeStrata' },
      { ...up, id: 2, engine: 'strata', repo: git + 'Niko1221/Strata' },
      { ...up, id: 3, engine: 'custom', repo: git + 'ashhart/TensorFold' },
      { ...up, id: 4, engine: 'vllm', notes: 'patched for speed' },
      { ...up, id: 5, engine: 'vllm', q: 'EXL3 4bpw' },
      { ...up, id: 6, engine: 'sglang', cls: 'UNIFIED', chip: 'GB10 Grace Blackwell', uma: 256 },
      { ...up, id: 7, engine: 'lmstudio', q: 'MLX-4bit' },
      { ...up, id: 8, engine: 'vllm', ver: '0.28.0' },
      { ...up, id: 9, engine: 'sglang', ver: 'FreeToken (sglang-compatible)' },
      { ...up, id: 10, engine: 'llama.cpp', prompt: 16384, ctx: 262144 },
      { ...up, id: 11, engine: 'llama.cpp', prompt: 16385 },
    ],
  };
  const { runs } = loadRuns(
      <T>(f: string) => {
        if (files[f]) return files[f] as T;
        throw new Error('no file');
      },
      { hw, cur: read<CurationFile>('data/curation.json') },
    ),
    from = (src: string) => runs.filter((r) => r.src === src);
  assert.deepEqual(
    runs.filter((r) => typeof r.id === 'number').map((r) => [r.id, r.engine, r.n]),
    [
      [2, 'strata', 1],
      [3, 'tensorfold', 1],
      [6, 'sglang', 2],
      [7, 'mlx', 1],
      [8, 'vllm', 1],
      [10, 'llama.cpp', 1],
    ],
  );
  assert.deepEqual(
    from('basalt').map((r) => [r.tps, r.q, r.prose, r.structured]),
    [
      [500, 'NVFP4', 400, 1300],
      [500, '3 bpw', 400, 1300],
    ],
  );
  assert.deepEqual(
    from('omlx').map((r) => [r.id, r.engine, r.q, r.spec, r.uma]),
    [['a', 'mlx', 'oQ4e', true, 128]],
  );
  assert.deepEqual(
    from('posts').map((r) => [r.url, r.off]),
    [
      ['p1', false],
      ['p2', false],
      ['p3', true],
      ['p4', true],
    ],
    'only the lookup table in RAM is not a model that spills',
  );
});
test('an oMLX report page reads like its row in the list', () => {
  const page = (prompt: string) => `<h1>Hy4.1-flash-Q8-MLX</h1>
    <div class="detail-meta">M5 Ultra (64c) &middot; 256 GB &middot; 8bit &middot; <span class="tip" data-tip="2026-12-25 16:59:29 (GMT)">2026-12-25</span></div>
    <div class="perf-number">${prompt}</div><div class="perf-number">1,894.6</div><div class="perf-number">64.1</div>
    <span class="flag-pill">Context: Code (Python)</span><span class="flag-pill">Lightning MTP</span>`;
  assert.deepEqual(omlxReport(page('1k'), 'x', 'hy4.1-flash', 'm5-ultra'), {
    id: 'x',
    mid: 'hy4.1-flash',
    hw: 'm5-ultra',
    chip: 'M5 Ultra (64c)',
    mem: 256,
    model: 'Hy4.1-flash-Q8-MLX',
    q: '8bit',
    tps: 64.1,
    how: 'Context: Code (Python), Lightning MTP',
    at: '2026-12-25',
  });
  assert.strictEqual(omlxReport(page('8k'), 'x', 'hy4.1-flash', 'm5-ultra'), null);
  assert.throws(() => omlxReport('<h1>Sign in</h1>', 'x', 'hy4.1-flash', 'm5-ultra'));
});
test('llamaperf pages: every report is read, and a session total is not a prompt', async () => {
  const row = (n: number, features: object) => ({
      public_id: `${n}0000000-0000-0000-0000-000000000000`,
      gpu_slug: 'rtx-5090',
      gpu_count: 1,
      family_slug: 'qwen4',
      family_name: 'Qwen4',
      variant_name: '35B-A3B',
      variant_name_raw: null,
      parameter_count_b: '35.00',
      quant_code: 'Q4_K_M',
      engine_slug: 'llama-cpp',
      generation_tps: '100.00',
      notes: 'A run.',
      created_at: '$D2026-12-20T00:00:00.000Z',
      features: { speculative_decoding: false, cpu_offload: false, ...features },
    }),
    html = (x: string) => `<script>self.__next_f.push(${JSON.stringify([1, x])})</script>`,
    list = (records: object[], page: number, total: number) =>
      html(
        `{"records":${JSON.stringify(records)},"inserts":[],"total":${total},"page":${page},"pageSize":2}`,
      ),
    rows = [
      row(1, { prompt_tokens: 900 }),
      row(2, { input_tokens: 22533061 }),
      row(3, { concurrent_requests: 2 }),
    ],
    site = (total: number) => async (url: string) =>
      url.includes('page=2')
        ? list(rows.slice(2), 2, total)
        : url.includes('page=1')
          ? list(rows.slice(0, 2), 1, total)
          : html('{"families":[{"id":7,"slug":"qwen4"}]}');
  const got = await publicReports(new Set(['qwen4']), site(3));
  assert.deepEqual(
    got.map((r) => [r.url.at(-36), r.prompt, r.run_kind]),
    [
      ['1', 900, 'plain'],
      ['2', undefined, 'plain'],
    ],
  );
  await expect(publicReports(new Set(['qwen4']), site(4))).rejects.toThrow('Incomplete');
  await expect(publicReports(new Set(['qwen5']), site(3))).rejects.toThrow('Missing');
});
test('up to four machines: real figures come first, and a changed build never passes for the ordinary engine', () => {
  const flash = M('mistral-5-flash'),
    four = best(flash, spark(4), T());
  assert.deepEqual(
    [four.e, four.cards, four.v.q, speedProof(four)],
    ['vllm', 4, 'Release', 'published'],
  );
  assert.match(need(four.test?.by), /^\d+ people, each with their own recipe$/);
  assert.match(need(four.test?.needs), /changed build of vLLM/);
  assert.ok(four.tps > 40 && four.tps < 60 && four.lo < 35, `${four.lo} ${four.tps}`);
  assert.ok(best(M('glm-5.3-flash'), spark(4), T()).cards === 4);
  const whole = best(M('deepseek-v4.1-flash'), own('rtx-pro-6000', { count: 4 }), T());
  assert.deepEqual([whole.cards, whole.loss.basis, speedProof(whole)], [4, 'native', 'verified']);
  // With three cards vLLM and SGLang work on two, and the site says so
  const three = R.options(M('qwen4-35b'), own('rtx-3090', { count: 3 }), 8192).list;
  assert.ok(three.some((o) => o.e === 'vllm' && o.cards === 2));
  assert.ok(!three.some((o) => SERVERS.includes(o.e) && o.cards === 3));
  // More cards never hold less, and nobody is told to buy three or more on a guess
  for (const g of hw.gpus.filter((g) => !g.laptop))
    for (const n of [2, 3, 4])
      for (const x of models)
        if (R.best(x, own(g.id, { count: n - 1 }), ANY))
          assert.ok(R.best(x, own(g.id, { count: n }), ANY), `${x.id} on ${n} x ${g.id}`);
  for (const x of models) {
    const c = R.cheapest(x, T());
    if (c && c.m.count > 2) assert.notStrictEqual(speedProof(c.o), 'estimate', x.id);
  }
});
test('an engine shows up on a card outside its list only where someone ran it there', () =>
  every(
    (o, x, m) => {
      const { ids, vendors } = engines.engines[o.e];
      if (ids ? ids.includes(m.id) : vendors?.includes(m.vendor)) return;
      assert.notStrictEqual(o.basis, 'estimate', `${m.id} ${x.id} ${o.e}`);
      assert.ok(
        measured.rows.some((r) => r.engine === o.e && r.model === x.id && r.gpu === m.id),
        `${m.id} ${x.id} ${o.e}`,
      );
    },
    [8192],
  ));
