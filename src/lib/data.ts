import cal from '../../data/calibration.json';
import engines from '../../data/engines.json';
import hw from '../../data/hardware.json';
import measured from '../../data/measured.json';
import modelData from '../../data/models.json';
import prices from '../../data/prices.json';
import lossTable from '../../data/quality-loss.json';
import tests from '../../data/quality-tests.json';
import { vr } from './format.ts';
import { runner } from './run.ts';
import type { Limits, Model, Quant } from './types.ts';

export const { models, anchors, index, rule, leftOut, waiting, updated } = modelData;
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
  return a === b ? a : `${a} to ${b}`;
};
