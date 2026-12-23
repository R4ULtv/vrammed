<script>
  import cal from '../../data/calibration.json'; import engines from '../../data/engines.json';
  import Choice from './Choice.svelte'; import Lengths from './Lengths.svelte'; import Proof from './Proof.svelte'; import Segmented from './Segmented.svelte';
  import { fitter } from '../lib/run.mjs'; import { K, about, lengths } from '../lib/format.mjs';
  /** The memory a model needs at every context length, for any version. x: the model, start: the version shown first, cards: the VRAM sizes sold, for each kind of file. */
  let { x, start, cards } = $props();
  const fit = fitter({ cal, engines }), packs = engines.packs[x.id] ?? [], FULL = K(x.ctx);
  const HINT = { 16: 'The most precise.', 8: 'What the rest of this site counts with.', 4: 'The smallest and least precise.' };
  let pick = $state(`file ${start}`), wish = $state(8);
  const basalt = $derived(pick.startsWith('basalt ')), v = $derived((basalt ? packs : x.quants).find(q => pick.endsWith(` ${q.q}`) && pick.length === q.q.length + (basalt ? 7 : 5)));
  const can = $derived(basalt ? engines.formats[x.id] ?? [16, 8, 4] : [16, 8, 4]), bits = $derived(can.includes(wish) ? wish : 8);
  const on = (gb, ctx) => fit(basalt ? 'basalt' : 'llama.cpp', x, v, { vram: gb, vendor: 'nvidia' }, ctx, false, bits), sizes = $derived(cards[basalt ? 'basalt' : 'file']);
  const rows = $derived(lengths(x.ctx).map(ctx => { const f = on(sizes[0], ctx), card = sizes.find(s => { const c = on(s, ctx); return c.full <= c.cap; }); return { ctx, kv: f.kv, need: f.full, note: card ? `${card} GB card` : `over ${sizes.at(-1)} GB` }; }));
  const flag = $derived(basalt ? `--kv ${{ 16: 'fp16', 8: can.includes(4) ? 'int8' : 'fp8', 4: 'nvfp4' }[bits]}` : { 16: '', 8: '-ctk q8_0 -ctv q8_0', 4: '-ctk q4_0 -ctv q4_0' }[bits]);
  const last = $derived(rows.at(-1)), step = $derived(on(sizes[0], 102400).kv - on(sizes[0], 0).kv);
</script>
<div class="grid gap-5 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
  <div class="flex flex-wrap items-end gap-x-6 gap-y-4">
    <Choice id="c-file" label="Version" class="w-full sm:w-72" groups={[['Files for llama.cpp and Strata', x.quants.map(q => [`file ${q.q}`, `${q.q}, ${q.gb.toFixed(q.gb < 10 ? 1 : 0)} GB`])], ...(packs.length ? [['Basalt', packs.map(q => [`basalt ${q.q}`, `Basalt ${q.q}, ${q.gb.toFixed(0)} GB`])]] : [])]} value={pick} onchange={p => pick = p} />
    <div class="grid gap-1.5"><span class="text-sm font-medium" id="c-bits">Context stored in</span><Segmented labelledby="c-bits" options={can.map(b => [b, `${b}-bit`])} value={bits} onchange={b => wish = b} /></div>
  </div>
  <p class="text-lg" aria-live="polite">With all {FULL} of context it needs <b class="font-semibold whitespace-nowrap">{about(last.need)}</b> of VRAM, <b class="font-semibold whitespace-nowrap">{about(last.kv)}</b> of that for the context. <span class="text-muted-foreground">Every 100K tokens add <span class="whitespace-nowrap">{about(step)}</span>.</span></p>
  <Lengths {rows} label={`VRAM for ${x.name} at each context length`} />
  <p class="soft"><Proof kind="calculated" />&ensp;{HINT[bits]}{' '}{#if flag}Start {basalt ? 'Basalt' : 'llama.cpp'} with <code class="rounded-sm bg-muted px-1 py-0.5 text-xs whitespace-nowrap text-foreground">{flag}</code>.{:else}llama.cpp does this unless told otherwise.{/if}{basalt ? '' : ' Drafting adds about 1 GB.'}</p>
</div>
