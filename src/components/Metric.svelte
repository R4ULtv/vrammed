<script lang="ts">
  import { rankNames } from '../lib/ranking.ts';
  import type { ProofKind } from '../lib/types.ts';
  import Brand from './Brand.svelte';
  import Proof from './Proof.svelte';
  import RankIcon from './RankIcon.svelte';

  const FILL = { score: 'bg-score', speed: 'bg-speed', memory: 'bg-memory', context: 'bg-context' };
  const BADGES = {
    score: ['smart', 'bg-score/12 text-score dark:bg-score/20 dark:text-violet-300'],
    speed: ['fast', 'bg-speed/12 text-orange-800 dark:bg-speed/20 dark:text-orange-300'],
    memory: ['memory', 'bg-memory/12 text-foreground dark:bg-memory/20'],
    context: ['context', 'bg-context/12 text-sky-800 dark:bg-context/20 dark:text-sky-300'],
  } as const;
  interface Line {
    note: string;
    proof?: ProofKind;
    brand?: string;
  }
  interface Bar {
    value: number;
    max: number;
    /** With both the bar is solid up to the low end and pale up to the high end, with a line at the value. */
    lo?: number;
    hi?: number;
    /** Where the figure would be without compression: the bar is pale up to there. */
    ghost?: number;
  }
  interface Props {
    label: string;
    /** Null when the model has no score. */
    value: string | number | null;
    unit?: string;
    bar?: Bar | null;
    tone?: keyof typeof FILL;
    note?: string;
    /** A logo before the note. */
    brand?: string | null;
    /** How far to trust it. An estimate gets a striped bar. */
    proof?: ProofKind | null;
    /** More lines under the note. */
    also?: Line | Line[] | null;
    /** Marks the best figure on the list. */
    best?: boolean;
    /** Puts a ~ in front. */
    approx?: boolean;
    /** The line that says where most people land. */
    range?: string;
  }
  /** One headline figure: label, number, a bar, how far to trust it and a note. */
  let {
    label,
    value,
    unit = '',
    bar = null,
    tone = 'speed',
    note = '',
    brand = null,
    proof = null,
    also = null,
    best = false,
    approx = proof === 'estimate',
    range = '',
  }: Props = $props();
  const at = (v: number, max: number) =>
      `${Math.min(100, Math.max(0, (v / max) * 100)).toFixed(1)}%`,
    quiet = $derived(proof === 'calculated'),
    pale = $derived(bar?.hi ?? bar?.ghost ?? 0),
    lines = $derived([also ?? []].flat());
</script>

<span class="@container/metric grid min-w-0 content-start gap-1.5 text-wrap">
  {#if best}
    {const [rank, look] = $derived(BADGES[tone])}
    <span
      class={[
        'inline-flex min-h-5 w-fit items-center gap-1 rounded-md px-1.5 text-xs font-semibold @[7.5rem]/metric:text-[0.8125rem]',
        look,
      ]}
    >
      <span class="sr-only">{label},</span>
      <RankIcon {rank} badge />
      {tone === 'memory' && label === 'Memory' ? 'Least memory' : rankNames[rank]}
    </span>
  {:else}
    <span class="min-h-5 text-sm text-muted-foreground">{label}</span>
  {/if}
  <span class="flex min-h-7 flex-wrap items-baseline gap-x-1 proportional-nums">
    <span
      class={
        value === null
          ? 'text-base text-muted-foreground'
          : unit && String(value).length > 5
            ? 'text-[clamp(1.125rem,17cqi,1.5rem)] leading-7 font-semibold tracking-tight'
            : 'text-2xl leading-7 font-semibold tracking-tight'
      }
    >
      {value === null ? 'No score' : approx ? `~${value}` : value}
    </span>{#if value !== null && unit}
      <span class="text-sm text-muted-foreground">{unit}</span>
    {/if}
  </span>
  {#if bar}
    <span class="relative block h-2 overflow-hidden rounded-r-sm bg-track" aria-hidden="true">
      {#if pale > bar.value}
        <span
          class={[
            'absolute inset-y-0 left-0 rounded-r-sm opacity-35 transition-[width] duration-300 ease-out',
            FILL[tone],
          ]}
          style={`width:${at(pale, bar.max)}`}
        ></span>
      {/if}<span
        class={[
          'absolute inset-y-0 left-0 min-w-0.5 rounded-r-sm transition-[width] duration-300 ease-out',
          FILL[tone],
          proof === 'estimate' && 'guess',
        ]}
        style={`width:${at(bar.lo ?? bar.value, bar.max)}`}
      ></span>{#if bar.lo}
        <span
          class={[
            'absolute inset-y-0 w-0.5 -translate-x-full transition-[left] duration-300 ease-out',
            FILL[tone],
          ]}
          style={`left:${at(bar.value, bar.max)}`}
        ></span>
      {/if}
    </span>
  {/if}
  <!-- The badge always comes first, so it sits at the same height in every column -->
  {#if proof && !quiet}<Proof kind={proof} />{/if}
  {#if range && !quiet}<span class="text-xs leading-4">{range}</span>{/if}
  <span
    class={[
      'flex items-start text-xs leading-4 text-muted-foreground',
      quiet ? 'gap-1 py-0.5' : 'gap-1.5',
    ]}
  >
    {#if quiet}<Proof kind="calculated" quiet />{/if}{#if brand}
      <Brand name={brand} class="h-4 w-4.5" />
    {/if}<span>{note.replace(/(\d) (?=GB|tok)/g, '$1\u00a0')}</span>
  </span>
  {#if range && quiet}<span class="text-xs leading-4">{range}</span>{/if}
  {#each lines as a}
    <span
      class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-4 text-muted-foreground"
    >
      {#if a.proof}<Proof kind={a.proof} />{/if}<span
        class={a.brand ? 'flex items-start gap-1.5' : undefined}
      >
        {#if a.brand}<Brand name={a.brand} class="h-4 w-4.5" />{/if}{a.note.replace(
          /(\d) (?=GB|tok)/g,
          '$1\u00a0',
        )}
      </span>
    </span>
  {/each}
</span>
