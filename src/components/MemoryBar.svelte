<script lang="ts">
  import { about } from '../lib/format.ts';
  import type { Fit } from '../lib/types.ts';

  interface Props {
    f: Fit;
    /** The memory is shared with the rest of the computer. */
    shared?: boolean;
    /** What stays outside is a lookup table. */
    table?: boolean;
  }
  let { f, shared = false, table = false }: Props = $props();
  type Part = keyof typeof FILL;
  const FILL = { w: 'fill-weights', c: 'fill-context', f: 'fill-transparent' },
    DOT = {
      w: 'bg-weights',
      c: 'bg-context',
      f: 'bg-border',
      r: 'border-2 border-muted-foreground',
    };
  const parts = $derived.by(() => {
    const kv = Math.max(0, f.kv - (f.kvOut ?? 0));
    let x = 0;
    const all: [Part, number, string][] = [
      ['w', f.need - kv, 'model'],
      ['c', kv, 'context'],
      ['f', f.cap - f.need, 'free'],
    ];
    return all
      .filter((a) => a[1] > 0.05)
      .map(([c, v, t]) => {
        const o = { c, v, t, x, w: (v / f.cap) * 100 };
        x += o.w;
        return o;
      });
  });
  const notes = $derived.by(() => {
    const l: [keyof typeof DOT, string][] = parts.map((p) => [p.c, `${about(p.v)} ${p.t}`]);
    if (f.out > 1)
      l.push([
        'r',
        `${about(f.out)} ${table ? 'lookup table' : 'word table and image parts'} ${shared ? 'on the SSD' : table ? 'outside VRAM, in RAM or on the SSD' : 'in RAM'}`,
      ]);
    if (f.kvOut) l.push(['r', `${about(f.kvOut)} of context in RAM`]);
    return l;
  });
</script>

<div>
  <svg
    viewBox="0 0 100 4"
    preserveAspectRatio="none"
    aria-hidden="true"
    class="block h-2.5 w-full rounded-full bg-muted"
  >
    {#each parts as p}<rect class={FILL[p.c]} x={p.x} y="0" width={p.w} height="4" />{/each}
  </svg>
  <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
    {#each notes as [c, t]}
      <li class="flex items-center gap-1.5">
        <span class={['size-2.5 rounded-xs', DOT[c]]}></span>{t}
      </li>
    {/each}
  </ul>
</div>
