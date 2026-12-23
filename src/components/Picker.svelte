<script lang="ts">
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import { Slider } from '$lib/components/ui/slider/index.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { onMount } from 'svelte';

  import { ofMachine, ofModel } from '../lib/brands.ts';
  import { GOOD, R, anchors, engines, hw, models } from '../lib/data.ts';
  import { K, RAM, about, gb, many, r0, rough, title, tok, usd, vr } from '../lib/format.ts';
  import { size, smarter, times } from '../lib/run.ts';
  import type {
    InRam,
    LimitKey,
    Limits,
    Machine as Box,
    Miss,
    Model,
    Offer,
    Option,
    Target,
    EngineId,
  } from '../lib/types.ts';
  import Brand from './Brand.svelte';
  import Legend from './Legend.svelte';
  import Machine, { type Have } from './Machine.svelte';
  import Row from './Row.svelte';
  import Segmented from './Segmented.svelte';

  /** A model on the list: the way it runs, and the machine it runs on. */
  interface Entry {
    x: Model;
    m: Box;
    o: Option;
    /** The machine's price, when someone has nothing yet. */
    usd: number | null;
  }
  type Order = (a: Entry, b: Entry) => number;
  const best = r0(Math.max(...models.map((m) => m.score?.value ?? 0)));
  const STOPS: Record<LimitKey, number[]> = {
    score: [
      0,
      ...Array.from({ length: Math.floor(best / 2) - 1 }, (_, i) => best - 2 * i).reverse(),
    ],
    tps: [0, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700],
    ctx: [8, 16, 32, 64, 128, 256, 512, 1024].map((x) => x * 1024),
    gb: [5, 8, 10, 15, 20, 25, 30, 40, 60, 0],
  };
  const like = (s: number) => {
    const a = anchors.filter((x) => x.value <= s + 0.5).at(-1);
    return a ? `${s - a.value > 1.5 ? 'above' : 'around'} ${a.name}` : `below ${anchors[0]?.name}`;
  };
  const words = (n: number) => {
    const w = n * 0.75,
      p = 10 ** (Math.floor(Math.log10(w)) - 1);
    return (Math.round(w / p) * p).toLocaleString('en-US');
  };
  const LIMITS: LimitKey[] = ['score', 'tps', 'ctx', 'gb'];
  const WANT: Record<
    LimitKey,
    [name: string, text: (v: number) => string, hint: (v: number) => string]
  > = {
    score: [
      'Intelligence',
      (v) => (v ? `${v}+` : 'Any'),
      (v) => (v ? like(v) : 'every model on the list'),
    ],
    tps: [
      'Speed',
      (v) => (v ? `${v}+ tok/s` : 'Any'),
      (v) => (v ? `~${words(v)} words a second` : 'even if it crawls'),
    ],
    ctx: ['Context', (v) => `${K(v)}+`, (v) => `~${words(v)} words at once`],
    gb: ['Download', (v) => (v ? `up to ${v} GB` : 'Any'), () => 'space on your disk'],
  };

  /** What loosening a limit is called, on the button that does it. */
  const LOOSEN: Record<LimitKey, (v: number) => string> = {
    score: (v) => (v ? `Lower intelligence to ${v}` : 'Accept any intelligence'),
    tps: (v) => (v ? `Lower speed to ${v} tok/s` : 'Accept any speed'),
    ctx: (v) => `Shorten context to ${K(v)}`,
    gb: (v) => (v ? `Allow ${v} GB downloads` : 'Allow any download size'),
  };

  // It takes no props. Without this line the type checker refuses `client:load` on it.
  const _props: object = $props();

  // Two separate things: the machine someone has, and what they want from it.
  let have = $state<Have>({
    gpu: 'rtx-5090',
    n: 1,
    mem: 64,
    vram: 24,
    bw: 900,
    ram: 64,
    eng: 'any',
  });
  const want = $state<Limits>({ ...GOOD });
  let sort = $state<'smart' | 'fast' | 'cheap'>('smart'),
    ready = $state(false),
    tune = $state(false);
  const changed = $derived(sort !== 'smart' || LIMITS.some((k) => want[k] !== GOOD[k]));
  const reset = () => {
    Object.assign(want, GOOD);
    sort = 'smart';
  };
  // On a phone the sliders start folded, with this in their place, so the results are close
  const brief = $derived(
    [
      want.score && `intelligence ${want.score}+`,
      want.tps && `${want.tps}+ tok/s`,
      `${K(want.ctx)}+ context`,
      want.gb && `up to ${want.gb} GB`,
    ]
      .filter(Boolean)
      .join(', '),
  );

  const t: Target = $derived({ ...want, eng: have.eng === 'any' ? null : have.eng }),
    none = $derived(have.gpu === 'none');
  const m = $derived.by((): (Box & { label: string }) | null => {
    if (none) return null;
    const u = hw.unified.find((x) => x.id === have.gpu);
    if (u) {
      const count = u.link ? have.n : 1;
      return {
        ...u,
        unified: true,
        vram: have.mem,
        count,
        bw: u.bwAt?.[have.mem] ?? u.bw,
        label: `${times(count)}${size(u.name, have.mem)}${count > 1 ? ' each' : ''}`,
      };
    }
    const g =
      have.gpu === 'custom'
        ? {
            id: 'custom',
            name: 'card',
            vendor: 'nvidia' as const,
            vram: have.vram || 8,
            bw: have.bw || 400,
          }
        : (hw.gpus.find((x) => x.id === have.gpu) ?? hw.gpus[0]!);
    return {
      ...g,
      count: have.n,
      ram: have.ram,
      label: times(have.n) + size(g.name.replace('GeForce ', ''), g.vram),
    };
  });
  const mem = $derived(m?.unified ? 'memory' : 'VRAM');
  const fastFirst: Order = (a, b) => b.o.tps - a.o.tps,
    SORT: Record<typeof sort, [name: string, order: Order]> = {
      smart: ['Smartest', smarter],
      fast: ['Fastest', fastFirst],
      cheap: ['Cheapest', (a, b) => (a.usd ?? 0) - (b.usd ?? 0)],
    },
    sorts: (typeof sort)[] = $derived(none ? ['smart', 'fast', 'cheap'] : ['smart', 'fast']),
    sorted = $derived(sorts.includes(sort) ? sort : 'smart'),
    by = $derived(SORT[sorted][1]);
  const fits = $derived(
    models
      .flatMap((x): Entry[] => {
        if (!m) {
          const c = R.cheapest(x, t);
          return c ? [{ x, ...c, usd: c.m.usd }] : [];
        }
        const o = R.best(x, m, t);
        return o ? [{ x, m, o, usd: null }] : [];
      })
      .sort(by),
  );
  const spill = $derived(
    models
      .filter((x) => !fits.some((e) => e.x === x))
      .flatMap((x): Entry[] => {
        const o = m && R.spilled(x, m, t);
        return o ? [{ x, m, o, usd: null }] : [];
      })
      .sort(by),
  );
  const off = $derived(
    models
      .filter((x) => ![...fits, ...spill].some((e) => e.x === x))
      .map((x): { x: Model; miss: Miss; buy: { m: Offer } | null } => ({
        x,
        miss: m ? R.miss(x, m, t) : { what: 'price' },
        buy: m && R.cheapest(x, { ...t, eng: null }),
      }))
      .sort((a, b) => (b.x.score?.value ?? 0) - (a.x.score?.value ?? 0)),
  );
  // Left out for its size, but people run it on this card with more system RAM
  const withRam = (x: Model) => {
    if (!m || m.unified) return '';
    for (const ram of RAM.filter((g) => g > have.ram)) {
      const o: InRam | null = R.spilled(x, { ...m, ram }, t);
      if (o)
        return ` With ${ram} GB of system RAM it runs partly from there, at ${tok(o)} on ${o.name}.`;
    }
    return '';
  };
  const steps = $derived(fits.length || spill.length || !m ? [] : R.relax(m, t, STOPS));
  // Some cards are too small for everything here, whatever someone asks for
  const small = $derived.by(() => {
    if (!m || fits.length || spill.length) return null;
    const need = (ctx: number) =>
        models.flatMap((x) => {
          const w = R.miss(x, m, { ...t, eng: null, ctx, tps: 0, score: 0, gb: 0 });
          return w.what === 'memory' ? [{ x, ctx, need: w.value ?? 0, cap: w.cap ?? 0 }] : [];
        }),
      low = need(8192),
      least = (l: typeof low) => l.filter((q) => q.need).sort((a, b) => a.need - b.need)[0];
    return low.length === models.length ? (least(need(t.ctx)) ?? least(low)) : null;
  });
  const TONE: Record<LimitKey, string> = {
    score: '[--primary:var(--score)]',
    tps: '[--primary:var(--speed)]',
    ctx: '[--primary:var(--context)]',
    gb: '[--primary:var(--memory)]',
  };
  const top = $derived([...fits].sort(smarter)[0]),
    quick = $derived([...fits].sort(fastFirst)[0]),
    fastest = $derived(Math.max(...[...fits, ...spill].map((e) => e.o.hi)));
  const lead = (e: Entry) =>
    fits.length < 2 || none ? {} : { smart: e === top, fast: e === quick };
  let more = $state(false);
  const why = (w: Miss) => {
    switch (w.what) {
      case 'ctx':
        return `holds ${K(w.value)} of context at most`;
      case 'unscored':
        return 'has no score on the current index';
      case 'engine':
        return have.eng === 'common'
          ? 'does not fit on any of the common engines'
          : `does not fit your card on ${engines.engines[have.eng as EngineId].name}, or that engine does not run it`;
      case 'memory':
        return w.value
          ? `needs ${about(w.value)} of ${mem} at its smallest, and yours holds ${vr(w.cap ?? 0)}`
          : 'has no engine for this card';
      case 'score':
        return `scores ${r0(w.value)} at best here`;
      case 'gb':
        return `needs a ${gb(w.value)} download`;
      case 'tps':
        return `reaches ~${rough(w.value)} tok/s at best here`;
      case 'price':
        return 'is out of reach of every machine here';
    }
  };

  /** Takes over the values of a saved machine or of a link. Anything unknown is left out, and what makes no sense is put right after it. */
  const load = (list: [string, unknown][]) => {
    for (const [k, v] of list) {
      if (v === '' || v == null) continue;
      if (k === 'gpu') have.gpu = String(v);
      else if (k === 'eng') have.eng = String(v) as Have['eng'];
      else if (k === 'n' || k === 'mem' || k === 'vram' || k === 'bw' || k === 'ram') {
        if (Number.isFinite(+v)) have[k] = +v;
      }
    }
  };
  onMount(() => {
    try {
      load(Object.entries(JSON.parse(localStorage.getItem('machine') ?? '{}')));
    } catch {
      /* private mode */
    }
    const q = [...new URLSearchParams(location.hash.slice(1))];
    load(q);
    for (const [k, v] of q) {
      const limit = LIMITS.find((l) => l === k);
      if (limit && STOPS[limit].includes(+v)) want[limit] = +v;
      if (k === 'sort' && (v === 'smart' || v === 'fast' || v === 'cheap')) sort = v;
    }
    const u = hw.unified.find((x) => x.id === have.gpu);
    if (u) {
      if (!u.memory.includes(have.mem)) have.mem = u.memory.at(-1)!;
    } else if (!['custom', 'none'].includes(have.gpu) && !hw.gpus.some((g) => g.id === have.gpu))
      have.gpu = 'rtx-5090';
    if (!['any', 'common', 'fast'].includes(have.eng) && !(have.eng in engines.engines))
      have.eng = 'any';
    if (![1, 2, 3, 4].includes(have.n)) have.n = 1;
    ready = true;
  });
  $effect(() => {
    if (!ready) return;
    const q = new URLSearchParams(
      Object.entries({ ...have, ...want, sort: sorted }).map(([k, v]) => [k, String(v)]),
    );
    history.replaceState(history.state, '', '#' + q);
    try {
      localStorage.setItem('machine', JSON.stringify(have));
    } catch {
      /* private mode */
    }
  });
</script>

<div class="grid items-start gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10">
  <aside
    class="grid gap-4 md:max-lg:grid-cols-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:p-px"
  >
    <Card.Root size="sm">
      <form class="contents" aria-labelledby="have-h" onsubmit={(e) => e.preventDefault()}>
        <Card.Header><h2 id="have-h">What I have</h2></Card.Header>
        <Card.Content><Machine bind:have /></Card.Content>
      </form>
    </Card.Root>
    <Card.Root size="sm">
      <form class="contents" aria-labelledby="want-h" onsubmit={(e) => e.preventDefault()}>
        <Card.Header class="flex items-center justify-between">
          <h2 id="want-h">What I want</h2>
          {#if changed}
            <Button
              variant="ghost"
              size="sm"
              class="-my-1 -mr-2 text-muted-foreground"
              onclick={reset}
            >
              Reset
            </Button>
          {/if}
        </Card.Header>
        <Card.Content class="grid gap-1.5">
          <span id="sort-l" class="leading-none font-medium">Show first</span><Segmented
            fill
            labelledby="sort-l"
            options={sorts.map((k) => [k, SORT[k][0]])}
            value={sorted}
            onchange={(k) => (sort = k)}
          />
        </Card.Content>
        <button
          type="button"
          class="mx-(--card-spacing) flex cursor-pointer items-center justify-between gap-3 text-left md:hidden"
          aria-expanded={tune}
          aria-controls="want"
          onclick={() => (tune = !tune)}
        >
          <span class="text-muted-foreground first-letter:uppercase">{brief}</span>
          <span class="flex items-center gap-1.5 font-medium">
            {tune ? 'Done' : 'Change'}<ChevronDown
              class={['size-4 transition-transform', tune && 'rotate-180']}
              aria-hidden="true"
            />
          </span>
        </button>
        <Card.Content
          id="want"
          class={['grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-1', !tune && 'max-md:hidden']}
        >
          {#each LIMITS as k}
            {@const [name, text, hint] = WANT[k]}
            <div class="grid content-start gap-2" data-want={k}>
              <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                <span class="font-medium">{name}</span><span class="font-semibold">
                  {text(want[k])}
                </span>
              </div>
              <Slider
                type="single"
                min={0}
                max={STOPS[k].length - 1}
                step={1}
                value={STOPS[k].indexOf(want[k])}
                onValueChange={(v: number) => (want[k] = STOPS[k][v] ?? want[k])}
                thumbLabel={name}
                thumbText={`${text(want[k])}, ${hint(want[k])}`}
                class={['py-1.5', TONE[k]]}
              />
              <span class="text-muted-foreground">{hint(want[k])}</span>
            </div>
          {/each}
        </Card.Content>
      </form>
    </Card.Root>
  </aside>

  <div class="min-w-0">
    <section class="mb-4" aria-live="polite">
      <h2 class="text-2xl text-balance sm:text-3xl">
        {none
          ? fits.length
            ? `${many(fits.length, 'model')}, each with its cheapest machine`
            : 'Nothing here reaches that'
          : fits.length
            ? `${many(fits.length, 'model')} ${fits.length === 1 ? 'runs' : 'run'} on your`
            : spill.length
              ? 'None fit in the VRAM of your'
              : small
                ? 'Nothing on this list fits your'
                : 'No match on your'}{#if m}
          {' '}<span class="inline-flex items-center gap-2 align-bottom">
            <Brand name={ofMachine(m)} class="h-6 w-auto max-w-10 sm:h-7 sm:max-w-12" />{m.label}
          </span>
        {/if}
      </h2>
      {#if fits.length}
        <p class="mt-2 text-muted-foreground">
          {SORT[sorted][0]} first. Fully in {mem},
          {want.tps ? `${want.tps} tok/s or more` : 'any speed'}, {K(want.ctx)} of context.
          <a href="/how-it-works/#reading">How to read this</a>
        </p>
      {:else if spill.length}
        <p class="mt-2 text-muted-foreground">
          But {many(spill.length, 'model')} below {spill.length === 1 ? 'runs' : 'run'} at this
          speed with part of the model in RAM.
        </p>
      {:else if small}
        <p class="mt-2 max-w-prose text-lg">
          The smallest, <a href={`/models/${small.x.id}/`}>{small.x.name}</a>, needs
          {about(small.need)} of {mem} with {K(small.ctx)} of context, and yours holds
          {vr(small.cap)}.
        </p>
      {:else if steps.length}
        <p class="mt-2 text-lg">Change one thing and it works:</p>
        <div class="mt-3 flex flex-wrap gap-2">
          {#each steps as s}
            <Button size="lg" onclick={() => (want[s.key] = s.value)}>
              {LOOSEN[s.key](s.value)}
              <span class="font-normal opacity-70">{many(s.n, 'model')}</span>
            </Button>
          {/each}
        </div>
      {:else}
        <p class="mt-2 text-lg">Loosen two or more of the limits.</p>
      {/if}
    </section>

    {#if fits.length}
      <div class="mb-4"><Legend /></div>
      <ul
        aria-label={none ? 'Models and their cheapest machine' : `Models fully in ${mem}`}
        class="grid gap-3"
      >
        {#each fits as e (e.x.id)}
          <Row x={e.x} o={e.o} m={e.m} {R} want={t} {fastest} best={lead(e)} price={e.usd} />
        {/each}
      </ul>
    {/if}
    {#if spill.length}
      <h2 class="mt-10 text-xl">Too big for your VRAM, still fast</h2>
      <p class="soft mt-1 mb-3 max-w-prose">
        These keep a part in system RAM. Listed only when someone ran it at this speed on your card.
      </p>
      {#if !fits.length}
        <div class="mb-3"><Legend more /></div>
      {/if}
      <ul aria-label="Too big for your VRAM, still fast" class="grid gap-3">
        {#each spill as e (e.x.id)}<Row x={e.x} o={e.o} m={e.m} {R} want={t} {fastest} />{/each}
      </ul>
    {/if}
    {#if off.length}
      {#snippet reasons()}
        <ul class="mt-3 grid gap-3">
          {#each off as { x, miss, buy }}
            <li class="flex gap-3">
              <Brand name={ofModel(x)} class="mt-0.5 h-5 w-5" /><span>
                <a href={`/models/${x.id}/`} class="font-medium">{title(x)}</a>
                <span class="text-muted-foreground">
                  {why(miss)}.{miss.what === 'memory' ? withRam(x) : ''}{#if
                    buy && miss.what === 'memory'
                  }
                    {' '}Cheapest that does it: {buy.m.label}, {usd(buy.m.usd)}.
                  {/if}
                </span>
              </span>
            </li>
          {/each}
        </ul>
      {/snippet}
      {#if fits.length}
        <Collapsible.Root bind:open={more} class="mt-6">
          <Collapsible.Trigger class={buttonVariants({ variant: 'ghost', class: '-ml-2.5' })}>
            {many(off.length, 'model')} not on the list
            <ChevronDown
              class={['transition-transform', more && 'rotate-180']}
              aria-hidden="true"
            />
          </Collapsible.Trigger>
          <Collapsible.Content
            class="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down"
          >
            {@render reasons()}
          </Collapsible.Content>
        </Collapsible.Root>
      {:else}
        <h3 class="mt-8 font-semibold">
          {off.length === models.length ? 'What stops each model' : 'What stops the others'}
        </h3>
        {@render reasons()}
      {/if}
    {/if}
  </div>
</div>
