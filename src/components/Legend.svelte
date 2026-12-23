<script>
  import Proof from './Proof.svelte'; import { PROOF } from '../lib/format.mjs';
</script>
<ul aria-label="What the badges mean" class="m-0 flex max-w-none list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-sm text-muted-foreground">{#each Object.entries(PROOF) as [kind, p]}<li class="m-0 flex items-center gap-1.5"><Proof {kind} />{p.short}</li>{/each}</ul>
