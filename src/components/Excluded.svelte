<script lang="ts">
  import { ofMachine, ofModel } from '../lib/brands.ts';
  import { R, engines } from '../lib/data.ts';
  import { K, RAM, about, gb, r0, rough, speedProof, tok, usd, vr } from '../lib/format.ts';
  import { GIB } from '../lib/run.ts';
  import type { Machine, Miss, Model, Target } from '../lib/types.ts';
  import Brand from './Brand.svelte';
  import ModelLink from './ModelLink.svelte';
  import Proof from './Proof.svelte';

  let { x, m, want }: { x: Model; m: Machine | null; want: Target } = $props();
  const miss: Miss = $derived(m ? R.miss(x, m, want) : { what: 'price' });
  // The cheapest machine that holds the model, whatever its speed
  const buy = $derived(
    miss.what === 'memory' ? R.cheapest(x, { ...want, eng: null, tps: 0 }) : null,
  );
  const extra = $derived.by(() => {
    if (miss.what !== 'memory' || !m?.ram || m.unified) return null;
    for (const ram of RAM) {
      if (ram <= m.ram) continue;
      const o = R.spilled(x, { ...m, ram }, want);
      if (o) return { ram, o };
    }
    return null;
  });

  function reason(w: Miss): [string, string] {
    switch (w.what) {
      case 'memory': {
        if (!w.value) return ['No compatible engine', 'None listed for this hardware'];
        const memory = m?.unified ? 'memory' : 'VRAM';
        if (w.cap == null || w.value <= w.cap) {
          return ['No compatible setup', `At least ${about(w.value)} of ${memory} needed`];
        }
        const gap = w.value - w.cap;
        // A near miss can round to the same GB figure on both sides.
        const short = gap < 0.1 * GIB ? 'under 0.1 GB' : about(gap);
        const required = gap < GIB ? `~${(w.value / GIB).toFixed(1)} GB` : about(w.value);
        return [`Needs ${required} of ${memory}`, `${vr(w.cap)} usable · ${short} short`];
      }
      case 'ctx':
        return [`Up to ${K(w.value)} context`, `${K(want.ctx)} requested`];
      case 'score':
        return [`Scores up to ${r0(w.value)}`, `Minimum score of ${want.score}`];
      case 'unscored':
        return ['No current score', `Minimum score of ${want.score}`];
      case 'gb':
        return [`Needs a ${gb(w.value)} download`, `${want.gb} GB limit`];
      case 'tps':
        return [`Up to ~${rough(w.value)} tok/s`, `${want.tps} tok/s minimum`];
      case 'engine':
        return [
          'No matching engine',
          want.eng && want.eng !== 'common' && want.eng !== 'fast'
            ? `No fit on ${engines.engines[want.eng].name} with this hardware`
            : 'No fit on a common engine',
        ];
      case 'price':
        return ['No priced setup available', 'No listed machine meets these filters'];
    }
  }
  const [limit, detail] = $derived(reason(miss));
</script>

<li class="grid gap-x-5 gap-y-2 px-4 py-4 @2xl:grid-cols-[minmax(0,1.1fr)_1fr_1fr]">
  <div class="flex min-w-0 items-start gap-3">
    <Brand name={ofModel(x)} alt={x.maker} class="size-6" />
    <h3 class="min-w-0"><ModelLink {x} /></h3>
  </div>
  <div class={['grid content-start gap-0.5 @max-2xl:pl-9', !buy && '@2xl:col-span-2']}>
    <p class="font-medium">{limit}</p>
    <p class="soft">{detail}</p>
  </div>
  {#if buy}
    <div class="grid content-start gap-0.5 @max-2xl:pl-9">
      <p class="flex flex-wrap items-baseline gap-x-2">
        <span><span class="soft">From</span> <b class="font-semibold">{usd(buy.m.usd)}</b></span>
        <span class="soft inline-flex items-center gap-1.5">
          <Proof kind={speedProof(buy.o)} quiet />{tok(buy.o)}
        </span>
      </p>
      <p class="soft flex items-start gap-1.5">
        <Brand name={ofMachine(buy.m)} class="h-5 w-4.5" />
        {buy.m.label}
      </p>
    </div>
  {/if}
  {#if extra}
    <p class="soft pl-9 @2xl:col-span-2 @2xl:col-start-2 @2xl:pl-0">
      With <b class="font-medium text-foreground">{extra.ram} GB of system RAM</b>, it runs partly
      in RAM at {tok(extra.o)} on {extra.o.name}.
    </p>
  {/if}
</li>
