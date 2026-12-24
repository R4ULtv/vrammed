<script lang="ts">
  import { PROOF } from '../lib/format.ts';
  import type { ProofKind } from '../lib/types.ts';
  import Proof from './Proof.svelte';

  const BADGES = Object.entries(PROOF) as [ProofKind, (typeof PROOF)[ProofKind]][];
  /** `more`: ends with a link to the explanation. */
  let { more = false }: { more?: boolean } = $props();
</script>

<div class="@container">
  <ul
    aria-label="What the badges mean"
    class="m-0 grid max-w-none list-none grid-cols-[auto_auto] justify-between gap-x-1 gap-y-1.5 p-0 text-xs text-muted-foreground @sm:justify-start @sm:gap-x-4 @sm:text-sm @3xl:flex @3xl:flex-wrap"
  >
    {#each BADGES as [kind, p]}
      <li class="m-0 flex items-center gap-1.5"><Proof {kind} />{p.short}</li>
    {/each}
    {#if more}
      <li class="m-0"><a href="/how-it-works/#reading">How to read this</a></li>
    {/if}
  </ul>
</div>
