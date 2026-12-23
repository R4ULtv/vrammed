<script lang="ts" module>
  /** Memory with one context length, in GB. */
  export interface LengthRow {
    ctx: number;
    /** The context's share of `need`. */
    kv: number;
    need: number;
    note: string;
    over?: boolean;
  }
</script>

<script lang="ts">
  import { K, about, vr } from '../lib/format.ts';

  interface Props {
    rows: LengthRow[];
    label: string;
    cap?: number | null;
    has?: string;
  }
  /** Memory at each context length: the model, the context on top, and the line where the card ends. */
  let { rows, cap = null, has = 'what you have', label }: Props = $props();
  const max = $derived(Math.max(cap ?? 0, ...rows.map((r) => r.need))),
    at = (v: number) => `${((v / max) * 100).toFixed(2)}%`;
</script>

<div class="@container grid gap-3">
  <ul
    class="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-muted-foreground"
    aria-hidden="true"
  >
    <li class="m-0 flex items-center gap-1.5">
      <span class="size-2.5 rounded-xs bg-weights"></span>model
    </li>
    <li class="m-0 flex items-center gap-1.5">
      <span class="size-2.5 rounded-xs bg-context"></span>context
    </li>
    {#if cap}
      <li class="m-0 flex items-center gap-1.5">
        <span class="h-3.5 w-0.5 bg-foreground"></span>{has}, {vr(cap)}
      </li>
    {/if}
  </ul>
  <ul aria-label={label} class="m-0 grid max-w-none list-none gap-y-3 p-0">
    {#each rows as r (r.ctx)}
      <li
        class="m-0 grid max-w-none grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 @sm:grid-cols-[2.75rem_minmax(0,1fr)_3.75rem_5.25rem] @lg:grid-cols-[3rem_minmax(0,1fr)_4.5rem_6.5rem]"
      >
        <span class="font-semibold">{K(r.ctx)}</span>
        <span class="relative block h-3 @max-sm:order-last @max-sm:col-span-3" aria-hidden="true">
          <span
            class={[
              'absolute inset-0 overflow-hidden rounded-r-sm bg-track',
              r.over && 'opacity-55',
            ]}
          >
            <span
              class="absolute inset-y-0 left-0 bg-weights"
              style={`width:${at(r.need - r.kv)}`}
            ></span
            ><span
              class="absolute inset-y-0 min-w-0.5 rounded-r-sm border-l-2 border-card bg-context"
              style={`left:${at(r.need - r.kv)};width:${at(r.kv)}`}
            ></span>
          </span>
          {#if cap}
            <span
              class="absolute -inset-y-1 w-0.5 -translate-x-full bg-foreground"
              style={`left:${at(cap)}`}
            ></span>
          {/if}
        </span>
        <span class="text-right font-semibold whitespace-nowrap @max-sm:order-2">
          {about(r.need)}
        </span>
        <span
          class={[
            'text-sm whitespace-nowrap @max-sm:order-1',
            r.over ? 'text-foreground' : 'text-muted-foreground',
          ]}
        >
          {r.note}
        </span>
      </li>
    {/each}
  </ul>
</div>
