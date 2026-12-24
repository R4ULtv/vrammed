<script lang="ts">
  import * as Select from '$lib/components/ui/select/index.js';
  import ArrowDownWideNarrow from '@lucide/svelte/icons/arrow-down-wide-narrow';

  import { type Sort, rankNames } from '../lib/ranking.ts';
  import RankIcon from './RankIcon.svelte';

  interface Props {
    /** The orders to pick from. */
    sorts: Sort[];
    value: Sort;
    onchange: (value: Sort) => void;
    /** Names that differ from the usual ones. */
    names?: Partial<Record<Sort, string>>;
  }
  /** The "Sort by" menu, the same on every page. */
  let { sorts, value, onchange, names = {} }: Props = $props();
  const nameOf = (key: Sort) => names[key] ?? rankNames[key],
    set = (v: string) => {
      const key = sorts.find((s) => s === v);
      if (key) onchange(key);
    };
</script>

<Select.Root type="single" allowDeselect={false} {value} onValueChange={set}>
  <Select.Trigger aria-label={`Sort by ${nameOf(value)}`} class="gap-2 bg-card font-medium">
    <ArrowDownWideNarrow class="size-4 text-muted-foreground" aria-hidden="true" />
    {nameOf(value)}
  </Select.Trigger>
  <Select.Content preventScroll={false} align="end" collisionPadding={16} class="min-w-48">
    <Select.Group>
      <Select.GroupHeading class="py-1">Sort by</Select.GroupHeading>
      {#each sorts as key}
        <Select.Item
          value={key}
          label={nameOf(key)}
          class="cursor-pointer py-1 data-selected:font-medium pointer-coarse:py-2"
        >
          <RankIcon rank={key} />{nameOf(key)}
        </Select.Item>
      {/each}
    </Select.Group>
  </Select.Content>
</Select.Root>
