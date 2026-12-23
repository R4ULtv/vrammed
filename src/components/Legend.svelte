<script lang="ts">
  import { PROOF } from '../lib/format.ts';
  import type { ProofKind } from '../lib/types.ts';
  import Proof from './Proof.svelte';

  const BADGES = Object.entries(PROOF) as [ProofKind, (typeof PROOF)[ProofKind]][];
  /** `more`: ends with a link to the explanation. */
  let { more = false }: { more?: boolean } = $props();
</script>

<ul
  aria-label="What the badges mean"
  class="m-0 flex max-w-none list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-sm text-muted-foreground"
>
  {#each BADGES as [kind, p]}
    <li class="m-0 flex items-center gap-1.5"><Proof {kind} />{p.short}</li>
  {/each}
  <li class="m-0 flex items-center gap-1.5">
    <span class="relative block h-2 w-10 overflow-hidden rounded-r-sm bg-track" aria-hidden="true">
      <span class="absolute inset-y-0 left-0 w-4/5 rounded-r-sm bg-speed opacity-35"></span
      ><span class="absolute inset-y-0 left-0 w-2/5 rounded-r-sm bg-speed"></span
      ><span class="absolute inset-y-0 left-3/5 w-0.5 -translate-x-full bg-speed"></span>
    </span>pale: where most people land
  </li>
  {#if more}
    <li class="m-0"><a href="/how-it-works/#reading">How to read this</a></li>
  {/if}
</ul>
