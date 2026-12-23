import modelData from '../../data/models.json'; import hw from '../../data/hardware.json'; import cal from '../../data/calibration.json'; import table from '../../data/quality-loss.json'; import prices from '../../data/prices.json'; import engines from '../../data/engines.json'; import measured from '../../data/measured.json';
import { runner } from './run.mjs';
export const { models, anchors, index, rule, leftOut, updated } = modelData; export { hw, cal, table, prices, engines, measured };
export const R = runner({ models, hw, cal, table, prices, engines, measured });
/** The target behind the static pages: a pleasant speed with room for a long document. */
export const GOOD = { score: 0, tps: 20, ctx: 32768, gb: 0 };
