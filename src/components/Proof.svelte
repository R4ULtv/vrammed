<script lang="ts" module>
  import BadgeCheck from '@lucide/svelte/icons/badge-check';
  import Calculator from '@lucide/svelte/icons/calculator';
  import EqualApproximately from '@lucide/svelte/icons/equal-approximately';
  import FlaskConical from '@lucide/svelte/icons/flask-conical';

  import type { ProofKind } from '../lib/types.ts';

  // Solid, outlined, plain, dotted: the shape says how firm a figure is, so nothing hangs on colour
  const LOOK: Record<ProofKind, [icon: typeof BadgeCheck, look: string]> = {
    verified: [BadgeCheck, 'border-transparent bg-foreground text-background'],
    published: [FlaskConical, 'border-foreground/30 text-foreground'],
    calculated: [Calculator, 'border-transparent text-muted-foreground'],
    estimate: [EqualApproximately, 'border-dashed border-foreground/40 text-muted-foreground'],
  };
</script>

<script lang="ts">
  import { PROOF } from '../lib/format.ts';

  /** How far to trust a figure, as an icon and a word. `quiet`: the icon alone, for figures that need no judging; the word stays for screen readers. */
  let { kind, quiet = false }: { kind: ProofKind; quiet?: boolean } = $props();
  const [Icon, look] = $derived(LOOK[kind]);
</script>

{#if quiet}
  <span
    title={`${PROOF[kind].name}. ${PROOF[kind].long}`}
    class="inline-flex h-4 shrink-0 items-center"
  >
    <Icon class="size-3.5" aria-hidden="true" /><span class="sr-only">{PROOF[kind].name}:</span>
  </span>
{:else}
  <span
    title={PROOF[kind].long}
    class={[
      'inline-flex h-5 w-fit align-middle shrink-0 items-center gap-1 rounded-full border text-xs leading-none font-medium whitespace-nowrap',
      kind === 'calculated' ? '-ml-px' : 'pr-2 pl-1.5',
      look,
    ]}
  >
    <Icon class="size-3.5 shrink-0" aria-hidden="true" />{PROOF[kind].name}
  </span>
{/if}
