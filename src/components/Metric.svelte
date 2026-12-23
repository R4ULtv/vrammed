<script>
  /** One headline figure: label, number, a bar, how far to trust it (`proof`) and a note. `brand`: a logo before the note. `also`: more lines, each { proof?, brand?, note }. `best`: marks the best figure on the list. An estimate gets a ~ and a striped bar. `bar`: { value, max, ghost? }. The ghost is the pale part up to where the figure would be without compression. */
  import Brand from './Brand.svelte'; import Proof from './Proof.svelte';
  let { label, value, unit = '', bar = null, tone = 'speed', note = '', brand = null, proof = null, also = null, best = false } = $props();
  const FILL = { score: 'bg-score', speed: 'bg-speed', memory: 'bg-memory', context: 'bg-context' }, w = v => `width:${Math.min(100, Math.max(0, v / bar.max * 100)).toFixed(1)}%`;
</script>
<span class="grid min-w-0 content-start gap-1.5 text-wrap">
  <span class="flex h-5 items-center gap-1.5 text-sm text-muted-foreground">{label}{#if best}<span class="rounded-full bg-secondary px-1.5 text-xs leading-4.5 font-medium text-foreground" title="The best on your list">Best</span>{/if}</span>
  <span class="flex h-7 items-baseline gap-1 whitespace-nowrap proportional-nums"><span class={value === null ? 'text-base text-muted-foreground' : 'text-2xl leading-7 font-semibold tracking-tight'}>{value === null ? 'No score' : proof === 'estimate' ? `~${value}` : value}</span>{#if value !== null && unit}<span class="text-sm text-muted-foreground">{unit}</span>{/if}</span>
  {#if bar}<span class="relative block h-2 overflow-hidden rounded-r-sm bg-track" aria-hidden="true">
    {#if bar.ghost > bar.value}<span class={['absolute inset-y-0 left-0 rounded-r-sm opacity-35 transition-[width] duration-300 ease-out', FILL[tone]]} style={w(bar.ghost)}></span>{/if}<span class={['absolute inset-y-0 left-0 min-w-0.5 rounded-r-sm transition-[width] duration-300 ease-out', FILL[tone], proof === 'estimate' && 'guess']} style={w(bar.value)}></span>
  </span>{/if}
  <span class={['flex text-xs leading-4 text-muted-foreground', proof === 'calculated' ? 'items-start gap-1' : 'flex-col items-start gap-1']}>{#if proof}<Proof kind={proof} quiet={proof === 'calculated'} />{/if}<span class={brand && 'flex items-start gap-1.5'}>{#if brand}<Brand name={brand} class="h-4 w-4.5" />{/if}{note.replace(/(\d) (?=GB|tok)/g, '$1\u00a0')}</span></span>
  {#each [also].flat().filter(Boolean) as a}<span class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-4 text-muted-foreground">{#if a.proof}<Proof kind={a.proof} />{/if}<span class={a.brand && 'flex items-start gap-1.5'}>{#if a.brand}<Brand name={a.brand} class="h-4 w-4.5" />{/if}{a.note.replace(/(\d) (?=GB|tok)/g, '$1\u00a0')}</span></span>{/each}
</span>
