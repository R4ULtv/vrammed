<script lang="ts">
  import { Label } from '$lib/components/ui/label/index.js';
  import Check from '@lucide/svelte/icons/check';
  import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
  import Search from '@lucide/svelte/icons/search';
  import { Combobox } from 'bits-ui';

  import Brand from './Brand.svelte';
  import type { Group } from './Choice.svelte';

  interface Props {
    groups: Group<string>[];
    value: string;
    onchange: (id: string) => void;
  }
  let { groups, value, onchange }: Props = $props();
  let open = $state(false),
    query = $state('');
  const selected = $derived(groups.flatMap((g) => g[1]).find(([id]) => id === value));
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const matches = $derived.by(() => {
    const terms = query.split(/\s+/).map(normalize).filter(Boolean);
    if (!terms.length) return groups;
    return groups.flatMap(([heading, items]): Group<string>[] => {
      const found = items.filter(([id, name, brand]) => {
        const text = normalize([brand, heading, name, id].join(' '));
        return terms.every((term) => text.includes(term));
      });
      return found.length ? [[heading, found]] : [];
    });
  });
</script>

<div class="col-span-2 grid min-w-0 gap-1.5">
  <Label for="h-gpu">Graphics card or computer</Label>
  <Combobox.Root
    type="single"
    {value}
    onValueChange={onchange}
    allowDeselect={false}
    bind:open
    inputValue={open ? query : selected?.[1]}
    onOpenChange={(show) => {
      if (!show) query = '';
    }}
  >
    <div class="relative">
      <span
        class="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted-foreground"
      >
        {#if open}
          <Search class="size-4" aria-hidden="true" />
        {:else}
          <Brand name={selected?.[2]} class="h-4 w-5" />
        {/if}
      </span>
      <Combobox.Input
        id="h-gpu"
        autocomplete="off"
        spellcheck="false"
        placeholder="Search hardware…"
        class={[
          'h-10 w-full truncate rounded-md border border-input bg-transparent pr-9 text-base shadow-xs placeholder:text-muted-foreground md:h-9 md:text-sm dark:bg-input/30',
          open || selected?.[2] ? 'pl-9' : 'pl-2.5',
        ]}
        onclick={() => (open = true)}
        onfocus={(e) => e.currentTarget.select()}
        oninput={(e) => {
          query = e.currentTarget.value;
          open = true;
        }}
      />
      <Combobox.Trigger
        aria-label="Browse hardware"
        class="absolute inset-y-0 right-0 grid w-9 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
      >
        <ChevronsUpDown class="size-4" aria-hidden="true" />
      </Combobox.Trigger>
    </div>
    <Combobox.Portal>
      <Combobox.Content
        sideOffset={4}
        collisionPadding={8}
        class="z-50 max-h-[min(24rem,var(--bits-combobox-content-available-height))] w-(--bits-combobox-anchor-width) overflow-y-auto overscroll-contain rounded-md bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10"
      >
        {#each matches as [heading, items] (heading)}
          <Combobox.Group>
            <Combobox.GroupHeading class="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {heading}
            </Combobox.GroupHeading>
            {#each items as [id, name, logo] (id)}
              <Combobox.Item
                value={id}
                label={name}
                class="flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 data-highlighted:bg-accent"
              >
                <Brand name={logo} class="h-4 w-5" />
                {name}
                {#if id === value}<Check class="ml-auto size-4 shrink-0" aria-hidden="true" />{/if}
              </Combobox.Item>
            {/each}
          </Combobox.Group>
        {:else}
          <p class="soft px-2 py-2">No matching hardware</p>
          <Combobox.Item
            value="custom"
            label="Enter my own"
            class="cursor-pointer rounded-sm px-2 py-2 font-medium data-highlighted:bg-accent"
          >
            Enter my own
          </Combobox.Item>
        {/each}
      </Combobox.Content>
    </Combobox.Portal>
  </Combobox.Root>
</div>
