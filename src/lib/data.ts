import cal from '../../data/calibration.json' with { type: 'json' };
import engines from '../../data/engines.json' with { type: 'json' };
import hw from '../../data/hardware.json' with { type: 'json' };
import measured from '../../data/measured.json' with { type: 'json' };
import modelData from '../../data/models.json' with { type: 'json' };
import prices from '../../data/prices.json' with { type: 'json' };
import lossTable from '../../data/quality-loss.json' with { type: 'json' };
import tests from '../../data/quality-tests.json' with { type: 'json' };
import { vr } from './format.ts';
import { current, runner, size, times } from './run.ts';
import type { Have, Limits, Machine, Model, Quant } from './types.ts';

export const { models, anchors, index, rule, waiting, updated } = modelData;
/** The models worth picking today, which the home page chooses from. The others keep their pages. */
export const picks = models.filter(current);
export const table = { ...lossTable, tests };
export { hw, cal, prices, engines, measured };
export const R = runner({ models, hw, cal, table, prices, engines, measured });
/** The target behind the static pages: a pleasant speed with room for a long document. */
export const GOOD: Limits = { score: 0, tps: 20, ctx: 32768, gb: 0 };
/** The VRAM one version of a model needs with 32K of context in 8-bit, in GB. */
export const vramOf = (x: Model, v: Quant) =>
  v.gb - v.cpuOnly + ((x.kvTok * 32768) / 1e9) * 0.53 + x.kvFixed + cal.overhead.base;
/** The same from the smallest version to the largest, as text without its unit. */
export const vramSpan = (x: Model) => {
  const l = x.quants.map((v) => vramOf(x, v)),
    [a, b] = [Math.min(...l), Math.max(...l)].map((g) => vr(g).replace(' GB', ''));
  return a === b ? a : `${a}–${b}`;
};
/** The machine someone picked in the form, or nothing when they have none yet. */
export function machineOf(have: Have): (Machine & { label: string }) | null {
  if (have.gpu === 'none') return null;
  const u = hw.unified.find((x) => x.id === have.gpu);
  if (u) {
    const count = u.link ? have.n : 1;
    return {
      ...u,
      unified: true,
      vram: have.mem,
      count,
      bw: u.bwAt?.[have.mem] ?? u.bw,
      label: `${times(count)}${size(u.name, have.mem)}${count > 1 ? ' each' : ''}`,
    };
  }
  const g =
    have.gpu === 'custom'
      ? {
          id: 'custom',
          name: 'card',
          vendor: 'nvidia' as const,
          vram: have.vram || 8,
          bw: have.bw || 400,
        }
      : (hw.gpus.find((x) => x.id === have.gpu) ?? hw.gpus[0]!);
  return {
    ...g,
    count: have.n,
    ram: have.ram,
    label: times(have.n) + size(g.name.replace('GeForce ', ''), g.vram),
  };
}
