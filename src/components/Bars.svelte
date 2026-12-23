<script lang="ts" module>
  import type { ProofKind } from '../lib/types.ts';

  /** One bar: `on` marks the row that is being used, `proof` how far to trust it and `by` what stands behind it. `tag` is a small label after the name and `extra` a last line. With `lo` and `hi` the bar is solid up to the low end and pale up to the high end, with a line at the value; `range` says it in words. */
  export interface BarRow {
    name: string;
    value: number;
    text: string;
    brand?: string;
    sub?: string;
    more?: { brand: string; text: string }[];
    proof?: ProofKind;
    by?: string;
    lo?: number;
    hi?: number;
    range?: string;
    tag?: string;
    extra?: string;
    side?: string;
    on?: boolean;
  }
</script>

<script lang="ts">
  import Brand from './Brand.svelte';
  import Proof from './Proof.svelte';

  const FILL = { score: 'bg-score', speed: 'bg-speed', memory: 'bg-memory' };
  interface Props {
    rows: BarRow[];
    label: string;
    max?: number;
    tone?: keyof typeof FILL;
    /** Names of a word or two, so the bars can start sooner. */
    short?: boolean;
  }
  /** Named bars on one shared scale. */
  let {
    rows,
    label,
    max = Math.max(...rows.map((r) => r.hi ?? r.value)),
    tone = 'speed',
    short = false,
  }: Props = $props();
  const w = (v: number) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`,
    side = $derived(rows.some((r) => r.side));
</script>

<div class="@container">
  <ul
    aria-label={label}
    class={['mt-0 grid max-w-none list-none pl-0', short ? 'gap-y-3.5' : 'gap-y-5 @lg:gap-y-4']}
  >
    {#each rows as r}
      <li
        class={[
          'row relative my-0 grid max-w-none items-center text-sm',
          short && 'short',
          side && 'side',
          r.brand && 'pl-9',
        ]}
      >
        <span class={['name min-w-0', r.on ? 'font-semibold' : 'font-medium']}>
          {#if r.brand}
            <Brand
              name={r.brand}
              class="absolute top-0 left-0 h-5 w-6 @lg:top-1/2 @lg:-translate-y-1/2"
            />
          {/if}{r.name}{#if r.tag}
            {' '}<span
              class="ml-0.5 inline-block rounded-full bg-secondary px-1.5 text-xs leading-4.5 font-medium whitespace-nowrap"
            >
              {r.tag}
            </span>
          {/if}
        </span>
        <span
          class="bar relative block h-2 overflow-hidden rounded-r-sm bg-track"
          aria-hidden="true"
        >
          {#if r.hi}
            <span
              class={['absolute inset-y-0 left-0 rounded-r-sm opacity-35', FILL[tone]]}
              style={`width:${w(r.hi)}`}
            ></span
            ><span
              class={['absolute inset-y-0 w-0.5 -translate-x-full', FILL[tone]]}
              style={`left:${w(r.value)}`}
            ></span>
          {/if}<span
            class={[
              'absolute inset-y-0 left-0 min-w-0.5 rounded-r-sm transition-[width] duration-300 ease-out',
              FILL[tone],
              r.proof === 'estimate' && 'guess',
            ]}
            style={`width:${w(r.lo ?? r.value)}`}
          ></span>
        </span>
        <span class="value text-right text-base leading-5 font-semibold whitespace-nowrap">
          {r.text}{#if r.range}
            <span class="block text-xs leading-4 font-normal text-muted-foreground">{r.range}</span>
          {/if}
        </span>
        {#if !short && (r.sub || r.more?.length || r.proof || r.extra || r.side)}
          <span class="more grid min-w-0 content-start gap-1 text-muted-foreground">
            {#if r.sub || r.side}
              <span class="flex justify-between gap-x-4">
                <span>{r.sub}</span>{#if r.side}
                  <span class="whitespace-nowrap @lg:hidden">{r.side}</span>
                {/if}
              </span>
            {/if}
            {#each r.more ?? [] as l}
              <span class="flex items-start gap-1.5">
                <Brand name={l.brand} class="mt-0.5 size-4" />{l.text}
              </span>
            {/each}
            {#if r.proof}
              <span class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                <Proof kind={r.proof} />{r.by}
              </span>
            {/if}
            {#if r.extra}<span class="text-xs">{r.extra}</span>{/if}
          </span>
        {/if}
        {#if side}
          <span class="side text-right whitespace-nowrap text-muted-foreground @max-lg:hidden">
            {r.side ?? ''}
          </span>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  /* Narrow: name and figure, the bar right under them, then the small print. Wide: the bar and the figure move next to it. */
  .row {
    grid-template: 'name value' auto 'bar bar' auto 'more more' auto / minmax(0, 1fr) auto;
    gap: 0.375rem 1rem;
  }
  .row.short {
    grid-template: 'name bar value' auto / 5.5rem minmax(0, 1fr) 5rem;
  }
  .name {
    grid-area: name;
  }
  .row:not(.short) .name {
    align-self: start;
  }
  .bar {
    grid-area: bar;
  }
  .value {
    grid-area: value;
  }
  .more {
    grid-area: more;
  }
  span.side {
    grid-area: side;
  }
  @container (width >= 32rem) {
    .row:not(.short) .name {
      align-self: end;
    }
    .row:not(.short) {
      grid-template: 'name bar value' auto 'more bar value' auto / minmax(0, 1.1fr) minmax(
          0,
          1fr
        ) 6.5rem;
      row-gap: 0.125rem;
    }
    .row.side:not(.short) {
      grid-template: 'name bar value side' auto 'more bar value side' auto / minmax(
          0,
          1.1fr
        ) minmax(0, 1fr) 6.5rem 6.5rem;
    }
    .row.short {
      grid-template-columns: 5.5rem minmax(0, 1fr) 6rem;
    }
  }
</style>
