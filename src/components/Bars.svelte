<script>
  import Brand from './Brand.svelte'; import Proof from './Proof.svelte';
  /** Named bars on one shared scale. rows: { name, brand?, sub?, more?, proof?, by?, value, text, side?, on? }. `more` is a list of { brand, text }. `on` marks the row that is being used, `proof` how far to trust it and `by` what stands behind it. `short`: names of a word or two, so the bars can start sooner. */
  let { rows, label, max = Math.max(...rows.map(r => r.value)), tone = 'speed', short = false } = $props();
  const FILL = { score: 'bg-score', speed: 'bg-speed', memory: 'bg-memory' }, side = $derived(rows.some(r => r.side));
</script>
<ul aria-label={label} class="mt-0 grid max-w-none list-none gap-y-3.5 pl-0">
  {#each rows as r}
    <li class={['my-0 grid max-w-none items-center gap-x-4 gap-y-1.5', short ? 'grid-cols-[5.5rem_minmax(0,1fr)_5rem] sm:grid-cols-[5.5rem_minmax(0,1fr)_6rem]' : 'grid-cols-[minmax(0,1fr)_auto]', short ? '' : side ? 'sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_6rem_6rem]' : 'sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_6rem]']}>
      <span class="flex min-w-0 items-center gap-3 text-sm">{#if r.brand}<Brand name={r.brand} class="h-5 w-6" />{/if}<span class="min-w-0"><span class={['block', r.on ? 'font-semibold' : 'font-medium']}>{r.name}</span>{#if r.sub}<span class="block text-muted-foreground">{r.sub}</span>{/if}{#each r.more ?? [] as l}<span class="mt-0.5 flex items-start gap-1.5 text-muted-foreground"><Brand name={l.brand} class="mt-0.5 size-4" />{l.text}</span>{/each}{#if r.proof}<span class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground"><Proof kind={r.proof} />{r.by}</span>{/if}</span></span>
      <span class={['relative block h-2 overflow-hidden rounded-r-sm bg-track', !short && 'max-sm:order-last max-sm:col-span-2']} aria-hidden="true"><span class={['absolute inset-y-0 left-0 min-w-0.5 rounded-r-sm transition-[width] duration-300 ease-out', FILL[tone], r.proof === 'estimate' && 'guess']} style={`width:${(r.value / max * 100).toFixed(1)}%`}></span></span>
      <span class="text-right font-semibold whitespace-nowrap">{r.text}{#if side && r.side}<span class="block text-sm font-normal text-muted-foreground sm:hidden">{r.side}</span>{/if}</span>
      {#if side}<span class="text-right text-sm whitespace-nowrap text-muted-foreground max-sm:hidden">{r.side ?? ''}</span>{/if}
    </li>
  {/each}
</ul>
