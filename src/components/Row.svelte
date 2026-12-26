<script lang="ts">
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  import engines from '../../data/engines.json';
  import tests from '../../data/quality-tests.json';
  import { ofEngine, ofMachine, ofModel } from '../lib/brands.ts';
  import {
    K,
    SCALE,
    basis,
    between,
    engine,
    inUse,
    keeps,
    kinds,
    lengths,
    otherWay,
    others,
    pct,
    r0,
    range,
    released,
    rough,
    scoreNote,
    scoreProof,
    source,
    speedProof,
    title,
    tok,
    upTo,
    usd,
    vr,
  } from '../lib/format.ts';
  import { GIB, type Runner, kvBits, tally } from '../lib/run.ts';
  import type { Machine, Model, Option, Target } from '../lib/types.ts';
  import Bars from './Bars.svelte';
  import Brand from './Brand.svelte';
  import Kinds from './Kinds.svelte';
  import Lengths from './Lengths.svelte';
  import MemoryBar from './MemoryBar.svelte';
  import Metric from './Metric.svelte';
  import ModelLink from './ModelLink.svelte';

  interface Props {
    x: Model;
    /** The way to run it that is shown. */
    o: Option;
    m: Machine;
    R: Runner;
    want: Target;
    /** The speed a full bar stands for. */
    fastest: number;
    /** Which figures are the best on the list. */
    best?: { smart?: boolean; fast?: boolean; memory?: boolean; context?: boolean };
    /** Shows what the machine costs instead of assuming someone owns it. */
    price?: number | null;
    /** Shows when the model came out, for a list in that order. */
    dated?: boolean;
  }
  let { x, o, m, R, want, fastest, best = {}, price = null, dated = false }: Props = $props();
  const GROUPS: [string, boolean][] = [
    ['Common', true],
    ['Less common', false],
  ];
  let open = $state(false);
  const also = $derived(others(R.quicker(x, m, want, o), R.fuller(x, m, want, o))); // clearly faster engines, or a better version with a part in RAM
  // One line per engine: the way it is shown on the card, else its best one, with its other ways in small print
  const shown = (q: Option) => q.e === o.e && q.draft === o.draft && q.cards === o.cards,
    ways = $derived.by(() => {
      if (!open) return [];
      const all: Option[] = o.f ? R.perEngine(x, m, want) : R.perEngineRam(x, m, want);
      return [...new Set(all.map((q) => q.e))].map((e) => {
        const l = all.filter((q) => q.e === e),
          q = l.find(shown) ?? l[0]!;
        return { q, rest: l.filter((a) => a !== q).slice(0, 3) }; // with four cards there can be a dozen
      });
    }),
    texts = $derived(o.test ? kinds(o.test) : []),
    top = $derived(
      open && o.f
        ? R.options(x, m, want.ctx)
            .list.filter((q) => q.tps >= want.tps)
            .filter((q) => q.e === o.e)
            .reduce<Option | null>((a, q) => (!a || q.kept > a.kept ? q : a), null)
        : null,
    ),
    note = $derived(engines.table[x.id]),
    kv = $derived.by(() => {
      const k = engines.kv[x.id];
      return k && (k.engine ? k.engine === o.e : R.onCard('basalt', x, m)) ? k : null;
    }); // what one engine can do with the context is only said next to that engine
  const slows = $derived(engines.long[x.id]?.find((l) => l.engine === o.e)),
    stream = $derived(o.e === 'basalt' && !m.unified && engines.kv[x.id]?.engine === 'basalt');
  const longer = $derived.by(() => {
    if (!open || !o.f) return [];
    const one = { ...m, count: o.cards };
    return lengths(x.ctx).map((ctx) => {
      const f = R.fit(o.e, x, o.v, one, ctx, o.draft),
        over = f.full > f.cap;
      return {
        ctx,
        kv: f.kv,
        need: f.full,
        over,
        note: !over ? 'fits' : f.no ? 'too big' : 'part in RAM',
      };
    });
  });
  const drafts = $derived(
    /drafting/.test(engine(o)) ||
      ways.some(({ q, rest }) => [q, ...rest].some((a) => /drafting/.test(engine(a)))),
  );
  const one = (q: Option) => !!q.cards && q.cards < (m.count ?? 1),
    // Keep close memory estimates distinguishable when comparing the cards.
    box = (g: number) => (g / GIB).toFixed(g / GIB < 100 ? 1 : 0),
    used = $derived(o.f ? inUse(o.f.need, o.f.cap) : null),
    usual = $derived(used ? between(used[0] / GIB, used[1] / GIB) : ''),
    count = $derived(m.count ?? 1),
    all = $derived(count === 2 ? 'both' : `all ${tally(count)}`),
    needs = $derived(o.v.needs ?? o.test?.needs),
    // Few engines leave room under their speeds, so the notes go there and both columns end about level
    few = $derived(!!o.f && ways.length < 3),
    params = $derived(`${r0(x.params / 1e9)}B parameters`);
</script>

{#snippet tips()}
  <section class="grid gap-2">
    <h4 class="font-semibold">Good to know</h4>
    <ul class="soft grid max-w-prose list-disc gap-1.5 pl-4">
      {#if !o.f}
        <li>
          The busiest experts stay in VRAM and the rest stream from RAM. Plan for
          {[16, 32, 48, 64, 96, 128].find((s) => s >= o.ram / GIB + 4) ?? 192} GB of system RAM or
          more.
        </li>
      {/if}
      {#if drafts}
        <li>
          Drafting means a small helper guesses ahead. It is faster, and the text stays the same.
        </li>
      {/if}
      {#if slows}
        <li>
          It slows down as the context fills:
          {slows.rows
            .map(([n, v]) =>
              n === 'Short chat' ? `~${rough(v)} tok/s in a short chat` : `~${rough(v)} at ${n}`,
            )
            .join(', ')}. {slows.how} (<a href={slows.url}>source</a>).{slows.note
            ? ` ${slows.note}`
            : ''}
        </li>
      {/if}
      {#if o.f && note}<li>{note.text}</li>{/if}
      {#if o.f && kv}
        <li>{kv.text} <a href={kv.url}>Source</a></li>
      {/if}
      <li>
        All speeds are for one user and a short prompt. Drivers, power limits and the text itself
        move them, so read each one as a range.
      </li>
    </ul>
  </section>
{/snippet}

<li>
  <Collapsible.Root
    bind:open
    class="@container overflow-hidden rounded-xl bg-card shadow-xs ring-1 ring-foreground/10 transition-shadow hover:ring-foreground/25"
  >
    <div
      class="relative isolate grid grid-cols-2 gap-x-5 gap-y-4 p-4 transition-colors has-[button:hover]:bg-muted/40 @lg:grid-cols-4 @3xl:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] @3xl:gap-x-4"
    >
      <div class="col-span-full flex gap-3 @3xl:col-span-1">
        <Brand name={ofModel(x)} alt={x.maker} />
        <div class="grid min-w-0 content-start gap-1.5">
          <h3><ModelLink {x} /></h3>
          {#if dated}
            <span class="text-sm text-balance text-muted-foreground">Released {released(x)}</span>
          {/if}
          <span class="text-sm">
            {#if price}
              <span class="mb-1 flex items-start gap-1.5 font-medium">
                <Brand name={ofMachine(m)} class="h-5 w-4.5" />{m.label}
              </span>
            {/if}<span class="flex items-start gap-1.5">
              <Brand name={ofEngine(o.e)} class="mt-px size-4.5" />{engine(o)}
            </span><span class="block text-muted-foreground">
              {o.v.q}{#if one(o)}
                , <span class="whitespace-nowrap">on {o.cards} of {m.count}</span>
              {/if}
            </span>{#if also.length}
              <span class="mt-1 grid gap-0.5 text-muted-foreground">
                {#each also as l}
                  <span class="flex items-start gap-1.5">
                    <Brand name={ofEngine(l.q.e)} class="mt-0.5 h-4 w-4.5" /><span>
                      {o.f ? l.text : l.text.replace(', part in RAM', '')}
                    </span>
                  </span>
                {/each}
              </span>
            {/if}
          </span>
          <!-- Stretch the disclosure over the summary, keeping the model link above it. -->
          <Collapsible.Trigger
            class="-my-1 inline-flex min-h-8 w-fit cursor-pointer items-center gap-1 rounded-sm text-sm font-medium after:absolute after:inset-0 after:z-1 hover:underline hover:underline-offset-4"
          >
            {open ? 'Hide details' : 'Run details'}<span class="sr-only">for {title(x)}</span>
            <ChevronDown
              class={['size-4 transition-transform', open && 'rotate-180']}
              aria-hidden="true"
            />
          </Collapsible.Trigger>
        </div>
      </div>
      <Metric
        label="Intelligence"
        best={best.smart}
        tone="score"
        value={o.score == null ? null : r0(o.score)}
        bar={o.score == null ? null : { value: o.score, ghost: x.score?.value, max: SCALE }}
        proof={o.score == null ? null : scoreProof(o.loss)}
        note={scoreNote(x, o)}
      />
      <Metric
        label="Speed"
        best={best.fast}
        value={rough(o.tps)}
        approx
        unit="tok/s"
        bar={{ value: o.tps, lo: o.lo, hi: o.hi, max: fastest }}
        range={range(o) && `usually ${range(o)}`}
        proof={speedProof(o)}
        note={basis(o)}
      />
      {#if price}
        <Metric
          label="Price"
          value={usd(price)}
          note={
            m.unified
              ? count > 1
                ? `${all} computers`
                : 'whole computer'
              : count > 1
                ? `${all} cards`
                : 'card only'
          }
        />
      {:else if o.f}
        <Metric
          label={m.unified ? 'Memory' : 'VRAM'}
          best={best.memory}
          tone="memory"
          value={box(o.f.need)}
          approx
          unit="GB"
          bar={{ value: o.f.need, hi: used?.[1], max: o.f.cap }}
          range={usual && `usually ${usual}`}
          proof="calculated"
          note={`of ${vr(o.f.cap)} usable`}
        />
      {:else}
        <Metric
          label="System RAM"
          tone="memory"
          value={o.ram > 2 ? box(o.ram) : 'Some'}
          approx={o.ram > 2}
          unit={o.ram > 2 ? 'GB' : ''}
          bar={o.ram > 2 ? { value: o.ram, max: (m.ram ?? 0) * GIB } : null}
          proof={o.ram > 2 ? 'calculated' : null}
          note={o.ram > 2 ? `of your ${m.ram} GB` : 'on top of VRAM'}
        />
      {/if}
      {#if o.f}
        <Metric
          label="Context"
          best={best.context}
          tone="context"
          value={upTo(o.f.room, x.ctx)}
          approx={o.f.room < x.ctx}
          bar={{ value: o.f.room, max: x.ctx }}
          proof="calculated"
          note={
            o.f.room >= x.ctx
              ? 'its maximum'
              : `its limit is ${K(x.ctx)}${stream ? ', rest from RAM' : ''}`
          }
        />
      {:else}
        <Metric label="Context" value={K(x.ctx)} note="model limit, not tested here" />
      {/if}
    </div>
    <Collapsible.Content
      class="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down"
    >
      <div class="grid gap-7 border-t px-4 py-5 *:min-w-0">
        <div class="grid max-w-prose gap-2">
          <p>
            {x.why} {x.why.includes(params) ? 'Up' : `${params}, up`} to {K(x.ctx)} of context.{#if
              x.score?.older
            }
              {' '}Its score is from the previous version of the index, {x.score.version}.
            {/if}{#if o.loss.basis === 'tested'}
              {' '}Its compressed versions were <a href={tests.page}>tested on coding tasks</a>.
            {/if}
          </p>
          {#if needs}
            <p><b class="font-semibold">What it takes:</b> {needs}</p>
          {/if}
        </div>
        <div class="grid gap-x-10 gap-y-8 *:min-w-0 @3xl:grid-cols-2">
          <div class="grid content-start gap-8 *:min-w-0">
            <section class="grid content-start gap-4">
              <h4 class="font-semibold">Speed on each engine</h4>
              <p class="soft -mt-2 max-w-prose">
                {#if range(o)}Expect {range(o)} tok/s on {engine(o)}.{' '}{/if}{#if
                  o.test && texts.length > 1
                }
                  It depends on the text. {o.test.by ?? `${o.name}'s own test`} got (<a
                    href={o.test.url}
                  >
                    source
                  </a>):
                {:else if source(o)}
                  Measured by {o.test?.by ?? 'one person'}{texts[0]
                    ? `, on ${texts[0][0].toLowerCase()}`
                    : ''}
                  (<a href={source(o)}>source</a>).
                {/if}
              </p>
              {#if o.test && texts.length > 1}<Kinds test={o.test} />{/if}
              {#each GROUPS as [name, common]}
                {const some = $derived(
                  ways.filter(({ q }) => !!engines.engines[q.e].common === common),
                )}
                {#if some.length}
                  <div class="grid gap-3">
                    <p class="text-sm font-medium text-muted-foreground">{name}</p>
                    <Bars
                      label={`Speed of ${x.name} on ${name.toLowerCase()} engines`}
                      max={Math.max(...ways.map(({ q }) => q.hi))}
                      rows={some.map(({ q, rest }) => ({
                        brand: ofEngine(q.e),
                        name: `${engine(q)}${one(q) ? `, on ${tally(q.cards)}` : ''}`,
                        tag: shown(q) ? 'Shown above' : '',
                        sub: `${q.v.q}, ${keeps(q)}`,
                        proof: speedProof(q),
                        by: basis(q),
                        extra: rest.map((a) => otherWay(a, q)).join('. '),
                        value: q.tps,
                        lo: q.lo,
                        hi: q.hi,
                        range: range(q),
                        text: tok(q),
                        on: shown(q),
                      }))}
                    />
                  </div>
                {/if}
              {/each}
              {#if top && top.kept > o.kept + 0.01}
                <p class="soft max-w-prose">
                  Best quality that fits: {top.v.q} keeps {pct(top.kept)} and runs at {tok(top)} on
                  {engine(top)}.
                </p>
              {/if}
            </section>
            {#if few}{@render tips()}{/if}
          </div>
          <div class="grid content-start gap-8 *:min-w-0">
            {#if o.f}
              <section class="grid content-start gap-4">
                <h4 class="font-semibold">{m.unified ? 'Memory' : 'VRAM'} it takes</h4>
                <MemoryBar f={o.f} shared={!!m.unified} table={!!note} />
                <p class="mt-2 text-sm font-medium text-muted-foreground">With a longer context</p>
                <Lengths
                  rows={longer}
                  cap={o.f.cap}
                  has={price ? 'what it has' : 'what you have'}
                  label={`Memory for ${x.name} at each context length`}
                />
                <p class="soft max-w-prose">{engine(o)}, {o.v.q}, context in {kvBits(o.e)}-bit.</p>
              </section>
            {/if}
            {#if !few}{@render tips()}{/if}
          </div>
        </div>
      </div>
    </Collapsible.Content>
  </Collapsible.Root>
</li>
