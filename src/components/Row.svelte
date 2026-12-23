<script>
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js'; import { Badge } from '$lib/components/ui/badge/index.js';
  import Bars from './Bars.svelte'; import Brand from './Brand.svelte'; import Kinds from './Kinds.svelte'; import Lengths from './Lengths.svelte'; import MemoryBar from './MemoryBar.svelte'; import Metric from './Metric.svelte'; import Proof from './Proof.svelte'; import engines from '../../data/engines.json';
  import { GIB, kvBits } from '../lib/run.mjs'; import { ofEngine, ofMachine, ofModel } from '../lib/brands.mjs'; import { K, SCALE, basis, engine, keeps, kinds, lengths, num, others, pct, r0, range, preview, scoreNote, scoreProof, source, speedProof, title, tok, upTo, usd, vr } from '../lib/format.mjs';
  /** x: model, o: chosen option, m: machine, R: finder, fastest: the speed a full bar stands for. `price` shows what the card costs instead of assuming someone owns it. */
  let { x, o, m, R, want, fastest, tags = [], price = null } = $props();
  let open = $state(false);
  const also = $derived(others(R.quicker(x, m, want, o), R.fuller(x, m, want, o))); // clearly faster engines, or a better version with a part in RAM
  const each = $derived(open && o.f ? R.perEngine(x, m, want) : []), top = $derived(open && o.f ? R.options(x, m, want.ctx).list.filter(q => q.tps >= want.tps).filter(q => q.e === o.e).reduce((a, q) => !a || q.kept > a.kept ? q : a, null) : null), note = $derived(engines.table[x.id]), kv = $derived.by(() => { const k = engines.kv[x.id]; return k && (k.engine ? k.engine === o.e : R.onCard('basalt', m)) ? k : null; }); // what one engine can do with the context is only said next to that engine
  const slows = $derived(engines.long[x.id]?.find(l => l.engine === o.e)), stream = $derived(o.e === 'basalt' && !m.unified && engines.kv[x.id]?.engine === 'basalt');
  const longer = $derived(open && o.f ? lengths(x.ctx).map(ctx => { const f = R.fit(o.e, x, o.v, { ...m, count: o.cards }, ctx, o.draft), over = f.full > f.cap; return { ctx, kv: f.kv, need: f.full, over, note: !over ? 'fits' : f.no ? 'too big' : 'part in RAM' }; }) : []);
  const one = q => q.cards < (m.count ?? 1), box = g => vr(g).replace(' GB', ''), params = $derived(`${r0(x.params / 1e9)}B parameters`);
</script>
<li>
  <Collapsible.Root bind:open class="@container overflow-hidden rounded-xl bg-card shadow-xs ring-1 ring-foreground/10 transition-shadow hover:ring-foreground/25">
    <Collapsible.Trigger class="relative grid w-full cursor-pointer grid-cols-2 gap-x-5 gap-y-4 p-4 text-left transition-colors hover:bg-muted/40 focus-visible:-outline-offset-2 @lg:grid-cols-4 @3xl:grid-cols-[minmax(0,1.85fr)_repeat(4,minmax(0,1fr))] @3xl:pr-12">
      <span class="col-span-full flex gap-3 pr-8 @3xl:col-span-1 @3xl:pr-0"><Brand name={ofModel(x)} alt={x.maker} /><span class="grid min-w-0 content-start gap-1">
        <span class="text-lg leading-6 font-semibold tracking-tight">{title(x)}</span>
        <span class="text-sm">{#if price}<span class="flex items-start gap-1.5 font-medium"><Brand name={ofMachine(m)} class="h-5 w-4.5" />{m.label}</span>{/if}<span class="flex items-center gap-1.5"><Brand name={ofEngine(o.e)} class="size-4.5" /><span>{engine(o)}{one(o) ? ', on 1 of 2' : ''}</span></span><span class="block text-muted-foreground">{o.v.q}</span>{#if also.length}<span class="mt-1 grid gap-0.5 text-muted-foreground">{#each also as l}<span class="flex items-start gap-1.5"><Brand name={ofEngine(l.q.e)} class="mt-0.5 h-4 w-4.5" /><span>{o.f ? l.text : l.text.replace(', part in RAM', '')}</span></span>{/each}</span>{/if}</span>
        {#if tags.length || preview(x)}<span class="mt-0.5 flex flex-wrap gap-1.5">{#if preview(x)}<Badge variant="outline">Preview</Badge>{/if}{#each tags as t}<Badge variant="secondary">{t}</Badge>{/each}</span>{/if}
      </span></span>
      <Metric label="Intelligence" tone="score" value={o.score == null ? null : r0(o.score)} bar={o.score == null ? null : { value: o.score, ghost: x.score.value, max: SCALE }} proof={o.score == null ? null : scoreProof(o.loss)} note={scoreNote(x, o)} />
      <Metric label="Speed" value={num(o.tps)} unit="tok/s" bar={{ value: o.tps, max: fastest }} proof={speedProof(o)} note={basis(o)} />
      {#if price}<Metric label="Price" value={usd(price)} note={m.unified ? m.count > 1 ? 'both computers' : 'whole computer' : m.count > 1 ? 'both cards' : 'card only'} />
      {:else if o.f}<Metric label={m.unified ? 'Memory' : 'VRAM'} tone="memory" value={box(o.f.need)} unit="GB" bar={{ value: o.f.need, max: o.f.cap }} proof="calculated" note={`of ${vr(o.f.cap)}`} />
      {:else}<Metric label="System RAM" tone="memory" value={o.ram > 2 ? box(o.ram) : 'Some'} unit={o.ram > 2 ? 'GB' : ''} bar={o.ram > 2 ? { value: o.ram, max: m.ram * GIB } : null} proof={o.ram > 2 ? 'calculated' : null} note={o.ram > 2 ? `of ${m.ram} GB, plus VRAM` : 'on top of VRAM'} />{/if}
      {#if o.f}<Metric label="Context" tone="context" value={upTo(o.f.room, x.ctx)} bar={{ value: o.f.room, max: x.ctx }} proof="calculated" note={o.f.room >= x.ctx ? 'its full length' : `of ${K(x.ctx)}${stream ? ', rest from RAM' : ''}`} />
      {:else}<Metric label="Context" value={K(x.ctx)} note="the model's limit" />{/if}
      <ChevronDown class={['absolute top-5 right-4 size-4 text-muted-foreground transition-transform', open && 'rotate-180']} aria-hidden="true" />
    </Collapsible.Trigger>
    <Collapsible.Content class="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
      <div class="grid gap-6 border-t px-4 py-5 *:min-w-0">
        <p class="max-w-prose">{x.why} {x.why.includes(params) ? 'Up' : `${params}, up`} to {K(x.ctx)} of context.{#if x.score?.older} Its score is from the previous version of the index, {x.score.version}.{/if} <a href={`/models/${x.id}/`}>All about {x.name}</a></p>
        {#if o.v.needs ?? o.test?.needs}<p class="max-w-prose"><b class="font-semibold">What it takes:</b> {o.v.needs ?? o.test.needs}</p>{/if}
        <section class="grid gap-3"><h4 class="font-semibold">Speed for one user</h4>
          <p class="soft max-w-prose"><Proof kind={speedProof(o)} /> {#if r0(o.lo) === r0(o.hi)}One person's result.{:else}Expect {range(o)} tok/s.{/if}{#if o.test && kinds(o.test).length}{' '}It depends on the text. {o.test.by ?? `${o.name}'s own test`} got (<a href={o.test.url}>source</a>):{:else if source(o)}{' '}Measured by {o.test?.by ?? 'one person'} (<a href={source(o)}>source</a>).{/if}</p>
          {#if o.test && kinds(o.test).length}<Kinds test={o.test} />{/if}
          {#if slows}<p class="soft max-w-prose">It slows down as the context fills: {slows.rows.map(([n, v]) => n === 'Short chat' ? `${v} tok/s in a short chat` : `${v} at ${n}`).join(', ')}. {slows.how} (<a href={slows.url}>source</a>).{slows.note ? ` ${slows.note}` : ''}</p>{/if}
        </section>
        {#if o.f}
          <section class="grid gap-3"><h4 class="font-semibold">Where it sits in {m.unified ? 'memory' : 'VRAM'}</h4><MemoryBar f={o.f} shared={m.unified} table={!!note} />
            {#if note}<p class="soft max-w-prose">{note.text}</p>{/if}{#if kv}<p class="soft max-w-prose">{kv.text} <a href={kv.url}>Source</a></p>{/if}</section>
          <section class="grid gap-3"><h4 class="font-semibold">Longer context on {price ? 'this machine' : 'your machine'}</h4><Lengths rows={longer} cap={o.f.cap} label={`Memory for ${x.name} at each context length`} /><p class="soft max-w-prose">{engine(o)}, {o.v.q}, context in {kvBits(o.e)}-bit.</p></section>
          <section class="grid gap-3"><h4 class="font-semibold">Every engine on {price ? 'this machine' : 'your machine'}</h4>
            {#each [['Common', true], ['Less common', false]] as [name, common]}{@const some = each.filter(q => !!engines.engines[q.e].common === common)}{#if some.length}<p class="text-sm text-muted-foreground not-first:mt-3">{name}</p>
            <Bars label={`Speed of ${x.name} on ${name.toLowerCase()} engines`} max={Math.max(...each.map(q => q.tps))} rows={some.map(q => ({ brand: ofEngine(q.e), name: `${engine(q)}${one(q) ? ', on one' : ''}`, sub: `${q.v.q}, ${keeps(q)}`, proof: speedProof(q), by: basis(q), value: q.tps, text: tok(q), on: q.e === o.e && q.draft === o.draft && q.cards === o.cards }))} />{/if}{/each}
            {#if top && top.kept > o.kept + 0.01}<p class="soft max-w-prose">Best quality that fits: {top.v.q} keeps {pct(top.kept)} and runs at {tok(top)} on {engine(top)}.</p>{/if}</section>
        {:else}<p class="soft max-w-prose">The busiest experts stay in VRAM and the rest stream from RAM. Plan for {[16, 32, 48, 64, 96, 128].find(s => s >= o.ram / GIB + 4) ?? 192} GB of system RAM or more.</p>{/if}
      </div>
    </Collapsible.Content>
  </Collapsible.Root>
</li>
