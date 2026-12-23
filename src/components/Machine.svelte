<script>
  import hw from '../../data/hardware.json'; import engines from '../../data/engines.json';
  import { Input } from '$lib/components/ui/input/index.js'; import { Label } from '$lib/components/ui/label/index.js';
  import Choice from './Choice.svelte'; import { size } from '../lib/run.mjs'; import { ofEngine, ofMachine } from '../lib/brands.mjs'; import { RAM } from '../lib/format.mjs';
  let { have = $bindable() } = $props();
  const old = g => /^Titan/.test(g.name), order = (a, b) => old(a) - old(b) || b.name.localeCompare(a.name, 'en', { numeric: true }), card = g => [g.id, size(g.name.replace('GeForce ', ''), g.vram), ofMachine(g)];
  const CARDS = [
    ...[['GeForce', g => /GeForce RTX|Titan/.test(g.name) && !g.laptop && !g.old], ['GeForce laptop', g => g.laptop], ['RTX workstation', g => /^RTX/.test(g.name)], ['Radeon', g => g.vendor === 'amd'], ['Intel Arc', g => g.vendor === 'intel'], ['Older NVIDIA', g => g.old]].map(([t, f]) => [t, hw.gpus.filter(f).sort(order).map(card)]),
    ['Shared memory', hw.unified.map(u => [u.id, u.name, ofMachine(u)])], ['Other', [['custom', 'Enter my own'], ['none', 'I have nothing yet']]],
  ];
  const plain = (list, t = v => `${v} GB`) => [[null, list.map(v => [v, t(v)])]], u = $derived(hw.unified.find(x => x.id === have.gpu)), pair = $derived(u ? u.pair : have.gpu !== 'none');
  // Only the engines that run on the chosen hardware
  const runs = (id, gpu) => { const e = engines.engines[id], m = [...hw.gpus, ...hw.unified].find(x => x.id === gpu); return !e || (m ? m.old ? ['llama.cpp', 'strata'].includes(id) : e.ids ? e.ids.includes(gpu) : e.vendors.includes(m.vendor) : gpu === 'none' || !e.ids && e.vendors.includes('nvidia')); };
  const some = (heading, common) => [heading, Object.entries(engines.engines).filter(([id, e]) => !!e.common === common && (runs(id, have.gpu) || id === have.eng)).map(([id, e]) => [id, e.name, ofEngine(id)])];
  const ENGINES = $derived([[null, [['any', 'llama.cpp first'], ['common', 'Fastest common one'], ['fast', 'Fastest of all']]], some('Only this one', true), some('Less common', false)].filter(g => g[1].length));
  const HINT = { any: 'What most people run. Faster engines are named next to it.', common: 'The fastest of llama.cpp, vLLM and SGLang.', fast: 'The fastest one, however rare.' };
  function pick(id) { have.gpu = id; if (!runs(have.eng, id)) have.eng = 'any'; const s = hw.unified.find(x => x.id === id); if (s && !s.memory.includes(have.mem)) have.mem = s.memory.at(-1); if (s && !s.pair) have.n = 1; }
</script>
<div class="grid grid-cols-2 items-end gap-x-3 gap-y-4">
  <Choice id="h-gpu" label="Graphics card or computer" class="col-span-2" groups={CARDS} value={have.gpu} onchange={pick} />
  {#if have.gpu === 'custom'}
    <div class="grid gap-1.5"><Label for="h-vram">VRAM (GB)</Label><Input id="h-vram" type="number" min="4" max="96" bind:value={have.vram} /></div>
    <div class="grid gap-1.5"><Label for="h-bw">Memory GB/s</Label><Input id="h-bw" type="number" min="50" max="2000" bind:value={have.bw} /></div>
  {/if}
  {#if pair}<Choice id="h-n" label="How many" groups={plain([1, 2], v => u ? (v === 1 ? '1 computer' : '2, linked') : String(v))} value={have.n} onchange={v => have.n = v} />{/if}
  {#if u}<Choice id="h-mem" label={pair ? 'Memory of each' : 'Memory'} groups={plain(u.memory)} value={have.mem} onchange={v => have.mem = v} />
  {:else if have.gpu !== 'none'}<Choice id="h-ram" label="System RAM" groups={plain(RAM)} value={have.ram} onchange={v => have.ram = v} />{/if}
  <Choice id="h-eng" label="Engine" class={u && !pair ? '' : 'col-span-2'} groups={ENGINES} value={have.eng} onchange={v => have.eng = v} />
  {#if HINT[have.eng]}<p class="col-span-2 -mt-2 text-sm text-muted-foreground">{HINT[have.eng]}</p>{/if}
</div>
