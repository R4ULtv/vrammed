<script lang="ts">
  import { onMount } from 'svelte';

  import { rankNames } from '../lib/ranking.ts';
  import Segmented from './Segmented.svelte';

  /** `list`: the id of the list to sort. The page is built smartest first, and each item says when its model came out. */
  let { list }: { list: string } = $props();
  type By = 'smart' | 'new';
  let by = $state<By>('smart'),
    built: HTMLElement[] = [];

  function sort(to: By) {
    by = to;
    // Models from the same day stay smartest first
    const items =
      to === 'new'
        ? built.toSorted((a, b) => b.dataset.released!.localeCompare(a.dataset.released!))
        : built;
    document.getElementById(list)!.append(...items);
  }
  function choose(to: By) {
    sort(to);
    history.replaceState(history.state, '', to === 'new' ? '?sort=new' : location.pathname);
  }
  onMount(() => {
    built = [...document.getElementById(list)!.children] as HTMLElement[];
    if (new URLSearchParams(location.search).get('sort') === 'new') sort('new');
  });
</script>

<Segmented
  label="Sort by"
  options={[
    ['smart', rankNames.smart],
    ['new', rankNames.new],
  ]}
  value={by}
  onchange={choose}
/>
