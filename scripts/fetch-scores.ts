// Downloads the Artificial Analysis Intelligence Index (free API plan) and keeps the entries named in data/curation.json.
// Needs AA_API_KEY, or AA_API_KEY_FILE with the path of a file holding it. The key is never written anywhere.
import fs from 'node:fs';

import { at, read, today } from './files.ts';
import type { CurationFile, Scored, ScoresFile } from './types.ts';

/** A page of the API. */
interface Page {
  intelligence_index_version: string | number;
  pagination: { total_pages: number };
  data: {
    id: string;
    name: string;
    slug: string;
    release_date: string;
    evaluations: { artificial_analysis_intelligence_index: number | null };
  }[];
}

const cur = read<CurationFile>('data/curation.json'),
  key = (
    process.env.AA_API_KEY ??
    (process.env.AA_API_KEY_FILE ? fs.readFileSync(process.env.AA_API_KEY_FILE, 'utf8') : '')
  ).trim();
if (!key) {
  console.error(
    'Set AA_API_KEY first. A free key: https://artificialanalysis.ai/api-key-management-redirect',
  );
  process.exit(1);
}
const page = async (n: number) => {
  const r = await fetch(`https://artificialanalysis.ai/api/v2/language/models/free?page=${n}`, {
    headers: { 'x-api-key': key },
  });
  if (!r.ok) throw new Error(`page ${n}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as Page;
};
const first = await page(1),
  rest = await Promise.all(
    Array.from({ length: first.pagination.total_pages - 1 }, (_, i) => page(i + 2)),
  ),
  all = [first, ...rest].flatMap((p) => p.data);
if (new Set(all.map((m) => m.id)).size !== all.length)
  throw new Error('the same model came back on two pages');
const list = all.map((m) => ({
  name: m.name,
  slug: m.slug,
  released: m.release_date,
  index: m.evaluations.artificial_analysis_intelligence_index,
}));
const version = String(first.intelligence_index_version),
  family = (n: string) => n.replace(/ \([^)]*\)$/, ''),
  scored = list.filter((m): m is Scored => m.index != null),
  pick = (name: string) => {
    const m = scored.find((m) => m.name === name);
    if (!m) throw new Error(`no index for "${name}"`);
    return m;
  };
// A model can be listed once per thinking setting. The one named in the curation is its score, the rest are kept as extra detail.
const models: ScoresFile['models'] = {};
for (const m of [...cur.models, ...cur.waiting]) {
  if (!m.aa) continue;
  const x = pick(m.aa);
  models[m.id] = {
    ...x,
    other: scored
      .filter((o) => o.name !== x.name && family(o.name) === family(x.name))
      .map((o) => ({ name: o.name, index: o.index })),
  };
}
const anchors = cur.anchors
  .map((n) => ({ name: n.replace(', Default Fallback', ''), value: pick(n).index }))
  .sort((a, b) => a.value - b.value);
const file: ScoresFile = {
  source: 'https://artificialanalysis.ai',
  version,
  read: today(),
  models,
  anchors,
};
fs.mkdirSync(at('.cache/'), { recursive: true });
fs.writeFileSync(at('.cache/aa-models.json'), JSON.stringify({ version, list }));
fs.writeFileSync(at('data/scores.json'), JSON.stringify(file, null, 1));
console.log(`Version ${version}: ${list.length} models, ${scored.length} with an index`);
for (const [id, m] of Object.entries(models))
  console.log(
    id.padEnd(22),
    m.index,
    m.name,
    m.other.map((o) => `| ${o.name} ${o.index}`).join(' '),
  );
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const now = [...cur.models, ...cur.waiting]
  .filter((m) => !m.aa)
  .flatMap((m) =>
    scored
      .filter((o) => plain(o.name).includes(plain(m.name)))
      .map((o) => `${m.id}: "${o.name}" ${o.index}`),
  );
if (now.length) console.log('Scored now, add as "aa" in data/curation.json:\n' + now.join('\n'));
