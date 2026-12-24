import { smarter } from './run.ts';
import type { InVram, Model, Option } from './types.ts';

interface Result {
  x: Model;
  o: Option;
  usd: number | null;
}

/** By the day a model came out; a later update does not make it a new one. */
export const newer = (a: Model, b: Model) => b.released.localeCompare(a.released);

export const orders = {
  smart: smarter,
  fast: (a, b) => b.o.tps - a.o.tps,
  memory: (a, b) => (a.o.f && b.o.f ? a.o.f.need - b.o.f.need : smarter(a, b)),
  context: (a, b) => (b.o.f?.room ?? b.x.ctx) - (a.o.f?.room ?? a.x.ctx),
  cheap: (a, b) => (a.usd ?? 0) - (b.usd ?? 0),
  new: (a, b) => newer(a.x, b.x) || smarter(a, b),
} satisfies Record<string, (a: Result, b: Result) => number>;

export type Sort = keyof typeof orders;
export const isSort = (value: string): value is Sort => Object.hasOwn(orders, value);

export const rankNames = {
  smart: 'Smartest',
  fast: 'Fastest',
  memory: 'Lowest VRAM',
  context: 'Most context',
  cheap: 'Cheapest',
  new: 'Newest',
};

/** Compare unrounded figures. A tie for first counts unless the whole list ties. */
export function leaders(options: InVram[]) {
  const extreme = (values: number[], pick = Math.max) =>
    values.some((v) => v !== values[0]) ? pick(...values) : undefined;
  const score = extreme(options.flatMap((o) => (o.score === null ? [] : [o.score]))),
    speed = extreme(options.map((o) => o.tps)),
    need = extreme(
      options.map((o) => o.f.need),
      Math.min,
    ),
    room = extreme(options.map((o) => o.f.room));
  return (o: InVram) => ({
    smart: o.score === score,
    fast: o.tps === speed,
    memory: o.f.need === need,
    context: o.f.room === room,
  });
}
