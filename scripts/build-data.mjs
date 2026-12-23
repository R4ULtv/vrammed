// Builds data/models.json from data/curation.json + live Hugging Face files + data/scores.json (Artificial Analysis, see fetch-scores.mjs).
import fs from 'node:fs'; import { layout } from './gguf-layout.mjs';
const root = new URL('../', import.meta.url), rd = p => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8'));
const cur = rd('data/curation.json'), aa = rd('data/scores.json'), r2 = x => Math.round(x * 1000) / 1000;
const get = async (u, kind = 'json') => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r[kind](); };
const tree = repo => get(`https://huggingface.co/api/models/${repo}/tree/main?recursive=true`);
const csvLine = l => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map(m => m[2] ?? m[1]);
const [head, ...rows] = (await get('https://epoch.ai/data/eci_scores.csv', 'text')).trim().split(/\r?\n/).map(csvLine);
// Epoch's index only puts models without an Artificial Analysis score in order.
const eci = Object.fromEntries(rows.map(r => { const o = Object.fromEntries(head.map((h, i) => [h, r[i]])); return [o['Display name'], o]; }));
// Headers are cached by file size, so a rebuild only downloads what changed.
const cacheUrl = new URL('.cache/layouts.json', root), cache = fs.existsSync(cacheUrl) ? JSON.parse(fs.readFileSync(cacheUrl, 'utf8')) : {};
const read = async (repo, files) => {
  const key = repo + '|' + files.map(f => `${f.path}:${f.size}`).join('|'), L = cache[key] ??= await layout(repo, files.map(f => f.path)), gb = files.reduce((a, f) => a + f.size, 0) / 1e9;
  if (L.unknown.length) throw new Error(`${repo} ${files[0].path}: unknown tensor types ${L.unknown}`);
  if (Math.abs(L.total / gb - 1) > 0.01) throw new Error(`${files[0].path}: header says ${L.total} GB, file is ${gb} GB`);
  return L;
};
// The same for MLX files. Only the lookup table is needed from them: its size decides what can stay on the SSD.
const TABLE = /ngram_embedding\b|engram\.embed\.|multi_head_embedding\.embedding|engram_layer\.lookup_table/;
const again = async f => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i === 6) throw e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); } };
const header = (repo, path) => again(async () => { const u = `https://huggingface.co/${repo}/resolve/main/${path}`, part = async (a, b) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), headers: { range: `bytes=${a}-${b}` } }); if (r.status !== 206) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()); }, n = Number((await part(0, 7)).readBigUInt64LE()); return JSON.parse((await part(8, 7 + n)).toString()); });
const partUrl = new URL('.cache/mlx-parts.json', root), parts = fs.existsSync(partUrl) ? JSON.parse(fs.readFileSync(partUrl, 'utf8')) : {}; // each file's share, so a broken build goes on where it stopped
let queue = Promise.resolve(); // one repository at a time, or Hugging Face answers 504
const readMlx = (repo, files) => { const key = `${repo}|${files.map(f => `${f.path}:${f.size}`).join('|')}`; return queue = queue.then(async () => {
  if (cache[key]) return cache[key]; const map = (await again(() => get(`https://huggingface.co/${repo}/resolve/main/model.safetensors.index.json`))).weight_map, todo = [...new Set(Object.keys(map).filter(k => TABLE.test(k)).map(k => map[k]))]; let tables = 0;
  const one = async path => { const id = `${repo}/${path}:${files.find(f => f.path === path).size}`; if (parts[id] === undefined) { parts[id] = Object.entries(await header(repo, path)).reduce((a, [k, t]) => a + (TABLE.test(k) ? (t.data_offsets[1] - t.data_offsets[0]) / 1e9 : 0), 0); fs.writeFileSync(partUrl, JSON.stringify(parts)); } tables += parts[id]; };
  await Promise.all([0, 1].map(async () => { while (todo.length) await one(todo.shift()); }));
  if (!tables) throw new Error(`${repo}: no lookup table found`); cache[key] = { tables }; fs.writeFileSync(cacheUrl, JSON.stringify(cache)); return cache[key];
}); };
const label = p => /((?:UD-)?(?:IQ|Q)\d\w*|MXFP4\w*|BF16|F16)(?=(?:-\d+-of-\d+)?\.gguf$)/i.exec(p)?.[1];
// Reference models are no longer listed, but their many runs still teach the speed maths what each card and engine can do. They only reach .cache/.
const full = await Promise.all([...cur.models, ...cur.reference.map(m => ({ ...m, ref: true }))].map(async m => {
  const files = (await tree(m.gguf)).filter(f => f.path.endsWith('.gguf') && !/mmproj|(^|\/)mtp|dflash|draft|imatrix/i.test(f.path));
  const by = {}; for (const f of files) { const q = label(f.path); if (q) (by[q] ??= []).push(f); }
  const size = q => { if (!by[q]) throw new Error(`${m.id}: no file for ${q}`); return by[q].reduce((a, f) => a + f.size, 0) / 1e9; };
  const ref = m.quants.find(q => /Q4_K_M|Q4_K_XL|MXFP4|F16/.test(q)), L = await read(m.gguf, by[ref]);
  const s = aa.models[m.id]; if (m.aa && s?.name !== m.aa) throw new Error(`${m.id}: run "pnpm run scores" first`); if (m.epoch && !eci[m.epoch]) throw new Error(`${m.id}: no Epoch entry "${m.epoch}"`);
  // MoE quants often keep the always-read layers near 8 bits whatever the label says, so each listed quant is read from its own header.
  // Dense models have one tensor mix per file, so scaling a single header is enough.
  const own = L.tables || L.experts ? Object.fromEntries(await Promise.all(m.quants.map(async q => [q, await read(m.gguf, by[q])]))) : {};
  const mk = q => {
    const O = own[q], gb = size(q);
    if (O) return { q, gb: r2(gb), bits: r2((O.total - O.tables) * 8e9 / (O.params - O.tableParams)), exps: r2(O.exps), cpuOnly: r2(O.tables + (O.tied ? 0 : O.tok)), readOther: r2(O.readOther), readExps: r2(O.readExps) };
    const fixed = L.tables, k = (gb - fixed) / (L.total - fixed);
    return { q, gb: r2(gb), bits: r2((gb - fixed) * 8e9 / (L.params - L.tableParams)), exps: r2(L.exps * k), cpuOnly: r2(fixed + (L.tied ? 0 : L.tok * k)), readOther: r2(L.readOther * k), readExps: r2(L.readExps * k) };
  };
  const vllm = await Promise.all(Object.entries(m.vllm).map(async ([q, repo]) => {
    const gb = (await tree(repo)).filter(f => f.path.endsWith('.safetensors') && !f.path.includes('/')).reduce((a, f) => a + f.size, 0) / 1e9, k = gb / L.total;
    return { q, repo, gb: r2(gb), exps: r2(L.exps * k), cpuOnly: 0, readOther: r2(L.readOther * k), readExps: r2(L.readExps * k) };
  }));
  const mlx = await Promise.all(Object.entries(m.mlx ?? {}).map(async ([q, repo]) => {
    const files = (await tree(repo)).filter(f => f.path.endsWith('.safetensors') && !f.path.includes('/')), gb = files.reduce((a, f) => a + f.size, 0) / 1e9, { tables } = L.tables ? await readMlx(repo, files) : { tables: 0 }, k = (gb - tables) / (L.total - L.tables);
    return { q, repo, gb: r2(gb), bits: r2((gb - tables) * 8e9 / (L.params - L.tableParams)), exps: r2(L.exps * k), cpuOnly: r2(tables), readOther: r2(L.readOther * k), readExps: r2(L.readExps * k) };
  }));
  const { quants, vllm: _v, mlx: _x, gguf, aa: _a, older, epoch, match: _m, runs: _r, ...rest } = m;
  return { ...rest, gguf, params: L.params, ctx: L.ctx, moe: L.experts > 0, layers: L.layers, kvTok: L.kvTok, kvFixed: r2(L.kvFixed),
    score: s ? { value: s.index, version: aa.version, name: s.name, url: `${aa.source}/models/${s.slug}`, other: s.other } : older ? { ...older, older: true } : null, epoch: epoch ? +eci[epoch].eci : null, quants: quants.map(mk), vllm, mlx,
    all: Object.fromEntries(Object.keys(by).map(q => [q, mk(q)])) };
}));
fs.mkdirSync(new URL('.cache/', root), { recursive: true });
const models = full.filter(m => !m.ref);
fs.writeFileSync(new URL('.cache/models-full.json', root), JSON.stringify(full));
fs.writeFileSync(new URL('data/models.json', root), JSON.stringify({ updated: cur.updated, rule: cur.rule, leftOut: cur.leftOut, index: aa.version, anchors: aa.anchors, models: models.map(({ all, ...m }) => m) }, null, 1));
const bad = full.flatMap(m => [...m.quants, ...m.vllm, ...m.mlx].filter(v => Object.values(v).some(x => typeof x === 'number' && !(x >= 0))).map(v => `${m.id} ${v.q}`));
if (bad.length) throw new Error('bad numbers: ' + bad);
fs.writeFileSync(cacheUrl, JSON.stringify(cache));
for (const m of models) console.log(m.id.padEnd(20), `${(m.params / 1e9).toFixed(1)}B`, 'score', m.score?.value ?? '-', 'kv/1k', (m.kvTok * 1024 / 2 ** 30).toFixed(4), '+', m.kvFixed, '|', m.quants.map(q => `${q.q} ${q.gb.toFixed(1)}GB ${q.bits.toFixed(1)}b read ${(q.readOther + q.readExps).toFixed(2)}`).join(' | '), '| vllm', m.vllm.map(v => `${v.q} ${v.gb.toFixed(1)}`).join(' '), '| mlx', m.mlx.map(v => `${v.q} ${v.gb.toFixed(1)} (table ${v.cpuOnly.toFixed(1)}) ${v.bits}b`).join(' '));
