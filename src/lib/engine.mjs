// Pure functions, no I/O. All sizes in GB (1e9 bytes), bandwidth in GB/s.
const GIB = 1.073741824;
export const tier = q => /^(BF16|F16|Release)$/.test(q) ? 'full' : /FP8|Q8|^8-bit/.test(q) ? 'Q8' : /NVFP4|INT4|MXFP4/.test(q) ? 'Q4' : 'Q' + (/Q(\d)/.exec(q)?.[1] ?? '4');

/** Where every byte goes: GPU, system RAM, SSD. Returns null when it cannot run. */
export function place(model, v, hw, opt, cal) {
  const kv = model.kvTok * opt.ctx / 1e9 * (opt.kvBits ?? 16) / 16 + model.kvFixed, n = hw.count ?? 1;
  const over = cal.overhead.base + cal.overhead.perGpu * (n - 1);
  if (hw.unified) {
    const cap = hw.vram * GIB * cal.usable[hw.vendor === 'apple' ? 'apple' : 'unified'], need = v.gb + kv + over;
    return need <= cap ? { need, cap, kv, gpu: need, ram: 0, ssd: 0, fExp: 0, fOther: 0, mode: 'gpu' } : null;
  }
  const cap = hw.vram * n * GIB * cal.usable[opt.engine];
  if (opt.engine === 'vllm') { const need = v.gb + kv + over; return need <= cap ? { need, cap, kv, gpu: need, ram: 0, ssd: 0, fExp: 0, fOther: 0, mode: 'gpu' } : null; }
  const need = v.gb - v.cpuOnly + kv + over, dense = v.gb - v.cpuOnly - v.exps;
  let lack = Math.max(0, need - cap);
  const exp = Math.min(lack, v.exps); lack -= exp;          // experts leave the GPU first
  const other = Math.min(lack, dense + kv); lack -= other;  // then whole layers with their cache
  if (lack > 0) return null;
  const ramNeed = v.cpuOnly + exp + other, ramCap = Math.max(0, (hw.ram ?? 0) * GIB - cal.osRam), spill = Math.max(0, ramNeed - ramCap);
  // Only experts are worth streaming from SSD: the rest is read in full for every token.
  if (spill > 0 && (!(hw.ssdBw > 0) || spill > exp)) return null;
  return { need, cap, kv, gpu: need - exp - other, ram: ramNeed - spill, ssd: spill, fExp: v.exps ? exp / v.exps : 0, fOther: dense + kv ? other / (dense + kv) : 0, fSsd: exp ? spill / exp : 0, mode: spill > 0 ? 'ssd' : exp + other > 0.05 ? 'split' : 'gpu' };
}

/** Tokens per second for one user, after `fill` tokens of context. */
export function speed(model, v, p, hw, opt, cal) {
  const c = cal.speed[`${opt.engine}:${hw.vendor}`] ?? cal.speed[`${opt.engine}:nvidia`], kvRead = model.kvTok * Math.min(opt.fill ?? 2000, opt.ctx) / 1e9;
  const onGpu = (v.readOther + kvRead) * (1 - p.fOther) + v.readExps * (1 - p.fExp), off = (v.readOther + kvRead) * p.fOther + v.readExps * p.fExp, ssd = v.readExps * p.fExp * (p.fSsd ?? 0);
  const t = onGpu / (hw.bw * c.eff) + (off - ssd) / ((hw.ramBw || 50) * cal.ramEff) + (ssd ? ssd / (hw.ssdBw * cal.ssdEff) : 0) + (model.moe ? c.moe : c.dense) + p.fExp * model.layers * cal.handoff + (p.fOther > 0 ? cal.handoff : 0); // each offloaded MoE layer makes a GPU-CPU round trip
  return 1 / t;
}

/** Points lost to compression, on the scale the losses were measured on: { low, mid, high, basis }. */
export function loss(model, v, table) {
  if (model.nativeQuant === true || model.nativeQuant?.includes?.(v.q)) return { low: 0, mid: 0, high: 0, basis: 'native' };
  const t = tier(v.q); if (t === 'full') return { low: 0, mid: 0, high: 0, basis: 'native' };
  const size = table.sizes.find(s => model.params / 1e9 < s.maxB), [low, mid, high, basis] = size.tiers[t] ?? size.tiers.Q2;
  return { low, mid, high, basis };
}

/** Success rate kept, versus the uncompressed model, on tasks it normally solves half the time. */
export const kept = (points, slope) => 2 / (1 + Math.exp(slope * points));
/** The index (0 to 100) after losing those points: every task gets harder by the same amount, so a low score loses a larger share. */
export const scoreAt = (score, points, slope) => 100 / (1 + Math.exp(slope * points) * (100 - score) / score);
