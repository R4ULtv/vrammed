<script>
  import * as Select from '$lib/components/ui/select/index.js'; import { Label } from '$lib/components/ui/label/index.js'; import Brand from './Brand.svelte';
  /** A labelled menu. groups: [heading or null, [[value, text, logo?], ...]][]. Values may be numbers; the menu itself only knows strings. */
  let { id, label, groups, value, onchange, class: cls = '' } = $props();
  const all = $derived(groups.flatMap(g => g[1])), now = $derived(all.find(([v]) => v === value) ?? []);
</script>
<div class={['grid min-w-0 gap-1.5', cls]}>
  <Label for={id} id={`${id}-l`}>{label}</Label>
  <Select.Root type="single" value={String(value)} onValueChange={v => onchange(all.find(([x]) => String(x) === v)[0])}>
    <Select.Trigger {id} aria-labelledby={`${id}-l ${id}`} class="w-full min-w-0"><span class="flex min-w-0 items-center gap-2"><Brand name={now[2]} class="h-4 w-5" /><span class="truncate">{now[1] ?? ''}</span></span></Select.Trigger>
    <Select.Content preventScroll={false} class="max-h-96">
      {#each groups as [heading, items], i}
        {#if i}<Select.Separator />{/if}
        <Select.Group>
          {#if heading}<Select.Label>{heading}</Select.Label>{/if}
          {#each items as [v, t, logo] (v)}<Select.Item value={String(v)} label={t}><Brand name={logo} class="h-4 w-5" />{t}</Select.Item>{/each}
        </Select.Group>
      {/each}
    </Select.Content>
  </Select.Root>
</div>
