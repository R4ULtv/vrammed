// Downloads the Artificial Analysis Intelligence Index (free API plan) and keeps the entries named in data/curation.json.
// Needs AA_API_KEY, or AA_API_KEY_FILE with the path of a file holding it. The key is never written anywhere.
import fs from 'node:fs';
const root = new URL('../', import.meta.url), cur = JSON.parse(fs.readFileSync(new URL('data/curation.json', root), 'utf8')), key = (process.env.AA_API_KEY ?? (process.env.AA_API_KEY_FILE ? fs.readFileSync(process.env.AA_API_KEY_FILE, 'utf8') : '')).trim();
if (!key) { console.error('Set AA_API_KEY first. A free key: https://artificialanalysis.ai/api-key-management-redirect'); process.exit(1); }
const page = async n => { const r = await fetch(`https://artificialanalysis.ai/api/v2/language/models/free?page=${n}`, { headers: { 'x-api-key': key } }); if (!r.ok) throw new Error(`page ${n}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const first = await page(1), rest = await Promise.all(Array.from({ length: first.pagination.total_pages - 1 }, (_, i) => page(i + 2))), all = [first, ...rest].flatMap(p => p.data);
if (new Set(all.map(m => m.id)).size !== all.length) throw new Error('the same model came back on two pages');
const list = all.map(m => ({ name: m.name, slug: m.slug, released: m.release_date, index: m.evaluations.artificial_analysis_intelligence_index }));
const version = String(first.intelligence_index_version), family = n => n.replace(/ \([^)]*\)$/, ''), pick = name => { const m = list.find(m => m.name === name); if (m?.index == null) throw new Error(`no index for "${name}"`); return m; };
// A model can be listed once per thinking setting. The one named in the curation is its score, the rest are kept as extra detail.
const models = Object.fromEntries(cur.models.filter(m => m.aa).map(m => { const x = pick(m.aa); return [m.id, { ...x, other: list.filter(o => o.index != null && o.name !== x.name && family(o.name) === family(x.name)).map(o => ({ name: o.name, index: o.index })) }]; }));
const anchors = cur.anchors.map(n => ({ name: n.replace(', Default Fallback', ''), value: pick(n).index })).sort((a, b) => a.value - b.value);
fs.mkdirSync(new URL('.cache/', root), { recursive: true }); fs.writeFileSync(new URL('.cache/aa-models.json', root), JSON.stringify({ version, list }));
fs.writeFileSync(new URL('data/scores.json', root), JSON.stringify({ source: 'https://artificialanalysis.ai', version, read: new Date().toISOString().slice(0, 10), models, anchors }, null, 1));
console.log(`Version ${version}: ${list.length} models, ${list.filter(m => m.index != null).length} with an index`); for (const [id, m] of Object.entries(models)) console.log(id.padEnd(22), m.index, m.name, m.other.map(o => `| ${o.name} ${o.index}`).join(' '));
const now = cur.models.filter(m => !m.aa).flatMap(m => list.filter(o => o.index != null && o.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(m.name.toLowerCase().replace(/[^a-z0-9]/g, ''))).map(o => `${m.id}: "${o.name}" ${o.index}`)); if (now.length) console.log('Scored now, add as "aa" in data/curation.json:\n' + now.join('\n'));
