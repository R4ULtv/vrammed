// Downloads every public run we can use into .cache/ (kept out of git: some sources state no reuse licence). About two minutes, all sources side by side; the first time about ten, to read each llamaperf report.
// A source that does not answer keeps the copy already saved. Usage: node scripts/fetch-runs.mjs [localmaxxing] [llamaperf] [ggml] [llmspeed] [basalt] [omlx] [open] [summaries] [engines]
import fs from 'node:fs'; import { OPEN, open as readTable } from './open-data.mjs';
const root = new URL('../', import.meta.url), cur = JSON.parse(fs.readFileSync(new URL('data/curation.json', root), 'utf8')), models = [...cur.models, ...cur.reference], only = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms)), get = async (u, o) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; };
fs.mkdirSync(new URL('.cache/', root), { recursive: true });
const save = (name, rows) => { const f = new URL(`.cache/${name}.json`, root), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).length : 0; if (rows.length < old * 0.8) throw new Error(`only ${rows.length} rows, ${old} before`); fs.writeFileSync(f, JSON.stringify(rows)); return `${old} -> ${rows.length}`; };

/** LocalMaxxing: people upload their own runs. Reads the whole list, because asking model by model misses other people's conversions of the same model. */
async function localmaxxing() {
  const api = 'https://www.localmaxxing.com/api/speed-tests', RX = models.map(m => new RegExp(m.match)), byId = new Map(); let bad = 0;
  const slim = r => { const h = r.hardware, e = r.engine, f = r.engineFlags ?? {}; return { id: r.id, user: r.userId, model: r.model.hfId, name: r.model.displayName, cls: h.hwClass, gpu: h.gpuName, n: h.gpuCount, vram: h.vramGb, uma: h.unifiedMemoryGb, chip: h.chipVariant, cpu: h.cpu, ram: h.ramGb, engine: (e.engineName ?? '').toLowerCase(), ver: e.engineVersion, repo: e.engineRepository, q: e.quantization, at: r.createdAt?.slice(0, 10), notes: (r.notes ?? '').slice(0, 300), sha: r.promptSha256?.slice(0, 8), start: (r.promptSample ?? '').replace(/^\[LocalMaxxing[^\]]*\]\s*/, '').slice(0, 40), status: r.status, odd: r.suspiciousReason, acc: f.specMeanAcceptedLength, prefill: r.tokSPrefill, method: f.specMethod, mtp: f.mtpEnabled, gpuLayers: f.gpuLayers, offGb: f.cpuOffloadGb, tps: r.tokSOut, prompt: r.promptTokens ?? 0, out: r.outputTokens ?? 0, ctx: r.contextLength, peak: r.peakVramGb, batch: r.batchSize, conc: f.concurrency, spec: !!(f.specDecoding || f.mtpEnabled || f.specMethod), kv: f.kvCacheDtype, off: !!(f.cpuLayers || f.cpuOffloadGb), flags: `${f.extraFlags ?? ''} ${f.commandSnippet ?? ''}`.slice(0, 900), verified: r.verifiedRun }; };
  const pages = Array.from({ length: Math.ceil((await (await get(`${api}?limit=1`)).json()).total / 100) + 1 }, (_, i) => i);
  await Promise.all([0, 1, 2].map(async () => { while (pages.length && bad < 6) { const p = pages.shift(); try { for (const x of (await (await get(`${api}?limit=100&offset=${p * 100}`)).json()).speedTests) if (RX.some(r => r.test(`${x.model?.hfId} ${x.model?.displayName ?? ''}`.toLowerCase()))) byId.set(x.id, slim(x)); } catch { bad++; pages.push(p); await sleep(2000); } } })); // three at a time, to be polite
  if (pages.length) throw new Error(`${pages.length} pages missing`); return save('runs', [...byId.values()]);
}

/** llamaperf: speeds people posted in public, mostly on Reddit, as structured reports. Uses the query server it offers to tools, slowly: it answers 429 above roughly one request a second. */
async function lpAsk() {
  let id = 0, sid; const rpc = async (method, params) => { const r = await get('https://llamaperf.com/api/mcp/public', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }); sid ??= r.headers.get('mcp-session-id'); const t = await r.text(); return JSON.parse(t.startsWith('{') ? t : t.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('')).result; };
  const ask = async a => { for (let i = 0; ; i++) { await sleep(2000); try { const r = await rpc('tools/call', { name: 'search_reports', arguments: a }); if (r.isError) throw new Error('refused'); return r.structuredContent ?? JSON.parse(r.content[0].text); } catch (e) { if (i === 3) throw e; await sleep(20000); } } };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'benchmark-reader', version: '1.0' } }); return ask;
}
async function llamaperf() {
  const ask = await lpAsk(), out = new Map();
  for (const engine of ['llama-cpp', 'ollama', 'lm-studio']) for (const model of new Set(cur.models.map(m => m.llamaperf).filter(Boolean))) for (let page = 1, total = 1; (page - 1) * 25 < total; page++) { const r = await ask({ model, engine, limit: 25, page }); total = r.total_matching; for (const x of r.reports) out.set(x.url, x); if (!r.reports.length) break; }
  const said = save('llamaperf', [...out.values()]); return `${said}, ${await summaries([...out.values()])} new summaries; other engines ${await engines(ask)}`;
}
/** The same site's reports on the other engines. Few enough to list engine by engine and keep the models we have. */
async function engines(ask) {
  ask ??= await lpAsk(); const out = new Map(), ours = new Set(cur.models.map(m => m.llamaperf).filter(Boolean));
  for (const engine of ['vllm', 'sglang', 'mlx', 'omlx', 'basalt', 'strata']) for (let page = 1, total = 1; (page - 1) * 25 < total; page++) { const r = await ask({ engine, limit: 25, page }); total = r.total_matching; for (const x of r.reports) if (ours.has(x.model_family_slug)) out.set(x.url, x); if (!r.reports.length) break; }
  const said = save('llamaperf-engines', [...out.values()]); console.log('engines', said); return `${said}, ${await summaries([...out.values()])} new summaries`;
}
/** What each report says in words. Only there does it admit to a changed build or to two different cards. Read once per report, then kept. */
async function summaries(reports) {
  const f = new URL('.cache/llamaperf-text.json', root), have = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, todo = reports.filter(r => !have[r.url] && r.generation_tokens_per_second > 0 && r.quant && r.gpu_count <= 2 && r.run_kind !== 'unknown').map(r => r.url), n = todo.length; let bad = 0;
  await Promise.all([0, 1].map(async () => { while (todo.length && bad < 6) { const u = todo.shift(); try { const t = (await (await get(u)).text()).replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' '); have[u] = (/ Summary (.*?)(?= View source| Download this model| Run it yourself|$)/.exec(t)?.[1] ?? t.slice(0, 3000)).slice(0, 3000); fs.writeFileSync(f, JSON.stringify(have)); } catch { bad++; todo.push(u); await sleep(15000); } await sleep(1500); } }));
  return n - todo.length;
}

/** The llama.cpp team's own weekly llama-bench runs on two AMD chips: newest build only, 10 repeats each. */
async function ggml() {
  const bucket = 'https://huggingface.co/api/buckets/ggml-org/install.sh-benches-data/tree?limit=1000', names = Object.fromEntries(models.filter(m => m.ggml).map(m => [m.ggml, m.id])), files = []; let next = bucket;
  while (next) { const r = await get(next); files.push(...await r.json()); next = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get('link') ?? '')?.[1]; }
  const mine = files.filter(f => names[f.path.split('/')[2]] && /\.jsonl$/.test(f.path) && !/-tg\.jsonl$/.test(f.path)), build = p => +p.split('/')[0].slice(1), last = {}; for (const { path } of mine) { const [, hw, m] = path.split('/'); last[hw + m] = Math.max(last[hw + m] ?? 0, build(path)); }
  const jobs = mine.map(f => f.path).filter(p => { const [, hw, m] = p.split('/'); return build(p) === last[hw + m]; }), out = [];
  await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const p = jobs.shift(), [b, chip, m, f] = p.split('/'); for (const l of (await (await get(`https://huggingface.co/buckets/ggml-org/install.sh-benches-data/resolve/${p}`)).text()).trim().split('\n')) { const x = JSON.parse(l); if (x.n_gen === 128 && !x.n_prompt && !x.n_depth && x.flash_attn) out.push({ model: names[m], chip, q: f.replace('.jsonl', ''), tps: x.avg_ts, build: b, at: x.test_time.slice(0, 10) }); } } }));
  return save('ggml', out);
}

/** llm-speed: signed runs, CC BY 4.0. Its guide for tools always names the newest file. */
async function llmspeed() { const u = /https:\/\/llm-speed\.com\/data\/\S+?\.json/.exec(await (await get('https://llm-speed.com/llms.txt')).text())?.[0]; if (!u) throw new Error('dataset link not found'); const d = await (await get(u)).json(); return save('llmspeed', Object.values(d).filter(Array.isArray).sort((a, b) => b.length - a.length)[0]); }

/** Basalt's own repository (MIT): one file for each setup someone submitted, all taken with the same test. GitHub lists each file's hash, so only new and changed ones are read again. */
async function basalt() {
  const f = new URL('.cache/basalt.json', root), have = Object.fromEntries((fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []).map(r => [r.sha, r])), out = [];
  const tree = await (await get('https://api.github.com/repos/jesdga95/basalt/git/trees/main?recursive=1')).json(); if (tree.truncated) throw new Error('file list cut short');
  const jobs = tree.tree.filter(x => /^docs\/community\/runs\/.+\.json$/.test(x.path)); await Promise.all(Array.from({ length: 8 }, async () => { while (jobs.length) { const { path, sha } = jobs.shift(); out.push(have[sha] ?? { sha, path, ...await (await get(`https://raw.githubusercontent.com/jesdga95/basalt/main/${path}`)).json() }); } }));
  return save('basalt', out);
}

/** oMLX's public list of runs on Macs, sent in by the app itself. It holds hundreds of thousands, so this reads only the newest ten for each model and chip that can hold it. It answers 429 above some 20 pages a minute, hence one page every five seconds: about eight minutes. */
async function omlx() {
  const hw = JSON.parse(fs.readFileSync(new URL('data/hardware.json', root), 'utf8')), chips = hw.unified.filter(u => u.vendor === 'apple').map(u => [u.id, /Apple (M\d) ?(.*)/.exec(u.name).slice(1)]), out = new Map(); let bad = 0, last = '';
  const size = m => Math.min(...JSON.parse(fs.readFileSync(new URL('data/models.json', root), 'utf8')).models.find(x => x.id === m.id).quants.map(q => q.gb - q.cpuOnly)), most = Object.fromEntries(hw.unified.map(u => [u.id, Math.max(...u.memory)]));
  const jobs = cur.models.filter(m => m.omlx).flatMap(m => chips.filter(([id]) => size(m) < most[id] || /ultra/.test(id)).map(([id, chip]) => ({ m, id, chip }))), strip = x => x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  while (jobs.length && bad < 5) { const j = jobs.shift(); try {
    const t = await (await get(`https://omlx.ai/benchmarks/performance?${new URLSearchParams({ model: j.m.omlx, device: JSON.stringify(j.chip), context: '1024', hide_specprefill: '1' })}`)).text();
    for (const row of t.slice(t.indexOf('<tbody'), t.indexOf('</tbody')).split('<tr>').slice(1)) { const c = row.split('<td').slice(1).map(x => strip('<td' + x)), id = /performance\/(\w+)"/.exec(row)?.[1]; if (id) out.set(id, { id, mid: j.m.id, hw: j.id, chip: c[1], mem: parseInt(c[2]), model: c[3], q: c[4], tps: parseFloat(c[7].replace(/,/g, '')), how: /accel-mark" data-tip="([^"]*)"/.exec(row)?.[1] ?? '', at: /data-tip="(\d{4}-\d\d-\d\d)/.exec(row)?.[1] }); }
    bad = 0; } catch (e) { bad++; last = e.message; jobs.push(j); await sleep(65000); } await sleep(5000); }
  if (jobs.length) throw new Error(`${jobs.length} pages missing, last answer: ${last}`); return save('omlx', [...out.values()]);
}

/** Tables published under an open licence, listed in open-data.mjs. A publisher that does not answer, or suddenly has far fewer rows, keeps the rows already saved. */
async function open() {
  const f = new URL('.cache/open.json', root), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [], failed = [];
  const parts = await Promise.all(OPEN.map(async o => { const had = old.filter(r => r.src === o.id); try { const now = await readTable(o, get); if (now.length < had.length * 0.8) throw new Error(`only ${now.length} rows, ${had.length} before`); return now; } catch (e) { failed.push(`${o.id} (${e.message})`); return had; } }));
  const said = save('open', parts.flat()); if (failed.length) throw new Error(`${said}, but not ${failed.join(', ')}`); return said;
}

const all = { localmaxxing, llamaperf, ggml, llmspeed, basalt, omlx, open, ...(only.includes('engines') ? { engines: () => engines() } : {}), ...(only.includes('summaries') ? { summaries: () => summaries(JSON.parse(fs.readFileSync(new URL('.cache/llamaperf.json', root), 'utf8'))) } : {}) }, res = await Promise.allSettled(Object.entries(all).filter(([k]) => !only.length || only.includes(k)).map(async ([k, f]) => { try { console.log(k, await f()); } catch (e) { console.error(`${k} failed (${e.message}), kept the saved copy`); throw e; } }));
if (res.some(r => r.status === 'rejected')) process.exitCode = 1;
