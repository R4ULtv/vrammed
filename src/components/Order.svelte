<script lang="ts">
  import { onMount } from 'svelte';

  import type { Sort } from '../lib/ranking.ts';
  import SortMenu from './SortMenu.svelte';

  interface Props {
    /** The id of the list to sort. Each of its items has its model's id in `data-model`. */
    list: string;
    /** The model ids in each order. The page is built in the first one. */
    orders: Partial<Record<Sort, string[]>>;
  }
  /** Sorts a list that is already on the page. */
  let { list, orders }: Props = $props();
  const sorts = $derived(Object.keys(orders) as Sort[]);
  let picked = $state<Sort>();
  const by = $derived(picked ?? sorts[0]!);

  function sort(to: Sort) {
    picked = to;
    const box = document.getElementById(list)!,
      items = new Map([...box.children].map((e) => [(e as HTMLElement).dataset.model, e]));
    box.append(...orders[to]!.map((id) => items.get(id)!));
  }
  function choose(to: Sort) {
    sort(to);
    history.replaceState(history.state, '', to === sorts[0] ? location.pathname : `?sort=${to}`);
  }
  onMount(() => {
    const asked = new URLSearchParams(location.search).get('sort'),
      to = sorts.find((s) => s === asked);
    if (to) sort(to);
  });
</script>

<SortMenu {sorts} value={by} onchange={choose} />
