<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import { Slider } from '$lib/components/ui/slider/index.js';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowDownWideNarrow from '@lucide/svelte/icons/arrow-down-wide-narrow';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { onMount } from 'svelte';

  import { ofMachine } from '../lib/brands.ts';
  import { GOOD, R, anchors, engines, hw, models } from '../lib/data.ts';
  import { K, about, many, r0, vr } from '../lib/format.ts';
  import { isSort, leaders, orders, rankNames, type Sort } from '../lib/ranking.ts';
  import { size, times } from '../lib/run.ts';
  import type {
    InRam,
    InVram,
    LimitKey,
    Limits,
    Machine as Box,
    Model,
    Target,
  } from '../lib/types.ts';
  import Brand from './Brand.svelte';
  import Excluded from './Excluded.svelte';
  import Legend from './Legend.svelte';
  import Machine, { type Have } from './Machine.svelte';
  import RankIcon from './RankIcon.svelte';
  import Row from './Row.svelte';

  /** A model on the list: the way it runs, and the machine it runs on. */
  interface Entry<T extends InVram | InRam> {
    x: Model;
    m: Box;
    o: T;
    /** The machine's price, when someone has nothing yet. */
    usd: number | null;
  }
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
  let sort = $state<Sort>('smart'),
    ready = $state(false),
    tune = $state(false);
  const changed = $derived(LIMITS.some((k) => want[k] !== GOOD[k]));
  const reset = () => {
    Object.assign(want, GOOD);
  };
  // Keep the configuration in the URL fragment when moving between result groups.
  function jumpTo(group: 'results' | 'spill' | 'excluded' | 'want-h') {
    if (group === 'want-h') tune = true;
    const heading = document.getElementById(group);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView();
  }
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
  const matches = $derived(
    models.flatMap((x): Entry<InVram>[] => {
      if (!m) {
        const c = R.cheapest(x, t);
        return c ? [{ x, ...c, usd: c.m.usd }] : [];
      }
      const o = R.best(x, m, t);
      return o ? [{ x, m, o, usd: null }] : [];
    }),
  );
  const sorts: Sort[] = $derived(
    none
      ? ['smart', 'fast', 'cheap', 'context']
      : matches.length > 1
        ? ['smart', 'fast', 'memory', 'context']
        : ['smart', 'fast', 'context'],
  );
  const sorted = $derived(sorts.includes(sort) ? sort : 'smart'),
    sortName = (key: Sort) => (key === 'memory' && m?.unified ? 'Least memory' : rankNames[key]),
    fits = $derived(matches.toSorted(orders[sorted]));
  const spill = $derived(
    models
      .filter((x) => !fits.some((e) => e.x === x))
      .flatMap((x): Entry<InRam>[] => {
        const o = m && R.spilled(x, m, t);
        return o ? [{ x, m, o, usd: null }] : [];
      })
      .sort(orders[sorted]),
  );
  const off = $derived(
    models
      .filter((x) => ![...fits, ...spill].some((e) => e.x === x))
      .sort((a, b) => (b.score?.value ?? 0) - (a.score?.value ?? 0)),
  );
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
  const lead = $derived(leaders(matches.map((e) => e.o))),
    fastest = $derived(Math.max(...[...fits, ...spill].map((e) => e.o.hi)));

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
      if (k === 'sort' && isSort(v)) sort = v;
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

<div class="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10">
  <aside
    class="grid gap-3 md:max-lg:grid-cols-2 lg:sticky lg:top-3 lg:max-h-[calc(100dvh-1.5rem)] lg:[scrollbar-width:thin] lg:overflow-y-auto lg:p-px"
  >
    <Card.Root size="sm" class="gap-3">
      <form class="contents" aria-labelledby="have-h" onsubmit={(e) => e.preventDefault()}>
        <Card.Header class="flex items-center justify-between">
          <h2 id="have-h">What I have</h2>
          <Button
            variant="outline"
            size="sm"
            class="-my-1 lg:hidden"
            onclick={() => jumpTo('results')}
          >
            View results <ArrowDown aria-hidden="true" />
          </Button>
        </Card.Header>
        <Card.Content><Machine bind:have /></Card.Content>
      </form>
    </Card.Root>
    <Card.Root size="sm" class="gap-3">
      <form class="contents" aria-labelledby="want-h" onsubmit={(e) => e.preventDefault()}>
        <Card.Header class="flex items-center justify-between">
          <h2 id="want-h" tabindex="-1">What I want</h2>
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
        <button
          type="button"
          class="mx-(--card-spacing) -my-1 flex min-h-9 cursor-pointer items-center justify-between gap-3 text-left md:hidden"
          aria-expanded={tune}
          aria-controls="want"
          onclick={() => (tune = !tune)}
        >
          <span class="text-muted-foreground first-letter:uppercase">{brief}</span>
          <span class="flex items-center gap-1.5 font-medium">
            {tune ? 'Done' : 'Filters'}<ChevronDown
              class={['size-4 transition-transform', tune && 'rotate-180']}
              aria-hidden="true"
            />
          </span>
        </button>
        <Card.Content
          id="want"
          class={['grid gap-x-6 gap-y-3 min-[26rem]:max-lg:grid-cols-2', !tune && 'max-md:hidden']}
        >
          {#each LIMITS as k}
            {@const [name, text, hint] = WANT[k]}
            <div
              class="grid content-start gap-1 min-[26rem]:max-lg:row-span-3 min-[26rem]:max-lg:grid-rows-subgrid"
              data-want={k}
            >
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
                class={['py-2 lg:py-1.5', TONE[k]]}
              />
              <span class="text-muted-foreground">{hint(want[k])}</span>
            </div>
          {/each}
        </Card.Content>
      </form>
    </Card.Root>
  </aside>

  <div class="@container min-w-0">
    <div class="mb-4 grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_auto]">
      <section aria-live="polite" class="grid min-w-0 gap-2">
        <h2 id="results" tabindex="-1" class="text-2xl text-balance sm:text-3xl">
          {none
            ? fits.length
              ? `${many(fits.length, 'model')}, each with its cheapest machine`
              : 'Nothing here reaches that'
            : fits.length
              ? `${many(fits.length, 'model')} ${fits.length === 1 ? 'fits' : 'fit'} on your`
              : spill.length
                ? `${many(spill.length, 'model')} ${spill.length === 1 ? 'runs' : 'run'} on your`
                : small
                  ? 'Nothing on this list fits your'
                  : 'No match on your'}{#if m}
            {' '}<span class="inline-flex max-w-full items-center gap-2 align-bottom">
              <Brand name={ofMachine(m)} class="h-6 w-auto max-w-10 sm:h-7 sm:max-w-12" />{m.label}
            </span>
          {/if}
        </h2>
        {#if fits.length || spill.length}
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p class="text-sm text-muted-foreground sm:text-base">
              {fits.length ? `Fully in ${none ? 'memory' : mem}` : 'Partly in RAM'} ·
              {want.tps ? `${want.tps}+ tok/s` : 'Any speed'} · {K(want.ctx)} context
            </p>
            {#if (fits.length && spill.length) || off.length}
              <div class="flex flex-wrap gap-x-4">
                {#if fits.length && spill.length}
                  <button
                    type="button"
                    class="inline-flex min-h-7 items-center gap-1 text-sm font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-brand"
                    onclick={() => jumpTo('spill')}
                  >
                    {spill.length} more with RAM
                    <ArrowDown class="size-3.5" aria-hidden="true" />
                  </button>
                {/if}
                {#if off.length}
                  <button
                    type="button"
                    class="inline-flex min-h-7 items-center gap-1 text-sm font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-brand"
                    onclick={() => jumpTo('excluded')}
                  >
                    {off.length} excluded
                    <ArrowDown class="size-3.5" aria-hidden="true" />
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {:else if small}
          <p class="max-w-prose text-lg">
            The smallest, <a href={`/models/${small.x.id}/`}>{small.x.name}</a>, needs
            {about(small.need)} of {mem} with {K(small.ctx)} of context, and yours holds
            {vr(small.cap)}.
          </p>
        {:else if steps.length}
          <p class="text-lg">Change one thing and it works:</p>
          <div class="flex flex-wrap gap-2">
            {#each steps as s}
              <Button
                size="lg"
                class="h-auto min-h-10 max-w-full whitespace-normal"
                onclick={() => (want[s.key] = s.value)}
              >
                {LOOSEN[s.key](s.value)}
                <span class="font-normal whitespace-nowrap opacity-70">{many(s.n, 'model')}</span>
              </Button>
            {/each}
          </div>
        {:else}
          <p class="text-lg">Loosen two or more of the limits.</p>
        {/if}
      </section>
      {#if fits.length || spill.length}
        <div class="flex flex-wrap items-center justify-between gap-2 @3xl:flex-col @3xl:items-end">
          {#if fits.length > 1 || spill.length > 1}
            <Select.Root
              type="single"
              allowDeselect={false}
              value={sorted}
              onValueChange={(v) => {
                if (isSort(v)) sort = v;
              }}
            >
              <Select.Trigger
                aria-label={`Sort by ${sortName(sorted)}`}
                class="gap-2 bg-card font-medium"
              >
                <ArrowDownWideNarrow class="size-4 text-muted-foreground" aria-hidden="true" />
                {sortName(sorted)}
              </Select.Trigger>
              <Select.Content
                preventScroll={false}
                align="end"
                collisionPadding={16}
                class="min-w-48"
              >
                <Select.Group>
                  <Select.GroupHeading class="py-1">Sort by</Select.GroupHeading>
                  {#each sorts as key}
                    <Select.Item
                      value={key}
                      label={sortName(key)}
                      class="cursor-pointer py-1 data-selected:font-medium pointer-coarse:py-2"
                    >
                      <RankIcon rank={key} />{sortName(key)}
                    </Select.Item>
                  {/each}
                </Select.Group>
              </Select.Content>
            </Select.Root>
          {/if}
          <a href="/how-it-works/#reading" class="text-sm leading-6">How to read this</a>
        </div>
      {/if}
    </div>

    {#if fits.length || spill.length}
      <div class="mb-4"><Legend /></div>
    {/if}
    {#if fits.length}
      <ul
        aria-label={none ? 'Models and their cheapest machine' : `Models fully in ${mem}`}
        class="grid gap-3"
      >
        {#each fits as e (e.x.id)}
          <Row
            x={e.x}
            o={e.o}
            m={e.m}
            {R}
            want={t}
            {fastest}
            best={none ? undefined : lead(e.o)}
            price={e.usd}
          />
        {/each}
      </ul>
    {/if}
    {#if spill.length}
      {#if fits.length}
        <h2 id="spill" tabindex="-1" class="mt-10 text-xl">
          {many(spill.length, 'model')} {spill.length === 1 ? 'uses' : 'use'} system RAM
        </h2>
        <p class="soft mt-1 mb-3 max-w-prose">
          Part of the model stays outside VRAM. These speeds come from runs on your card.
        </p>
      {/if}
      <ul aria-label="Models running partly in system RAM" class="grid gap-3">
        {#each spill as e (e.x.id)}<Row x={e.x} o={e.o} m={e.m} {R} want={t} {fastest} />{/each}
      </ul>
    {/if}
    {#if off.length}
      <div class="mt-10 mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="excluded" tabindex="-1" class="flex items-center gap-2 text-lg sm:text-xl">
          Excluded models
          <span class="rounded-md bg-secondary px-2 text-sm leading-6 font-medium">
            {off.length}
          </span>
        </h2>
        <Button variant="ghost" size="sm" class="px-1 lg:hidden" onclick={() => jumpTo('want-h')}>
          Edit filters <ArrowUp aria-hidden="true" />
        </Button>
      </div>
      <ul
        aria-labelledby="excluded"
        class="divide-y rounded-xl bg-card shadow-xs ring-1 ring-foreground/10"
      >
        {#each off as x (x.id)}
          <Excluded {x} {m} want={t} />
        {/each}
      </ul>
    {/if}
    <Button
      variant="ghost"
      size="sm"
      class="mt-4 -ml-2 text-muted-foreground"
      onclick={() => jumpTo('results')}
    >
      <ArrowUp aria-hidden="true" /> Back to results
    </Button>
  </div>
</div>
