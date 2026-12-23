<script lang="ts" module>
  import type { EngineChoice, EngineId, Gpu, Unified } from '../lib/types.ts';

  /** What someone has, as picked in the form. `gpu` is an id, 'custom' or 'none'; `mem` counts for shared memory, `vram` and `bw` for a card typed in by hand. */
  export interface Have {
    gpu: string;
    n: number;
    mem: number;
    vram: number;
    bw: number;
    ram: number;
    eng: EngineChoice | 'any';
  }
</script>

<script lang="ts">
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';

  import engines from '../../data/engines.json';
  import hw from '../../data/hardware.json';
  import { ofEngine, ofMachine } from '../lib/brands.ts';
  import { RAM } from '../lib/format.ts';
  import { size } from '../lib/run.ts';
  import Choice, { type Group, type Item } from './Choice.svelte';

  let { have = $bindable() }: { have: Have } = $props();
  const old = (g: Gpu) => +g.name.startsWith('Titan'),
    order = (a: Gpu, b: Gpu) =>
      old(a) - old(b) || b.name.localeCompare(a.name, 'en', { numeric: true }),
    card = (g: Gpu): Item<string> => [
      g.id,
      size(g.name.replace('GeForce ', ''), g.vram),
      ofMachine(g),
    ];
  const KINDS: [heading: string, holds: (g: Gpu) => boolean][] = [
    ['GeForce', (g) => /GeForce RTX|Titan/.test(g.name) && !g.laptop && !g.old],
    ['GeForce laptop', (g) => !!g.laptop],
    ['RTX workstation', (g) => g.name.startsWith('RTX')],
    ['Radeon', (g) => g.vendor === 'amd'],
    ['Intel Arc', (g) => g.vendor === 'intel'],
    ['Older NVIDIA', (g) => !!g.old],
  ];
  const CARDS: Group<string>[] = [
    ...KINDS.map(([t, f]): Group<string> => [t, hw.gpus.filter(f).sort(order).map(card)]),
    ['Shared memory', hw.unified.map((u) => [u.id, u.name, ofMachine(u)])],
    [
      'Other',
      [
        ['custom', 'Enter my own'],
        ['none', 'I have nothing yet'],
      ],
    ],
  ];
  const plain = (list: number[], t = (v: number) => `${v} GB`): Group<number>[] => [
      [null, list.map((v) => [v, t(v)])],
    ],
    u = $derived(hw.unified.find((x) => x.id === have.gpu)),
    several = $derived(
      u ? u.link : have.gpu !== 'none' && !hw.gpus.find((g: Gpu) => g.id === have.gpu)?.laptop,
    );
  // Only the engines that run on the chosen hardware
  const runs = (id: Have['eng'], gpu: string) => {
    if (id === 'any' || id === 'common' || id === 'fast') return true;
    const { ids, vendors } = engines.engines[id],
      m = [...hw.gpus, ...hw.unified].find((x: Gpu | Unified) => x.id === gpu);
    if (!m) return gpu === 'none' || (!ids && !!vendors?.includes('nvidia'));
    if ('old' in m && m.old) return ['llama.cpp', 'strata'].includes(id);
    return ids ? ids.includes(gpu) : !!vendors?.includes(m.vendor);
  };
  const some = (heading: string, common: boolean): Group<Have['eng']> => [
    heading,
    (Object.keys(engines.engines) as EngineId[])
      .filter(
        (id) => !!engines.engines[id].common === common && (runs(id, have.gpu) || id === have.eng),
      )
      .map((id) => [id, engines.engines[id].name, ofEngine(id)]),
  ];
  const GROUPS: Group<Have['eng']> = [
    null,
    [
      ['any', 'llama.cpp first'],
      ['common', 'Fastest common one'],
      ['fast', 'Fastest of all'],
    ],
  ];
  const ENGINES = $derived(
    [GROUPS, some('One common engine', true), some('One less common engine', false)].filter(
      (g) => g[1].length,
    ),
  );
  const HINT: Partial<Record<Have['eng'], string>> = {
    any: 'What most people run. Faster engines are named next to it.',
    common: 'The fastest of llama.cpp, vLLM and SGLang.',
    fast: 'The fastest one, however rare.',
  };
  function pick(id: string) {
    have.gpu = id;
    if (!runs(have.eng, id)) have.eng = 'any';
    const s = hw.unified.find((x) => x.id === id);
    if (s && !s.memory.includes(have.mem)) have.mem = s.memory.at(-1)!;
    if (s ? !s.link : hw.gpus.find((g: Gpu) => g.id === id)?.laptop) have.n = 1;
  }
</script>

<div class="grid grid-cols-2 items-end gap-x-3 gap-y-4">
  <Choice
    id="h-gpu"
    label="Graphics card or computer"
    class="col-span-2"
    groups={CARDS}
    value={have.gpu}
    onchange={pick}
  />
  {#if have.gpu === 'custom'}
    <div class="grid gap-1.5">
      <Label for="h-vram">VRAM (GB)</Label><Input
        id="h-vram"
        type="number"
        min="4"
        max="96"
        bind:value={have.vram}
      />
    </div>
    <div class="grid gap-1.5">
      <Label for="h-bw">Memory GB/s</Label><Input
        id="h-bw"
        type="number"
        min="50"
        max="2000"
        bind:value={have.bw}
      />
    </div>
  {/if}
  {#if several}
    <Choice
      id="h-n"
      label="How many"
      groups={plain([1, 2, 3, 4], (v) =>
        u ? (v === 1 ? '1 computer' : `${v}, linked`) : String(v),
      )}
      value={have.n}
      onchange={(v) => (have.n = v)}
    />
  {/if}
  {#if u}
    <Choice
      id="h-mem"
      label={several ? 'Memory of each' : 'Memory'}
      groups={plain(u.memory)}
      value={have.mem}
      onchange={(v) => (have.mem = v)}
    />
  {:else if have.gpu !== 'none'}
    <Choice
      id="h-ram"
      label="System RAM"
      groups={plain(RAM)}
      value={have.ram}
      onchange={(v) => (have.ram = v)}
    />
  {/if}
  <Choice
    id="h-eng"
    label="Engine"
    class={u && !several ? '' : 'col-span-2'}
    groups={ENGINES}
    value={have.eng}
    onchange={(v) => (have.eng = v)}
  />
  {#if HINT[have.eng]}
    <p class="col-span-2 -mt-2 text-sm text-muted-foreground">{HINT[have.eng]}</p>
  {/if}
</div>
