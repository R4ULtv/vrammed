<script lang="ts">
  import { BRANDS } from '../lib/brands.ts';

  interface Props {
    /** A key of BRANDS. Nothing is drawn without one. */
    name: string | null | undefined;
    alt?: string;
    class?: string;
  }
  /** A brand's logo in a fixed box, so nothing moves while it loads. `alt` only when the name is not written next to it. */
  let { name, alt = '', class: cls = 'size-7' }: Props = $props();
  const b = $derived(name ? BRANDS[name] : undefined);
</script>

{#if b}
  <picture class="contents">
    {#if b.dark}
      <source
        class="hidden"
        media="(prefers-color-scheme: dark)"
        srcset={`/brands/${b.file.replace('.', '-dark.')}`}
      />
    {/if}<img
      src={`/brands/${b.file}`}
      {alt}
      class={[
        'inline-block shrink-0 object-contain',
        b.file.endsWith('.png') && 'rounded-sm',
        b.tile && 'rounded-[22%] dark:ring-1 dark:ring-foreground/35',
        b.plate && 'dark:bg-white dark:p-0.5',
        cls,
      ]}
    />
  </picture>
{/if}
