<script lang="ts" generics="T extends string | number">
  interface Props {
    options: [value: T, text: string][];
    value: T;
    onchange: (value: T) => void;
    /** Names the group, or `labelledby` does. */
    label?: string;
    labelledby?: string;
    /** Takes the whole width, in equal parts. */
    fill?: boolean;
  }
  /** A few choices side by side, one of them on. */
  let { options, value, onchange, label, labelledby, fill = false }: Props = $props();
</script>

<div
  role="group"
  aria-label={label}
  aria-labelledby={labelledby}
  class={['flex rounded-md bg-secondary p-0.5', !fill && 'w-fit']}
>
  {#each options as [v, text] (v)}
    <button
      type="button"
      aria-pressed={v === value}
      onclick={() => onchange(v)}
      class={[
        'h-8 cursor-pointer rounded-sm px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs dark:aria-pressed:bg-muted-foreground/35',
        fill && 'flex-1',
      ]}
    >
      {text}
    </button>
  {/each}
</div>
