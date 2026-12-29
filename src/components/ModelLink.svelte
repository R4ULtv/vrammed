<script lang="ts">
  import { Badge } from '$lib/components/ui/badge/index.js';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';

  import { preview, title } from '../lib/format.ts';
  import type { Model } from '../lib/types.ts';

  /** Only the catalogue has a single destination for the whole card. */
  let { x, wholeCard = false }: { x: Model; wholeCard?: boolean } = $props();
</script>

<a
  href={`/models/${x.id}/`}
  class={[
    'group/model -my-1 flex w-fit flex-wrap items-center gap-x-1.5 gap-y-1 rounded-sm py-1 text-lg leading-6 font-semibold tracking-tight no-underline',
    wholeCard ? 'after:absolute after:inset-0 after:z-1 after:rounded-xl' : 'relative z-10',
  ]}
>
  <span
    class="inline-flex items-center gap-1.5 underline decoration-foreground/25 underline-offset-4 group-hover/model:decoration-brand"
  >
    {title(x)}
    <ArrowRight
      class="size-4 shrink-0 text-muted-foreground transition-transform group-hover/model:translate-x-0.5 group-hover/model:text-foreground"
      aria-hidden="true"
    />
  </span>
  {#if preview(x)}
    <Badge variant="outline" class="px-1.5 tracking-normal">Preview</Badge>
  {/if}
  {#if x.supersededBy}
    <Badge variant="outline" class="px-1.5 tracking-normal">Superseded</Badge>
  {/if}
</a>
