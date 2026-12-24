<script lang="ts">
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import CircleDollarSign from '@lucide/svelte/icons/circle-dollar-sign';
  import MemoryStick from '@lucide/svelte/icons/memory-stick';
  import MoveHorizontal from '@lucide/svelte/icons/move-horizontal';
  import Trophy from '@lucide/svelte/icons/trophy';
  import Zap from '@lucide/svelte/icons/zap';

  import type { Sort } from '../lib/ranking.ts';

  let { rank, badge = false }: { rank: Sort; badge?: boolean } = $props();
  const icons = {
    smart: [Trophy, 'text-score'],
    fast: [Zap, 'text-speed'],
    memory: [MemoryStick, 'text-memory'],
    context: [MoveHorizontal, 'text-context'],
    cheap: [CircleDollarSign, 'text-muted-foreground'],
    new: [CalendarDays, 'text-muted-foreground'],
  } as const;
  const [Icon, color] = $derived(icons[rank]);
</script>

<Icon class={['shrink-0', badge ? 'size-3.5' : 'size-4', !badge && color]} aria-hidden="true" />
