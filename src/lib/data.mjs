import modelData from '../../data/models.json'; import hw from '../../data/hardware.json'; import cal from '../../data/calibration.json'; import table from '../../data/quality-loss.json'; import prices from '../../data/prices.json'; import engines from '../../data/engines.json'; import measured from '../../data/measured.json';
import { runner } from './run.mjs'; import { vr } from './format.mjs';
export const { models, anchors, index, rule, leftOut, updated } = modelData; export { hw, cal, table, prices, engines, measured };
export const R = runner({ models, hw, cal, table, prices, engines, measured });
/** The target behind the static pages: a pleasant speed with room for a long document. */
export const GOOD = { score: 0, tps: 20, ctx: 32768, gb: 0 };
/** The VRAM one version of a model needs with 32K of context in 8-bit, in GB. */
export const vramOf = (x, v) => v.gb - v.cpuOnly + x.kvTok * 32768 / 1e9 * 0.53 + x.kvFixed + cal.overhead.base;
/** The same from the smallest version to the largest, as text without its unit. */
export const vramSpan = x => { const l = x.quants.map(v => vramOf(x, v)), [a, b] = [Math.min(...l), Math.max(...l)].map(g => vr(g).replace(' GB', '')); return a === b ? a : `${a} to ${b}`; };
