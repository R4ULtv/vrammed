// Fits the speed model to community runs and scores it on submitters it never saw.
// Raw runs stay in .cache/ (LocalMaxxing states no reuse licence); only fitted constants and error figures are written to data/.
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { place, speed } from '../src/lib/engine.mjs'; import { loadRuns } from './sources.mjs';
const root = new URL('../', import.meta.url), rd = p => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8'));
const hwDb = rd('data/hardware.json'), models = rd('.cache/models-full.json'), listed = Object.fromEntries(models.map(m => [m.id, new Set(m.quants.map(q => q.q))]));
const cur = rd('data/curation.json'), runs = loadRuns(rd, { hw: hwDb, cur }).runs.filter(r => r.status === 'APPROVED'), RX = Object.fromEntries([...cur.models, ...cur.reference].map(m => [m.id, new RegExp(m.match)]));
const norm = s => (s ?? '').toLowerCase().replace(/geforce|radeon|intel|nvidia|amd|workstation edition|max-q|\d+ ?gb|[^a-z0-9]/g, '');
// Older cards that are not offered in the site, used only to learn what RAM offloading costs.
const extra = []; // older cards now live in data/hardware.json
const CHIP = [[/395|ai max\+? ?39|385/i, { id: 'strix-halo', vendor: 'amd-apu', bw: 256 }], [/gb10|dgx spark|grace blackwell/i, { id: 'dgx-spark', vendor: 'nvidia-uma', bw: 273 }], [/m5 max/i, { id: 'm5-max', vendor: 'apple', bw: 614 }], [/m5 pro/i, { id: 'm5-pro', vendor: 'apple', bw: 307 }], [/m4 max/i, { id: 'm4-max', vendor: 'apple', bw: 546 }], [/m4 pro/i, { id: 'm4-pro', vendor: 'apple', bw: 273 }], [/m3 ultra/i, { id: 'm3-ultra', vendor: 'apple', bw: 819 }], [/m1 max|m2 max/i, { id: 'm1-max', vendor: 'apple', bw: 400 }]];
const gpus = [...hwDb.gpus, ...extra].map(g => ({ ...g, k: norm(g.name) })), q0 = q => (q ?? '').toUpperCase().replace(/^UD-/, '');
export function ramBw(cpu) { // only CPUs whose memory type is not in doubt
  const c = cpu ?? ''; const has = r => r.test(c);
  if (has(/EPYC 7[0-9]{2}[23]/)) return 204; if (has(/Threadripper 99/)) return 205; if (has(/E5-26\d\d v4/)) return 77; if (has(/Gold 62/)) return 140;
  if (has(/Ryzen \d (3|5)\d{3}/)) return 51; if (has(/Ryzen \d (7|9)\d{3}(X|X3D|F)?\b(?!H)/)) return 90; if (has(/i\d-9\d{3}|i7 9700/)) return 42; if (has(/1920X/)) return 85; if (has(/6600H/)) return 75; return null;
}
const why = {}, no = k => (why[k] = (why[k] ?? 0) + 1, null);
const rows = runs.map(r => {
  if (r.cls === 'CPU_ONLY') return no('CPU only'); if (!['llama.cpp', 'vllm'].includes(r.engine)) return no('other engine');
  if (r.spec || /spec-type (?!none)|draft-mtp|--model-draft|-md /i.test(r.flags)) return no('speculative decoding'); if (/moe-cache-mib|moe-cache fork/i.test(r.flags)) return no('expert cache (separate feature)'); if ((r.conc ?? 1) > 1 || (r.batch ?? 1) > 1) return no('many users at once'); if (!(r.tps > 0)) return no('no speed');
  const uma = r.cls === 'UNIFIED', chip = uma && CHIP.find(([x]) => x.test(r.chip ?? ''))?.[1];
  const own = r.hw && [...hwDb.gpus, ...hwDb.unified].find(x => x.id === r.hw), g = own ? uma ? { ...own, unified: true, vram: r.uma } : own : uma ? chip && r.uma && { ...chip, unified: true, vram: Math.min(r.uma, 512) } : gpus.find(g => g.k === norm(r.gpu) && Math.abs(g.vram - r.vram) <= 1); if (!g) return no('hardware not in list'); if (r.n > 2 || (r.n > 1 && r.engine === 'vllm')) return no('3+ GPUs');
  const s = `${r.model} ${r.name ?? ''}`.toLowerCase(), m = models.find(m => r.mid ? m.id === r.mid : RX[m.id].test(s)); if (!m) return no('model not in list');
  let v;
  if (r.engine === 'vllm') { const t = /FP8|INT8/i.test(r.q) ? 'FP8' : /NVFP4|INT4|W4A16|AWQ|4.?bit|GPTQ/i.test(r.q) ? '4' : null; v = m.vllm.find(x => t === '4' ? /NVFP4|INT4/.test(x.q) : x.q === t) ?? (m.nativeQuant || /MXFP4/i.test(r.q) ? m.vllm.find(x => x.q === 'Release') : null); }
  else { const k = Object.keys(m.all).filter(q => q0(q) === q0(r.q)); const pick = k.find(q => listed[m.id].has(q)) ?? (m.moe && !/moe/i.test(r.flags) ? null : k[0]); v = m.nativeQuant ? m.quants[0] : m.all[pick]; }
  if (!v) return no('quant not matched');
  const nm = /(?:n-cpu-moe|ncmoe)[ =]+(\d+)/i.exec(r.flags), moeLayers = m.moe && r.engine === 'llama.cpp' ? (nm ? +nm[1] : /(^|\s)--?(cpu-moe|cmoe)\b/i.test(r.flags) ? m.layers : null) : null;
  if (g.splitOnly && !moeLayers) return no('older card, not offloaded');
  const kvBits = /q4/i.test(r.kv ?? '') || /(ctk|cache-type-k)[ =]q4/i.test(r.flags) ? 4.5 : /q8/i.test(r.kv ?? '') || /(ctk|cache-type-k)[ =]q8/i.test(r.flags) ? 8.5 : 16;
  const hw = { ...g, count: r.n || 1, ram: r.ram || 64, ramBw: ramBw(r.cpu), ssdBw: 0 }, forced = r.off || /cpu-moe|ncmoe|n-cpu|-ot |override-tensor|ngl [0-9]\b|ngl [1-3][0-9]\b/i.test(r.flags);
  return { r, m, v, hw, moeLayers, kvBits, forced: forced && moeLayers == null, ctx: Math.max(4096, r.prompt + r.out) };
}).filter(Boolean);
const CAL0 = { overhead: { base: 0.8, perGpu: 0.5 }, usable: { 'llama.cpp': 0.97, vllm: 0.95, apple: 0.75, unified: 0.88 }, osRam: 4, speed: {}, ramEff: 0.6, ssdEff: 0.5, handoff: 0.0005, error: {} };
// One vote per user, GPU, model and quant, so nobody dominates by submitting a hundred runs.
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN; };
const groups = new Map(), nofit = [];
for (const x of rows) {
  const opt = { engine: x.r.engine, ctx: x.ctx, fill: x.r.prompt + x.r.out / 2, kvBits: x.kvBits }; let p = place(x.m, x.v, x.hw, opt, CAL0);
  if (p && !x.hw.unified && x.moeLayers != null) p = { ...p, fExp: Math.min(1, x.moeLayers / x.m.layers), fOther: 0, fSsd: 0, mode: x.moeLayers ? 'split' : 'gpu' }; if (!p) { no('would not fit by our maths'); nofit.push(x); continue; }
  if (p.mode === 'gpu' && x.forced) { no('offloaded by choice'); continue; } if (p.mode === 'split' && x.hw.ramBw == null) { no('RAM speed unknown'); continue; }
  const k = [x.r.user, x.hw.id, x.moeLayers, x.r.n, x.m.id, x.v.q, x.r.engine, p.mode].join('|'); (groups.get(k) ?? groups.set(k, []).get(k)).push({ ...x, opt, p });
}
// The most the hardware could do if every byte moved at its rated speed with no other cost. Runs more than 15% above that (room for overclocked memory) used a trick they did not declare, such as speculative decoding.
const PERFECT = { ...CAL0, ramEff: 1, handoff: 0, speed: new Proxy({}, { get: () => ({ eff: 1, dense: 0, moe: 0 }) }) }, tooFast = [];
const S = [...groups.values()].map(g => ({ ...g[0], tps: med(g.map(x => x.r.tps)), n: g.length })).filter(d => { d.limit = speed(d.m, d.v, d.p, d.hw, d.opt, PERFECT); if (d.tps <= d.limit * 1.15) return true; tooFast.push(d); no('faster than its memory allows'); return false; });
const err = (cal, d) => Math.log(speed(d.m, d.v, d.p, d.hw, d.opt, cal) / d.tps), cost = (cal, ds) => ds.reduce((a, d) => a + Math.min(0.7, Math.abs(err(cal, d))), 0) / ds.length;
const span = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => a + i * s);
function fit(ds) {
  const cal = structuredClone(CAL0), full = ds.filter(d => d.p.mode === 'gpu');
  for (const key of new Set(full.map(d => `${d.opt.engine}:${d.hw.vendor}`))) {
    const g = full.filter(d => `${d.opt.engine}:${d.hw.vendor}` === key), dn = g.filter(d => !d.m.moe), mo = g.filter(d => d.m.moe); if (g.length < 6) continue;
    let best = null;
    for (const eff of span(0.3, 1, 0.02)) {
      const one = (set, f) => { let b = { c: null, s: 0 }; if (!set.length) return b; for (const c of span(0, 0.02, 0.0005)) { const s = cost({ ...cal, speed: { [key]: { eff, dense: c, moe: c } } }, set) * set.length; if (b.c === null || s < b.s) b = { c, s }; } return b; };
      const a = one(dn), b = one(mo), s = a.s + b.s; if (!best || s < best.s) best = { s, eff, dense: a.c ?? b.c, moe: b.c ?? a.c, n: g.length };
    }
    cal.speed[key] = { eff: +best.eff.toFixed(2), dense: +best.dense.toFixed(4), moe: +best.moe.toFixed(4), setups: best.n };
  }
  const nv = cal.speed['llama.cpp:nvidia']; for (const v of ['amd', 'intel', 'apple', 'amd-apu', 'nvidia-uma']) cal.speed[`llama.cpp:${v}`] ??= { ...nv, setups: 0 };
  cal.speed['vllm:nvidia'] ??= { ...nv, setups: 0 }; for (const v of ['amd', 'intel']) cal.speed[`vllm:${v}`] ??= { ...cal.speed['vllm:nvidia'], setups: 0 };
  const sp = ds.filter(d => d.p.mode === 'split');
  if (sp.length) { // few setups, so many RAM efficiencies fit about equally well: take the middle of those within 2% of the best
    const bestAt = e => span(0, 0.0015, 0.00005).map(c => ({ e, c, s: cost({ ...cal, ramEff: e, handoff: c }, sp) })).reduce((a, b) => b.s < a.s ? b : a), all = span(0.2, 1, 0.05).map(bestAt), low = Math.min(...all.map(x => x.s)), near = all.filter(x => x.s <= low * 1.02);
    const b = bestAt((near[0].e + near.at(-1).e) / 2); cal.ramEff = +b.e.toFixed(2); cal.handoff = +b.c.toFixed(5);
  }
  return cal;
}
// The check on people it never saw. One split into eight groups moves the result by several points by luck, so it is done for six splits. A person's group depends only on that person, so a new run does not reshuffle the others.
const ROUNDS = 6, users = [...new Set(S.map(d => d.r.user))].sort(), foldOf = (u, k) => createHash('sha1').update(`${k} ${u}`).digest()[0] % 8;
const held = []; for (let k = 0; k < ROUNDS; k++) for (let f = 0; f < 8; f++) { const cal = fit(S.filter(d => foldOf(d.r.user, k) !== f)); for (const d of S.filter(d => foldOf(d.r.user, k) === f)) held.push({ d, e: Math.exp(err(cal, d)) }); }
const cal = fit(S), stat = (name, h) => { const a = h.map(x => Math.abs(x.e - 1)).sort((x, y) => x - y); return a.length ? { setups: a.length / ROUNDS, people: new Set(h.map(x => x.d.r.user)).size, bias: +med(h.map(x => x.e)).toFixed(2), typical: +med(a).toFixed(2), within25: +(a.filter(x => x <= 0.25).length / a.length).toFixed(2), range: rng(h.map(x => 1 / x.e)) } : null; };
// where 8 in 10 real runs land, relative to the prediction
function rng(r) { r.sort((x, y) => x - y); const at = q => r[Math.round(q * (r.length - 1))]; return [+at(0.1).toFixed(2), +at(0.9).toFixed(2)]; }
const kind = d => d.hw.unified ? 'unified' : `${d.opt.engine}:${d.p.mode === 'split' ? 'split' : d.m.moe ? 'moe' : 'dense'}`;
for (const k of [...new Set(held.map(h => kind(h.d)))].sort()) cal.error[k] = stat(k, held.filter(h => kind(h.d) === k));
cal.error['llama.cpp:two'] = stat('two', held.filter(h => h.d.hw.count === 2 && h.d.opt.engine === 'llama.cpp' && h.d.p.mode === 'gpu')); // also counted in dense and moe above
cal.source = { runsRead: runs.length, runsUsed: S.reduce((a, d) => a + d.n, 0), setups: S.length, people: users.length, droppedTooFast: tooFast.length, fit: rows.length - nofit.length, fitOf: rows.length, date: new Date().toISOString().slice(0, 10), method: `8-fold, held out by person, ${ROUNDS} splits` };
fs.writeFileSync(new URL('data/calibration.json', root), JSON.stringify(cal, null, 1));
console.log(why); console.log(cal.source); console.table(cal.speed); console.table(cal.error); console.log('ramEff', cal.ramEff, 'handoff ms per layer', cal.handoff * 1000);
const naive = held.map(({ d }) => ({ d, e: d.hw.bw / d.v.gb * 0.7 / d.tps })); console.log('naive bandwidth/size*0.7'); console.table(Object.fromEntries([...new Set(held.map(h => kind(h.d)))].sort().map(k => [k, stat(k, naive.filter(h => kind(h.d) === k))])));
if (process.argv.includes('-v')) for (const { d, e } of held.slice(0, S.length).sort((a, b) => a.e - b.e)) console.log(e.toFixed(2), kind(d), d.hw.id, 'x' + d.hw.count, d.m.id, d.v.q, 'real', d.tps.toFixed(1), 'prompt', d.r.prompt, d.p.mode, d.hw.ramBw, d.r.user.slice(-4), d.r.flags.slice(0, 90).replace(/\s+/g, ' '));
for (const x of nofit) console.log('NOFIT', x.hw.id, 'x' + x.hw.count, x.hw.vram, 'ram', x.r.ram, x.m.id, x.v.q, x.v.gb.toFixed(1), 'ctx', x.ctx, 'kvBits', x.kvBits, 'peak', x.r.peak, x.r.engine, x.r.tps);
console.log('fit check: real runs we agree fit', rows.length - nofit.length, 'of', rows.length);
// memory check
const mem = rows.filter(x => x.r.peak > 1 && x.r.engine === 'llama.cpp' && x.r.n === 1 && x.r.ctx && x.r.ctx <= 65536 && !x.forced).map(x => { const base = x.v.gb - x.v.cpuOnly + x.m.kvTok * x.r.ctx / 1e9 + x.m.kvFixed; return { d: x.r.peak * 1.0737 - base, d2: x.r.peak - base, u: x.r.user, id: x.m.id, q: x.v.q, fits: base < x.hw.vram }; }).filter(x => x.fits);
console.log('memory: runs', mem.length, 'people', new Set(mem.map(x => x.u)).size, 'median extra if GiB', med(mem.map(x => x.d)).toFixed(2), 'if GB', med(mem.map(x => x.d2)).toFixed(2), 'spread', mem.map(x => x.d).sort((a, b) => a - b).filter((_, i, a) => i % Math.ceil(a.length / 9) === 0).map(x => x.toFixed(1)).join(' '));
