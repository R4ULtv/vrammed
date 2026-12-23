<script>
  import { onMount } from 'svelte';
  import modelData from '../../data/models.json'; import hw from '../../data/hardware.json'; import cal from '../../data/calibration.json'; import table from '../../data/quality-loss.json'; import prices from '../../data/prices.json'; import engines from '../../data/engines.json'; import measured from '../../data/measured.json';
  import { runner, size, smarter } from '../lib/run.mjs'; import { ofMachine, ofModel } from '../lib/brands.mjs'; import { K, RAM, about, gb, many, r0, rough, title, tok, usd, vr } from '../lib/format.mjs';
  import * as Card from '$lib/components/ui/card/index.js'; import * as Collapsible from '$lib/components/ui/collapsible/index.js'; import { Button, buttonVariants } from '$lib/components/ui/button/index.js'; import { Slider } from '$lib/components/ui/slider/index.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Brand from './Brand.svelte'; import Legend from './Legend.svelte'; import Machine from './Machine.svelte'; import Row from './Row.svelte'; import Segmented from './Segmented.svelte';

  const { models, anchors } = modelData, R = runner({ models, hw, cal, table, prices, engines, measured });
  const best = r0(Math.max(...models.map(m => m.score?.value ?? 0)));
  const STOPS = { score: [0, ...Array.from({ length: Math.floor(best / 2) - 1 }, (_, i) => best - 2 * i).reverse()], tps: [0, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700], ctx: [8, 16, 32, 64, 128, 256, 512, 1024].map(x => x * 1024), gb: [5, 8, 10, 15, 20, 25, 30, 40, 60, 0] };
  const like = s => { const a = anchors.filter(x => x.value <= s + 0.5).at(-1); return a ? `${s - a.value > 1.5 ? 'above' : 'around'} ${a.name}` : `below ${anchors[0].name}`; };
  const words = n => { const w = n * 0.75, p = 10 ** (Math.floor(Math.log10(w)) - 1); return (Math.round(w / p) * p).toLocaleString('en-US'); };
  const WANT = {
    score: ['Intelligence', v => v ? `${v} or more` : 'Any', v => v ? like(v) : 'every model on the list'],
    tps: ['Speed', v => v ? `${v} tok/s or more` : 'Any', v => v ? `about ${words(v)} words a second` : 'even if it crawls'],
    ctx: ['Context length', v => `${K(v)} or more`, v => `about ${words(v)} words at once`],
    gb: ['Download size', v => v ? `${v} GB or less` : 'Any', () => 'space it takes on your disk'],
  };

  // Two separate things: the machine someone has, and what they want from it.
  let have = $state({ gpu: 'rtx-5090', n: 1, mem: 64, vram: 24, bw: 900, ram: 64, eng: 'any' });
  const USUAL = { score: 0, tps: 20, ctx: 32768, gb: 0 }, want = $state({ ...USUAL }), changed = $derived(Object.keys(USUAL).some(k => want[k] !== USUAL[k]));
  let sort = $state('smart'), ready = $state(false), tune = $state(false);
  // On a phone the sliders start folded, with this in their place, so the results are close
  const brief = $derived([want.score && `intelligence ${want.score}`, want.tps && `${want.tps} tok/s`, `${K(want.ctx)} context`, want.gb && `up to ${want.gb} GB`].filter(Boolean).join(', '));

  const t = $derived({ ...want, eng: have.eng === 'any' ? null : have.eng }), none = $derived(have.gpu === 'none');
  const m = $derived.by(() => {
    if (none) return null; const u = hw.unified.find(x => x.id === have.gpu); if (u) { const count = u.pair ? have.n : 1; return { ...u, unified: true, vram: have.mem, count, bw: u.bwAt?.[have.mem] ?? u.bw, label: `${count > 1 ? '2 x ' : ''}${size(u.name, have.mem)}${count > 1 ? ' each' : ''}` }; }
    const g = have.gpu === 'custom' ? { id: 'custom', name: 'card', vendor: 'nvidia', vram: have.vram || 8, bw: have.bw || 400 } : hw.gpus.find(x => x.id === have.gpu) ?? hw.gpus[0];
    return { ...g, count: have.n, ram: have.ram, label: `${have.n > 1 ? '2 x ' : ''}${size(g.name.replace('GeForce ', ''), g.vram)}` };
  });
  const mem = $derived(m?.unified ? 'memory' : 'VRAM');
  const SORT = $derived({ smart: ['Smartest', smarter], fast: ['Fastest', (a, b) => b.o.tps - a.o.tps], ...(none ? { cheap: ['Cheapest', (a, b) => a.m.usd - b.m.usd] } : {}) });
  const by = $derived((SORT[sort] ?? SORT.smart)[1]);
  const fits = $derived(models.map(x => none ? { x, ...R.cheapest(x, t) } : { x, m, o: R.best(x, m, t) }).filter(e => e.o).sort(by));
  const spill = $derived(none ? [] : models.filter(x => !fits.some(e => e.x === x)).map(x => ({ x, m, o: R.spilled(x, m, t) })).filter(e => e.o).sort(by));
  const off = $derived(models.filter(x => ![...fits, ...spill].some(e => e.x === x)).map(x => ({ x, miss: none ? { what: 'price' } : R.miss(x, m, t), buy: none ? null : R.cheapest(x, { ...t, eng: null }) })));
  // Left out for its size, but people run it on this card with more system RAM
  const withRam = x => { for (const ram of none || m.unified ? [] : RAM.filter(g => g > m.ram)) { const o = R.spilled(x, { ...m, ram }, t); if (o) return ` With ${ram} GB of system RAM it runs partly from there, at ${tok(o)} on ${o.name}.`; } return ''; };
  const steps = $derived(fits.length || spill.length || none ? [] : R.relax(m, t, STOPS));
  // Some cards are too small for everything here, whatever someone asks for
  const small = $derived.by(() => { if (none || fits.length || spill.length) return null; const need = ctx => models.map(x => ({ x, ctx, w: R.miss(x, m, { ...t, eng: null, ctx, tps: 0, score: 0, gb: 0 }) })), low = need(8192), least = l => l.filter(q => q.w.what === 'memory' && q.w.value).sort((a, b) => a.w.value - b.w.value)[0]; return low.every(q => q.w.what === 'memory') ? least(need(t.ctx)) ?? least(low) : null; });
  const TONE = { score: '[--primary:var(--score)]', tps: '[--primary:var(--speed)]', ctx: '[--primary:var(--context)]', gb: '[--primary:var(--memory)]' };
  const top = $derived([...fits].sort(SORT.smart[1])[0]), quick = $derived([...fits].sort(SORT.fast[1])[0]), fastest = $derived(Math.max(...[...fits, ...spill].map(e => e.o.hi)));
  const lead = e => fits.length < 2 || none ? {} : { smart: e === top, fast: e === quick };
  let more = $state(false);
  const WHY = { ctx: w => `holds ${K(w.value)} of context at most`, unscored: () => 'has no score on the current index', engine: () => have.eng === 'common' ? 'does not fit on any of the common engines' : `does not fit your card on ${engines.engines[have.eng]?.name}, or that engine does not run it`, memory: w => w.value ? `needs ${about(w.value)} of ${mem} at its smallest, and yours holds ${vr(w.cap)}` : 'has no engine for this card', score: w => `scores ${r0(w.value)} at best here`, gb: w => `needs a ${gb(w.value)} download`, tps: w => `reaches ~${rough(w.value)} tok/s at best here`, price: () => 'is out of reach of every machine here' };

  const load = (list, into) => { for (const [k, v] of list) if (k in into && v !== '' && v != null) { if (typeof into[k] !== 'number') into[k] = String(v); else if (Number.isFinite(+v)) into[k] = +v; } };
  onMount(() => {
    try { load(Object.entries(JSON.parse(localStorage.getItem('machine') ?? '{}')), have); } catch { /* private mode */ }
    const q = [...new URLSearchParams(location.hash.slice(1))]; load(q, have); for (const [k, v] of q) if (k in want && STOPS[k].includes(+v)) want[k] = +v;
    const u = hw.unified.find(x => x.id === have.gpu); if (u) { if (!u.memory.includes(have.mem)) have.mem = u.memory.at(-1); } else if (!['custom', 'none'].includes(have.gpu) && !hw.gpus.some(g => g.id === have.gpu)) have.gpu = 'rtx-5090';
    if (!['any', 'common', 'fast'].includes(have.eng) && !(have.eng in engines.engines)) have.eng = 'any'; if (have.n !== 2) have.n = 1; ready = true;
  });
  $effect(() => { if (!ready) return; const q = new URLSearchParams({ ...have, ...want }); history.replaceState(history.state, '', '#' + q); try { localStorage.setItem('machine', JSON.stringify(have)); } catch { /* private mode */ } });
</script>

<div class="grid items-start gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10">
  <aside class="grid gap-4 md:max-lg:grid-cols-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:p-px">
    <Card.Root size="sm"><form class="contents" aria-labelledby="have-h" onsubmit={e => e.preventDefault()}>
      <Card.Header><h2 id="have-h">What I have</h2></Card.Header>
      <Card.Content><Machine bind:have /></Card.Content>
    </form></Card.Root>
    <Card.Root size="sm"><form class="contents" aria-labelledby="want-h" onsubmit={e => e.preventDefault()}>
      <Card.Header class="flex items-center justify-between"><h2 id="want-h">What I want</h2><span class="-my-1 -mr-2 flex">{#if changed}<Button variant="ghost" size="sm" class="text-muted-foreground" onclick={() => Object.assign(want, USUAL)}>Reset</Button>{/if}<Button variant="ghost" size="sm" class="md:hidden" aria-expanded={tune} aria-controls="want" onclick={() => tune = !tune}>{tune ? 'Done' : 'Change'}<ChevronDown class={['transition-transform', tune && 'rotate-180']} aria-hidden="true" /></Button></span></Card.Header>
      {#if !tune}<p class="-mt-2 px-(--card-spacing) text-muted-foreground first-letter:uppercase md:hidden">{brief}</p>{/if}
      <Card.Content id="want" class={['grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-1', !tune && 'max-md:hidden']}>
        {#each Object.entries(WANT) as [k, [name, text, hint]]}
          <div class="grid content-start gap-2" data-want={k}>
            <div class="flex flex-wrap items-baseline justify-between gap-x-2"><span class="font-medium">{name}</span><span class="font-semibold">{text(want[k])}</span></div>
            <Slider type="single" min={0} max={STOPS[k].length - 1} step={1} value={STOPS[k].indexOf(want[k])} onValueChange={v => want[k] = STOPS[k][v]} thumbLabel={name} thumbText={`${text(want[k])}, ${hint(want[k])}`} class={['py-1.5', TONE[k]]} />
            <span class="text-muted-foreground">{hint(want[k])}</span>
          </div>
        {/each}
      </Card.Content>
    </form></Card.Root>
  </aside>

  <div class="min-w-0">
    <section class="mb-4" aria-live="polite">
      <h2 class="text-2xl text-balance sm:text-3xl">{none ? fits.length ? `${many(fits.length, 'model')}, each with its cheapest machine` : 'Nothing here reaches that' : fits.length ? `${many(fits.length, 'model')} ${fits.length === 1 ? 'runs' : 'run'} on your` : spill.length ? 'None fit in the VRAM of your' : small ? 'Nothing on this list fits your' : 'No match on your'}{#if !none}{' '}<span class="inline-flex items-center gap-2 align-bottom"><Brand name={ofMachine(m)} class="h-6 w-auto max-w-10 sm:h-7 sm:max-w-12" />{m.label}</span>{/if}</h2>
      {#if fits.length}<div class="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><p class="text-muted-foreground">Fully in {mem}, {want.tps ? `${want.tps} tok/s or more` : 'any speed'}, {K(want.ctx)} of context. Open one to compare its engines.</p><div class="flex items-center gap-2.5"><span id="sort-l" class="text-sm text-muted-foreground">Sort by</span><Segmented labelledby="sort-l" options={Object.entries(SORT).map(([k, [name]]) => [k, name])} value={SORT[sort] ? sort : 'smart'} onchange={k => sort = k} /></div></div>
      {:else if spill.length}<p class="mt-2 text-muted-foreground">But {many(spill.length, 'model')} below {spill.length === 1 ? 'runs' : 'run'} at this speed with part of the model in RAM.</p>
      {:else if small}<p class="mt-2 max-w-prose text-lg">The smallest, <a href={`/models/${small.x.id}/`}>{small.x.name}</a>, needs {about(small.w.value)} of {mem} with {K(small.ctx)} of context, and yours holds {vr(small.w.cap)}.</p>
      {:else if steps.length}<p class="mt-2 text-lg">Change one thing and it works:</p>
        <div class="mt-3 flex flex-wrap gap-2">{#each steps as s}<Button variant="outline" size="lg" onclick={() => want[s.key] = s.value}>{WANT[s.key][0]}: {WANT[s.key][1](s.value).replace('Any', 'any')} <span class="font-normal text-muted-foreground">{many(s.n, 'model')}</span></Button>{/each}</div>
      {:else}<p class="mt-2 text-lg">Loosen two or more of the limits.</p>{/if}
    </section>

    {#if fits.length}
      <div class="mb-4"><Legend more /></div>
      <ul aria-label={none ? 'Models and their cheapest machine' : `Models fully in ${mem}`} class="grid gap-3">{#each fits as e (e.x.id)}<Row x={e.x} o={e.o} m={e.m} {R} want={t} {fastest} best={lead(e)} price={none ? e.m.usd : null} />{/each}</ul>
    {/if}
    {#if spill.length}
      <h2 class="mt-10 text-xl">Too big for your VRAM, still fast</h2><p class="soft mt-1 mb-3 max-w-prose">These keep a part in system RAM. Listed only when someone ran it at this speed on your card.</p>{#if !fits.length}<div class="mb-3"><Legend more /></div>{/if}
      <ul aria-label="Too big for your VRAM, still fast" class="grid gap-3">{#each spill as e (e.x.id)}<Row x={e.x} o={e.o} m={e.m} {R} want={t} {fastest} />{/each}</ul>
    {/if}
    {#if off.length}
      {#snippet why()}<ul class="mt-3 grid gap-3">{#each off as { x, miss, buy }}<li class="flex gap-3"><Brand name={ofModel(x)} class="mt-0.5 h-5 w-5" /><span><a href={`/models/${x.id}/`} class="font-medium">{title(x)}</a> <span class="text-muted-foreground">{WHY[miss.what](miss)}.{miss.what === 'memory' ? withRam(x) : ''}{#if buy && miss.what === 'memory'}{' '}Cheapest that does it: {buy.m.label}, {usd(buy.m.usd)}.{/if}</span></span></li>{/each}</ul>{/snippet}
      {#if fits.length}
        <Collapsible.Root bind:open={more} class="mt-6">
          <Collapsible.Trigger class={buttonVariants({ variant: 'ghost', class: '-ml-2.5' })}>{many(off.length, 'model')} not on the list <ChevronDown class={['transition-transform', more && 'rotate-180']} aria-hidden="true" /></Collapsible.Trigger>
          <Collapsible.Content class="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">{@render why()}</Collapsible.Content>
        </Collapsible.Root>
      {:else}<h3 class="mt-8 font-semibold">{off.length === models.length ? 'What stops each model' : 'What stops the others'}</h3>{@render why()}{/if}
    {/if}
  </div>
</div>
