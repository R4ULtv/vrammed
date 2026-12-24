/** The home page's address: `/` for the defaults, else only what differs from them, as in `/?gpu=rtx-3090&ram=128&tps=30`. */
import { GOOD, engines, hw } from './data.ts';
import { type Sort, isSort } from './ranking.ts';
import type { Have, LimitKey, Limits } from './types.ts';

export interface View {
  have: Have;
  want: Limits;
  sort: Sort;
}
export const START: Have = {
  gpu: 'rtx-5090',
  n: 1,
  mem: 64,
  vram: 24,
  bw: 900,
  ram: 64,
  eng: 'any',
};
const NUMBERS = ['n', 'mem', 'vram', 'bw', 'ram'] as const,
  LIMITS = ['score', 'tps', 'ctx', 'gb'] as const,
  shared = (gpu: string) => hw.unified.find((u) => u.id === gpu),
  usualMemory = (sizes: number[]) => (sizes.includes(START.mem) ? START.mem : sizes.at(-1)!);

/** What someone sees, as the end of an address. Fields that do not count for their machine are left out too. */
export function write({ have, want, sort }: View): string {
  const u = shared(have.gpu),
    own: (typeof NUMBERS)[number][] =
      have.gpu === 'none'
        ? []
        : u
          ? u.link
            ? ['n', 'mem']
            : ['mem']
          : have.gpu === 'custom'
            ? ['n', 'vram', 'bw', 'ram']
            : ['n', 'ram'],
    now = { ...have, ...want, sort },
    usual = { ...START, ...GOOD, sort: 'smart', mem: u ? usualMemory(u.memory) : START.mem },
    q = new URLSearchParams();
  for (const k of ['gpu', ...own, 'eng', ...LIMITS, 'sort'] as const)
    if (now[k] != null && now[k] !== usual[k]) q.set(k, String(now[k])); // an emptied number box holds null
  return q.size ? `?${q}` : '';
}

/** The other way round. A link stands on its own, so everyone sees the same; `saved`, the visitor's machine from last time, only counts without one. Anything unknown gives way to the default. */
export function read(
  q: URLSearchParams,
  saved: Record<string, unknown>,
  stops: Record<LimitKey, number[]>,
): View {
  const linked = ['gpu', 'eng', ...NUMBERS, ...LIMITS, 'sort'].some((k) => q.has(k)),
    from = linked ? Object.fromEntries(q) : saved,
    have = { ...START },
    want = { ...GOOD };
  for (const k of NUMBERS)
    if (from[k] != null && from[k] !== '' && Number.isFinite(Number(from[k])))
      have[k] = Number(from[k]);
  if (![1, 2, 3, 4].includes(have.n)) have.n = START.n;
  const gpu = String(from.gpu),
    eng = String(from.eng);
  if (['custom', 'none'].includes(gpu) || [...hw.gpus, ...hw.unified].some((g) => g.id === gpu))
    have.gpu = gpu;
  if (['common', 'fast'].includes(eng) || Object.hasOwn(engines.engines, eng))
    have.eng = eng as Have['eng'];
  const sizes = shared(have.gpu)?.memory;
  if (sizes && !(from.mem != null && sizes.includes(have.mem))) have.mem = usualMemory(sizes);
  for (const k of LIMITS)
    if (q.has(k) && stops[k].includes(Number(q.get(k)))) want[k] = Number(q.get(k));
  const sort = q.get('sort') ?? '';
  return { have, want, sort: isSort(sort) ? sort : 'smart' };
}
