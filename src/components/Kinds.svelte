<script lang="ts">
  import { kinds } from '../lib/format.ts';
  import type { Published } from '../lib/types.ts';

  /** Published speed for each kind of text, as a row of figures. */
  let { test }: { test: Published } = $props();
</script>

<dl class="flex flex-wrap gap-x-8 gap-y-3">
  {#each kinds(test) as [name, v]}
    <div>
      <dt class="text-sm text-muted-foreground">{name}</dt>
      <dd class="text-xl font-semibold tracking-tight proportional-nums">
        {v} <span class="text-sm font-normal tracking-normal text-muted-foreground">tok/s</span>
      </dd>
    </div>
  {/each}
</dl>
