import { assert, test } from 'vitest';

import { read } from '../scripts/files.ts';
import type { ScoresFile } from '../scripts/types.ts';
import { type Setting, kept, loss, place, scoreAt, speed } from '../src/lib/engine.ts';
import type {
  CalibrationFile,
  HardwareFile,
  LossFile,
  QualityFile,
  Machine,
  Model,
  ModelsFile,
} from '../src/lib/types.ts';
import { found, need } from './helpers.ts';

const { models, index } = read<ModelsFile>('data/models.json'),
  hw = read<HardwareFile>('data/hardware.json'),
  cal = read<CalibrationFile>('data/calibration.json'),
  table = {
    ...read<LossFile>('data/quality-loss.json'),
    tests: read<QualityFile>('data/quality-tests.json'),
  };
const M = (id: string) => found(models, id),
  G = (id: string, x: Partial<Machine> = {}): Machine => ({
    ...found(hw.gpus, id),
    count: 1,
    ram: 64,
    ramBw: 90,
    ssdBw: 0,
    ...x,
  }),
  O = (x: Partial<Setting> = {}): Setting => ({ engine: 'llama.cpp', ctx: 16384, ...x }),
  Q = (m: Model, q: string) =>
    need(
      m.quants.find((v) => v.q === q),
      `${m.id} has no ${q}`,
    );

test('every model on every machine gives sane numbers', () => {
  for (const g of hw.gpus)
    for (const engine of ['llama.cpp', 'vllm'] as const)
      for (const m of models)
        for (const v of engine === 'vllm' ? m.vllm : m.quants) {
          const h = G(g.id),
            o = O({ engine }),
            p = place(m, v, h, o, cal);
          if (!p) continue;
          const tps = speed(m, v, p, h, o, cal);
          assert.ok(tps > 0.1 && tps < 1500, `${g.id} ${m.id} ${v.q} ${tps}`);
          assert.ok(p.gpu <= p.cap + 1e-6, 'over VRAM');
        }
});
test('bytes are conserved between GPU, RAM and SSD', () => {
  for (const m of models)
    for (const v of m.quants) {
      const p = place(m, v, G('rtx-4070', { ram: 128 }), O(), cal);
      if (p)
        assert.ok(
          Math.abs(p.gpu + p.ram + p.ssd - (v.gb + p.kv + cal.overhead.base)) < 0.02,
          `${m.id} ${v.q}`,
        );
    }
});
test('known fits', () => {
  const m = M('qwen3.8-27b');
  assert.strictEqual(place(m, Q(m, 'UD-Q4_K_M'), G('rtx-3090'), O(), cal)?.mode, 'gpu');
  assert.strictEqual(place(m, Q(m, 'Q8_0'), G('rtx-3090'), O(), cal)?.mode, 'split');
  assert.strictEqual(place(m, Q(m, 'Q8_0'), G('rtx-3090', { ram: 0 }), O(), cal), null);
  assert.strictEqual(
    place(m, need(m.vllm.find((v) => v.q === 'FP8')), G('rtx-3090'), O({ engine: 'vllm' }), cal),
    null,
    'vLLM never spills to RAM',
  );
});
test('more context, less memory left; offloading is never faster', () => {
  const m = M('qwen4-35b'),
    v = Q(m, 'UD-Q4_K_M'),
    a = G('rtx-3090'),
    b = G('rtx-4070', { bw: a.bw }),
    s = (g: Machine) => {
      const p = need(place(m, v, g, O(), cal));
      return speed(m, v, p, g, O(), cal);
    };
  const kv = (x = {}) => need(place(m, v, a, O(x), cal)).kv;
  assert.ok(kv({ ctx: 131072 }) > kv());
  assert.ok(s(a) > s(b));
});
test('SSD is only used for experts, and is slow', () => {
  const m = M('qwen3.8-flash-next'),
    v = Q(m, 'UD-Q3_K_XL'),
    g = G('rtx-5090', { ram: 32 });
  assert.strictEqual(place(m, v, g, O(), cal), null);
  const h = { ...g, ssdBw: 6.5 },
    p = place(m, v, h, O(), cal);
  assert.ok(p === null || p.mode === 'ssd');
  if (p) assert.ok(speed(m, v, p, h, O(), cal) < 15);
});
test('compression never raises the score, and smaller models lose more', () => {
  for (const s of table.sizes) {
    const t = Object.values(s.tiers).filter((x) => x !== undefined);
    for (let i = 1; i < t.length; i++) assert.ok(t[i][1] >= t[i - 1][1]);
    for (const [l, m, h] of t) assert.ok(l <= m && m <= h);
  }
  for (const q of ['Q8', 'Q4', 'Q2'])
    assert.ok(need(table.sizes[0].tiers[q])[1] >= need(table.sizes[2].tiers[q])[1]);
  const n = M('mistral-5-flash');
  assert.deepEqual(
    n.quants.map((v) => loss(n, v, table).basis === 'native'),
    [true, false, false, false, false],
    'only the version as released',
  );
  assert.strictEqual(kept(0, 0.12), 1);
  const d = M('deepseek-v4.1-flash');
  assert.strictEqual(loss(d, Q(d, 'UD-Q4_K_XL'), table).basis, 'native', 'released at this size');
  assert.ok(loss(d, { q: 'UD-IQ1_M' }, table).mid > loss(d, { q: 'UD-Q2_K_XL' }, table).mid);
});
test('a model someone tested loses what its tests say, the others what models like it lose', () => {
  const { moe, models: tested } = table.tests,
    large = table.sizes.at(-1)!.tiers,
    order = ['Q8', 'Q6', 'Q5', 'Q4', 'Q3', 'Q2', 'Q1'] as const;
  for (const t of [moe, ...Object.values(tested).map((x) => need(x).tiers)])
    order.reduce((last, q) => {
      const [low, mid, high] = need(t[q], q);
      assert.ok(low <= mid && mid <= high && mid >= last, `${q}: ${low} ${mid} ${high}`);
      return mid;
    }, 0);
  for (const id in tested) {
    const x = need(tested[id]);
    assert.ok(x.files.length > 1, id);
    assert.ok(
      Object.values(x.tiers).some((r) => r?.[3] === 'tested'),
      id,
    );
  }
  const of = (id: string, q: string) => loss(M(id), { q }, table);
  assert.strictEqual(of('qwen4-35b', 'UD-Q2_K_XL').basis, 'tested');
  assert.ok(of('qwen4-35b', 'UD-IQ1_S').mid > 2 * of('qwen4-35b', 'UD-Q2_K_XL').mid);
  // Nobody tested these two: a mixture of experts, and an ordinary model, which the tests of mixtures say nothing about
  assert.strictEqual(of('hy4-flash', 'IQ2_M').mid, need(moe.Q2)[1]);
  assert.strictEqual(of('qwen3.8-27b', 'UD-Q2_K_XL').mid, need(large.Q2)[1]);
  // One kind of test only moves what we expected so far
  for (const q of ['Q3', 'Q2', 'Q1'] as const)
    assert.ok(need(moe[q])[1] < need(large[q])[1] && need(moe[q])[2] > 1, q);
});
test('scores come straight from the downloaded index, and older ones say so', () => {
  const S = read<ScoresFile>('data/scores.json');
  assert.strictEqual(index, S.version);
  assert.strictEqual(M('qwen4-35b').score?.value, S.models['qwen4-35b'].index);
  for (const m of models) {
    const s: ScoresFile['models'][string] | undefined = S.models[m.id];
    if (s) {
      const score = need(m.score, m.id);
      assert.strictEqual(score.value, s.index, m.id);
      assert.strictEqual(score.version, S.version);
      assert.ok(!score.older);
    } else if (m.score) assert.ok(m.score.older && m.score.version !== S.version, m.id);
  }
});
test('an index of 24 falls to 22, 19 and 16 as losses grow', () => {
  assert.deepEqual(
    [0, 1, 2.5, 4].map((p) => Math.round(scoreAt(24, p, table.slope))),
    [24, 22, 19, 16],
  );
  for (const s of [4, 24, 38])
    for (const p of [0.5, 5, 14]) {
      const v = scoreAt(s, p, table.slope);
      assert.ok(v > 0 && v < s);
    }
});
// The bare formula, before the site corrects it per model and engine. Mixture-of-experts models differ most from it: 24% to 29% depending on how people are grouped. What visitors see is checked in target.test.ts.
test('accuracy on unseen people does not regress', () => {
  assert.ok(need(cal.error['llama.cpp:dense']).typical <= 0.15);
  assert.ok(need(cal.error['llama.cpp:moe']).typical <= 0.3);
  assert.ok(need(cal.error['llama.cpp:split']).typical <= 0.3);
});
test('curated entries are complete', () => {
  for (const m of models) {
    assert.ok(m.why && m.best && m.quants.length);
    if (m.score) {
      assert.ok(
        m.score.value > 0 &&
          m.score.value < 100 &&
          m.score.name &&
          /^\d+\.\d+(?:\.\d+)?$/.test(m.score.version),
        m.id,
      );
      assert.match(m.score.url, /^https:\/\/artificialanalysis\.ai\//);
      for (const o of m.score.other ?? [])
        assert.ok(o.index <= m.score.value, `${m.id}: listed under a weaker setting`);
    }
  }
});
