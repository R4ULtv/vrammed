// Builds data/models.json from data/curation.json + live Hugging Face files + data/scores.json (Artificial Analysis, see fetch-scores.ts).
import fs from 'node:fs';

import type { Model, ModelFile, ModelsFile, Quant, Score } from '../src/lib/types.ts';
import { at, read, readOr } from './files.ts';
import { type Layout, layout } from './gguf-layout.ts';
import type { CurationFile, FullModel, Listed, Reference, ScoresFile } from './types.ts';

/** A file in a Hugging Face repository. */
interface Stored {
  path: string;
  size: number;
}
/** The header of a safetensors file. */
type Tensors = Record<string, { data_offsets: [from: number, to: number] }>;

const cur = read<CurationFile>('data/curation.json'),
  aa = read<ScoresFile>('data/scores.json'),
  r2 = (x: number) => Math.round(x * 1000) / 1000;
/** A model's score on the current index. */
const score = (id: string): Score | null => {
  const s: ScoresFile['models'][string] | undefined = aa.models[id];
  return s
    ? {
        value: s.index,
        version: aa.version,
        name: s.name,
        url: `${aa.source}/models/${s.slug}`,
        other: s.other,
      }
    : null;
};
const get = async (u: string) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return r;
};
const json = async <T>(u: string) => (await (await get(u)).json()) as T;
// A model can start dozens of file listings at once. Keep the queue bounded even
// when several models start together, and retry transient failures.
const listings = Array.from({ length: 5 }, () => Promise.resolve());
const tree = (repo: string) => {
  const task = listings
    .shift()!
    .then(() =>
      again(() =>
        json<Stored[]>(`https://huggingface.co/api/models/${repo}/tree/main?recursive=true`),
      ),
    );
  listings.push(
    task.then(
      () => undefined,
      () => undefined,
    ),
  );
  return task;
};
const csvLine = (l: string) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]);
const [head, ...rows] = (await (await get('https://epoch.ai/data/eci_scores.csv')).text())
  .trim()
  .split(/\r?\n/)
  .map(csvLine);
// Epoch's index only puts models without an Artificial Analysis score in order.
const eci = Object.fromEntries(
  rows.map((r) => {
    const o = Object.fromEntries(head.map((h, i) => [h, r[i]]));
    return [o['Display name'], o];
  }),
);
// Headers are cached by file size, so a rebuild only downloads what changed.
const LAYOUTS = '.cache/layouts.json',
  cache = readOr<Record<string, Layout | { tables: number }>>(LAYOUTS, {}),
  keyOf = (repo: string, files: Stored[]) =>
    `${repo}|${files.map((f) => `${f.path}:${f.size}`).join('|')}`;
const readGguf = async (repo: string, files: Stored[]): Promise<Layout> => {
  const key = keyOf(repo, files),
    known = cache[key],
    L =
      known && 'total' in known
        ? known
        : await layout(
            repo,
            files.map((f) => f.path),
          ),
    gb = files.reduce((a, f) => a + f.size, 0) / 1e9;
  if (L.unknown.length)
    throw new Error(`${repo} ${files[0].path}: unknown tensor types ${L.unknown.join(', ')}`);
  if (Math.abs(L.total / gb - 1) > 0.01)
    throw new Error(`${files[0].path}: header says ${L.total} GB, file is ${gb} GB`);
  cache[key] = L;
  return L;
};
// The same for vLLM and MLX files. Only the lookup table is needed from them: its size decides what can stay outside VRAM.
const TABLE =
  /ngram_embedding\b|engram\.embed\.|multi_head_embedding\.embedding|engram_layer\.lookup_table/;
const again = async <T>(f: () => Promise<T>): Promise<T> => {
  for (let i = 0; ; i++)
    try {
      return await f();
    } catch (e) {
      if (i === 6) throw e;
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
};
const header = (repo: string, path: string) =>
  again(async () => {
    const u = `https://huggingface.co/${repo}/resolve/main/${path}`,
      part = async (a: number, b: number) => {
        const r = await fetch(u, {
          signal: AbortSignal.timeout(20000),
          headers: { range: `bytes=${a}-${b}` },
        });
        if (r.status !== 206) throw new Error(`${r.status} ${u}`);
        return Buffer.from(await r.arrayBuffer());
      },
      n = Number((await part(0, 7)).readBigUInt64LE());
    return JSON.parse((await part(8, 7 + n)).toString()) as Tensors;
  });
const PARTS = '.cache/mlx-parts.json',
  parts = readOr<Record<string, number>>(PARTS, {}); // each file's share, so a broken build goes on where it stopped
let queue: Promise<unknown> = Promise.resolve(); // one repository at a time, or Hugging Face answers 504
const readTables = (repo: string, files: Stored[]) => {
  const key = keyOf(repo, files);
  const mine = queue.then(async (): Promise<{ tables: number }> => {
    if (cache[key]) return cache[key];
    const map = (
        await again(() =>
          json<{ weight_map: Record<string, string> }>(
            `https://huggingface.co/${repo}/resolve/main/model.safetensors.index.json`,
          ),
        )
      ).weight_map,
      todo = [
        ...new Set(
          Object.keys(map)
            .filter((k) => TABLE.test(k))
            .map((k) => map[k]),
        ),
      ];
    let tables = 0;
    const one = async (path: string) => {
      const id = `${repo}/${path}:${files.find((f) => f.path === path)?.size}`;
      if (parts[id] === undefined) {
        parts[id] = Object.entries(await header(repo, path)).reduce(
          (a, [k, t]) => a + (TABLE.test(k) ? (t.data_offsets[1] - t.data_offsets[0]) / 1e9 : 0),
          0,
        );
        fs.writeFileSync(at(PARTS), JSON.stringify(parts));
      }
      tables += parts[id];
    };
    await Promise.all(
      [0, 1].map(async () => {
        while (todo.length) await one(todo.shift()!);
      }),
    );
    if (!tables) throw new Error(`${repo}: no lookup table found`);
    cache[key] = { tables };
    fs.writeFileSync(at(LAYOUTS), JSON.stringify(cache));
    return cache[key];
  });
  queue = mine;
  return mine;
};
const label = (p: string) =>
  /((?:UD-)?(?:IQ|Q)\d\w*|MXFP4\w*|BF16|F16)(?=(?:-\d+-of-\d+)?\.gguf$)/i.exec(p)?.[1];
// Reference models are no longer listed, but their many runs still teach the speed maths what each card and engine can do. They only reach .cache/.
const picked: (Listed | (Reference & { ref: true } & Partial<Omit<Listed, keyof Reference>>))[] = [
  ...cur.models,
  ...cur.reference.map((m) => ({ ...m, ref: true as const })),
];
const full = await Promise.all(
  picked.map(async (m): Promise<FullModel> => {
    const files = (await tree(m.gguf)).filter(
      (f) =>
        f.path.endsWith('.gguf') && !/mmproj|(^|\/)mtp|dflash|dspark|draft|imatrix/i.test(f.path),
    );
    const by: Record<string, Stored[]> = {};
    for (const f of files) {
      const q = label(f.path);
      if (q) (by[q] ??= []).push(f);
    }
    const size = (q: string) => {
      if (!by[q]) throw new Error(`${m.id}: no file for ${q}`);
      return by[q].reduce((a, f) => a + f.size, 0) / 1e9;
    };
    const ref = m.quants.find((q) => /Q4_K_M|Q4_K_XL|MXFP4|F16/.test(q)) ?? m.quants[0];
    if (!by[ref]) throw new Error(`${m.id}: no file to read its make-up from`);
    const L = await readGguf(m.gguf, by[ref]),
      s: ScoresFile['models'][string] | undefined = aa.models[m.id];
    if (m.aa && s?.name !== m.aa) throw new Error(`${m.id}: run "pnpm run scores" first`);
    if (m.epoch && !eci[m.epoch]) throw new Error(`${m.id}: no Epoch entry "${m.epoch}"`);
    // MoE quants often keep the always-read layers near 8 bits whatever the label says, so each listed quant is read from its own header.
    // Dense models have one tensor mix per file, so scaling a single header is enough.
    const own: Record<string, Layout | undefined> = {};
    if (L.tables || L.experts)
      await Promise.all(
        m.quants.map(async (q) => {
          size(q);
          own[q] = await readGguf(m.gguf, by[q]);
        }),
      );
    const mk = (q: string): Quant => {
      const O = own[q],
        gb = size(q);
      if (O)
        return {
          q,
          gb: r2(gb),
          bits: r2(((O.total - O.tables) * 8e9) / (O.params - O.tableParams)),
          exps: r2(O.exps),
          cpuOnly: r2(O.tables + (O.tied ? 0 : O.tok)),
          readOther: r2(O.readOther),
          readExps: r2(O.readExps),
        };
      const fixed = L.tables,
        k = (gb - fixed) / (L.total - fixed);
      return {
        q,
        gb: r2(gb),
        bits: r2(((gb - fixed) * 8e9) / (L.params - L.tableParams)),
        exps: r2(L.exps * k),
        cpuOnly: r2(fixed + (L.tied ? 0 : L.tok * k)),
        readOther: r2(L.readOther * k),
        readExps: r2(L.readExps * k),
      };
    };
    const vllm = await Promise.all(
      Object.entries(m.vllm).map(async ([q, repo]): Promise<ModelFile> => {
        const files = (await tree(repo)).filter(
            (f) => f.path.endsWith('.safetensors') && !f.path.includes('/'),
          ),
          gb = files.reduce((a, f) => a + f.size, 0) / 1e9,
          { tables } = L.tables ? await readTables(repo, files) : { tables: 0 },
          k = (gb - tables) / (L.total - L.tables);
        return {
          q,
          repo,
          gb: r2(gb),
          exps: r2(L.exps * k),
          cpuOnly: r2(tables),
          readOther: r2(L.readOther * k),
          readExps: r2(L.readExps * k),
        };
      }),
    );
    const mlx = await Promise.all(
      Object.entries(m.mlx ?? {}).map(async ([q, repo]): Promise<Quant> => {
        const files = (await tree(repo)).filter(
            (f) => f.path.endsWith('.safetensors') && !f.path.includes('/'),
          ),
          gb = files.reduce((a, f) => a + f.size, 0) / 1e9,
          { tables } = L.tables ? await readTables(repo, files) : { tables: 0 },
          k = (gb - tables) / (L.total - L.tables);
        return {
          q,
          repo,
          gb: r2(gb),
          bits: r2(((gb - tables) * 8e9) / (L.params - L.tableParams)),
          exps: r2(L.exps * k),
          cpuOnly: r2(tables),
          readOther: r2(L.readOther * k),
          readExps: r2(L.readExps * k),
        };
      }),
    );
    const { quants, vllm: _v, mlx: _x, gguf, aa: _a, older, epoch, match: _m, ...rest } = m;
    return {
      ...rest,
      gguf,
      params: L.params,
      ctx: L.ctx,
      moe: L.experts > 0,
      layers: L.layers,
      kvTok: L.kvTok,
      kvFixed: r2(L.kvFixed),
      score: score(m.id) ?? (older ? { ...older, older: true } : null),
      epoch: epoch ? +eci[epoch].eci : null,
      quants: quants.map(mk),
      vllm,
      mlx,
      all: Object.fromEntries(Object.keys(by).map((q) => [q, mk(q)])),
    };
  }),
);
fs.mkdirSync(at('.cache/'), { recursive: true });
const models = full.filter(
    (m): m is FullModel & Pick<Model, 'released' | 'best' | 'why'> => !m.ref,
  ),
  file: ModelsFile = {
    updated: cur.updated,
    rule: cur.rule,
    waiting: cur.waiting.map(({ aa: name, ...m }) => {
      const s = score(m.id);
      if (name && !s) throw new Error(`${m.id}: no score yet, run \`pnpm run scores\` first`);
      return { ...m, score: s };
    }),
    index: aa.version,
    anchors: aa.anchors,
    models: models.map(({ all: _all, ref: _ref, ...m }) => m),
  };
fs.writeFileSync(at('.cache/models-full.json'), JSON.stringify(full));
fs.writeFileSync(at('data/models.json'), JSON.stringify(file, null, 1));
const bad = full.flatMap((m) =>
  [...m.quants, ...m.vllm, ...m.mlx]
    .filter((v) => Object.values(v).some((x) => typeof x === 'number' && !(x >= 0)))
    .map((v) => `${m.id} ${v.q}`),
);
if (bad.length) throw new Error(`bad numbers: ${bad.join(', ')}`);
fs.writeFileSync(at(LAYOUTS), JSON.stringify(cache));
for (const m of models)
  console.log(
    m.id.padEnd(20),
    `${(m.params / 1e9).toFixed(1)}B`,
    'score',
    m.score?.value ?? '-',
    'kv/1k',
    ((m.kvTok * 1024) / 2 ** 30).toFixed(4),
    '+',
    m.kvFixed,
    '|',
    m.quants
      .map(
        (q) =>
          `${q.q} ${q.gb.toFixed(1)}GB ${q.bits.toFixed(1)}b read ${(q.readOther + q.readExps).toFixed(2)}`,
      )
      .join(' | '),
    '| vllm',
    m.vllm.map((v) => `${v.q} ${v.gb.toFixed(1)}`).join(' '),
    '| mlx',
    m.mlx
      .map((v) => `${v.q} ${v.gb.toFixed(1)} (table ${v.cpuOnly.toFixed(1)}) ${v.bits}b`)
      .join(' '),
  );
