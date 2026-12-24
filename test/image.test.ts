import fs from 'node:fs';

import { assert, test } from 'vitest';

import { cardFor, fileOf, filesIn, pageFor, singleFor, singlePage } from '../scripts/card.ts';
import { ENGINES, engineIn, hardwareIn, modelIn } from '../scripts/find.ts';
import { START } from '../src/lib/address.ts';
import { hw, models } from '../src/lib/data.ts';
import { speedProof } from '../src/lib/format.ts';
import { MAIN } from '../src/lib/run.ts';
import { need } from './helpers.ts';

test('hardware is found by the names people type', () => {
  const is = (text: string, want: object) =>
    assert.deepStrictEqual(hardwareIn(text), { ...START, ...want }, text);
  is('rtx 5090', { gpu: 'rtx-5090' });
  is('5090', { gpu: 'rtx-5090' });
  is('RTX-5090-laptop', { gpu: 'rtx-5090-laptop' });
  is('2x rtx 3090', { gpu: 'rtx-3090', n: 2 });
  is('rtx 4060 ti 16', { gpu: 'rtx-4060-ti-16' });
  is('rtx 4060 ti 16gb', { gpu: 'rtx-4060-ti-16' });
  is('m5 max 128gb', { gpu: 'm5-max', mem: 128 });
  is('dgx spark', { gpu: 'dgx-spark', mem: 128 });
  is('2x dgx spark', { gpu: 'dgx-spark', mem: 128, n: 2 });
  for (const g of hw.gpus) is(g.id, { gpu: g.id });
  assert.throws(() => hardwareIn('m5 max'), /how much memory/); // never picks a size by itself
  assert.throws(() => hardwareIn('m5 max 100gb'), /how much memory/);
  assert.throws(() => hardwareIn('rtx 4060 ti'), /rtx-4060-ti-16/);
  assert.throws(() => hardwareIn('rtx 9999'), /not on the list/);
});

test('engines are found with and without their dots and capitals', () => {
  assert.strictEqual(engineIn('llamacpp'), 'llama.cpp');
  assert.strictEqual(engineIn('vLLM'), 'vllm');
  assert.strictEqual(engineIn('Basalt'), 'basalt');
  assert.strictEqual(engineIn('5090'), undefined);
});

test('an image of all models says which speeds are guesses', () => {
  let seen = 0;
  const machines = [
    ...hw.gpus.flatMap((g) => [1, 4].map((n) => ({ ...START, gpu: g.id, n }))),
    ...hw.unified.flatMap((u) => u.memory.map((mem) => ({ ...START, gpu: u.id, mem }))),
  ];
  for (const have of machines)
    for (const e of ENGINES) {
      const card = cardFor(have, e);
      if (!card) continue;
      seen++;
      const page = pageFor(card),
        what = `${have.n} ${have.gpu} ${have.mem} ${e}`;
      assert.ok(card.rows.length <= 6, what);
      assert.ok(
        card.rows.every(({ o }) => o.e === e && o.tps >= 20),
        what,
      );
      assert.notMatch(page, /undefined|NaN|null/, what);
      for (const f of [...filesIn(page), ...filesIn(pageFor(card, true))])
        assert.ok(fs.existsSync(`public${f}`), f);
      for (const { o } of card.rows)
        if (o.basis === 'estimate' || o.basis === 'near')
          assert.match(page, /class="proof estimate"/, what);
    }
  assert.ok(seen > 200);
}, 30_000);

test('models are found by a part of their name', () => {
  assert.strictEqual(modelIn('qwen4').id, 'qwen4-35b');
  assert.strictEqual(modelIn('glimmer').id, 'muse-glimmer-1.5');
  assert.strictEqual(modelIn('Qwen3.8 27B').id, 'qwen3.8-27b');
  for (const x of models) assert.strictEqual(modelIn(x.id), x);
  assert.throws(() => modelIn('qwen3.8'), /could be/);
  assert.throws(() => modelIn('gemma'), /not on the list/);
});

test('an image of one model marks a guess, and compares only real speeds', () => {
  let seen = 0,
    slow = 0,
    ram = 0;
  for (const gpu of ['rtx-5090', 'rtx-3090', 'rtx-3060', 'rx-7900-xtx', 'm5-max', 'dgx-spark'])
    for (const n of [1, 4])
      for (const e of ENGINES)
        for (const x of models) {
          const u = hw.unified.find((g) => g.id === gpu),
            card = singleFor({ ...START, gpu, n, mem: u?.memory.at(-1) ?? START.mem }, e, x);
          if (!card) continue;
          seen++;
          const page = singlePage(card),
            what = `${n} ${gpu} ${e} ${x.id}`;
          assert.notMatch(page, /undefined|NaN|null/, what);
          assert.strictEqual(
            page.includes('class="proof estimate"'),
            speedProof(card.o) === 'estimate',
            what,
          );
          assert.match(fileOf(card.m, e, x), /^[a-z0-9.-]+$/, what);
          assert.ok(
            card.rest.every((q) => q.e !== e && speedProof(q) !== 'estimate'),
            what,
          );
          if (card.o.tps < 20) slow++;
          if (!card.o.f) ram++;
        }
  assert.ok(seen > 200 && slow > 5 && ram > 5, `${seen} ${slow} ${ram}`);
  const qwen = need(singleFor(hardwareIn('5090'), 'basalt', modelIn('qwen4')));
  assert.ok(qwen.rest.some((q) => q.e === MAIN)); // it is only the fifth fastest there
}, 30_000);
