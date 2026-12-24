import { assert, test } from 'vitest';

import { START, type View, read, write } from '../src/lib/address.ts';
import { GOOD, hw } from '../src/lib/data.ts';

const stops = {
    score: [0, 20, 30],
    tps: [0, 5, 20, 50],
    ctx: [8192, 32768, 131072],
    gb: [0, 20, 60],
  },
  view = (have: Partial<View['have']> = {}, more: Partial<Omit<View, 'have'>> = {}): View => ({
    have: { ...START, ...have },
    want: GOOD,
    sort: 'smart',
    ...more,
  }),
  open = (address: string, saved = {}) =>
    read(new URLSearchParams(address.replace(/^[?#]/, '')), saved, stops);

test('the home page has a bare address, and it means one RTX 5090', () => {
  assert.strictEqual(write(view()), '');
  assert.deepEqual(open(''), view());
  assert.strictEqual(open('').have.gpu, 'rtx-5090');
});
test('an address holds only what was changed and counts', () => {
  const is = (v: View, address: string) => assert.strictEqual(write(v), address);
  is(view({ gpu: 'rtx-3090' }), '?gpu=rtx-3090');
  is(view({ mem: 128, vram: 12, bw: 500 }), '');
  is(view({ gpu: 'dgx-spark', mem: 128, ram: 16 }), '?gpu=dgx-spark');
  is(view({ gpu: 'none', n: 3, ram: 16 }), '?gpu=none');
  is(view({ gpu: 'custom', vram: 12 }), '?gpu=custom&vram=12');
  is(
    view(
      { gpu: 'rtx-3090', n: 2, eng: 'vllm' },
      { want: { ...GOOD, tps: 50, score: 30 }, sort: 'fast' },
    ),
    '?gpu=rtx-3090&n=2&eng=vllm&score=30&tps=50&sort=fast',
  );
});
test('every machine comes back from its own address', () => {
  for (const { id } of hw.gpus)
    for (const n of [1, 4]) {
      const v = view({ gpu: id, n, ram: 128 });
      assert.deepEqual(open(write(v)), v, id);
    }
  for (const u of hw.unified)
    for (const mem of u.memory) {
      const v = view({ gpu: u.id, mem, n: u.link ? 2 : 1 });
      assert.deepEqual(open(write(v)), v, `${u.id} ${mem}`);
    }
});
test('a link shows the same to everyone, and a bare address your own machine', () => {
  const saved = { gpu: 'rtx-3090', n: 2, ram: 128, eng: 'vllm' };
  assert.deepEqual(open('', saved), view({ gpu: 'rtx-3090', n: 2, ram: 128, eng: 'vllm' }));
  assert.deepEqual(open('?gpu=rtx-4090', saved), view({ gpu: 'rtx-4090' }));
  assert.deepEqual(open('?tps=50', saved), view({}, { want: { ...GOOD, tps: 50 } }));
  assert.strictEqual(open('?utm_source=x', saved).have.gpu, 'rtx-3090');
});
test('nonsense in an address gives way to the defaults', () => {
  assert.deepEqual(open('?gpu=toaster&n=9&ram=lots&eng=toString&tps=21&sort=worst'), view());
  assert.strictEqual(open('?gpu=m6&mem=512').have.mem, 32);
});
test('addresses from before, after a #, still work', () => {
  const old =
    '#gpu=rtx-3090&n=2&mem=128&vram=24&bw=900&ram=64&eng=any&score=0&tps=20&ctx=32768&gb=0&sort=smart';
  assert.strictEqual(write(open(old)), '?gpu=rtx-3090&n=2');
});
