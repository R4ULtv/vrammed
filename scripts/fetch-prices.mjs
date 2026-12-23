// Refreshes data/prices.json from GPU Sold: the median of completed US eBay sales, shipping included.
// They allow quoting prices with a link to the page (https://gpusold.com/about). Two page loads per run, so once a day is plenty.
// Usage: node scripts/fetch-prices.mjs [--accept]   (--accept takes prices that moved more than 35%)
import fs from 'node:fs';
const root = new URL('../', import.meta.url), rd = p => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8')), out = new URL('data/prices.json', root);
const hw = rd('data/hardware.json'), manual = rd('data/prices-manual.json'), old = fs.existsSync(out) ? rd('data/prices.json') : null, accept = process.argv.includes('--accept'), date = new Date().toISOString().slice(0, 10), site = 'https://gpusold.com';
const page = async p => { const r = await fetch(site + p, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`${r.status} ${p}`); return r.text(); };
const text = h => h.replace(/<svg.*?<\/svg>/gs, '').replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), num = s => +s.replace(/[$,]/g, '');
const rows = h => [...h.matchAll(/<tr.*?<\/tr>/gs)].map(m => ({ href: /href="([^"#]+)"/.exec(m[0])?.[1], cells: [...m[0].matchAll(/<t[dh].*?<\/t[dh]>/gs)].map(c => text(c[0])) }));
const [gpuPage, macPage] = await Promise.all(['/prices', '/mac'].map(page));
const sold = (usd, sales, path) => ({ usd, kind: 'sold', ...(sales ? { sales } : {}), source: 'GPU Sold', url: site + path, date });

const cards = Object.fromEntries(rows(gpuPage).filter(r => r.href?.startsWith('/gpu/')).map(r => { const usd = r.cells.find(c => /^\$[\d,]+$/.test(c)); return [r.href.slice(5), usd && sold(num(usd), +r.cells.slice(r.cells.indexOf(usd) + 1).find(c => /^\d+$/.test(c)) || 0, r.href)]; }));
const macs = {}; for (const r of rows(macPage)) if (r.href?.startsWith('/mac/')) for (const m of (r.cells[1] ?? '').matchAll(/(\d+) ?GB \$([\d,]+)/g)) macs[`${r.href.slice(5)}:${m[1]}`] ??= sold(num(m[2]), 0, r.href);

const next = {
  updated: date, currency: 'USD',
  gpus: Object.fromEntries(hw.gpus.map(g => [g.id, (g.sold && cards[g.sold]) || manual.gpus[g.id] || null])),
  unified: Object.fromEntries(hw.unified.flatMap(u => u.memory.map(m => { const k = `${u.id}:${m}`; return [k, (u.id === 'dgx-spark' ? cards['dgx-spark'] : macs[`${u.sold}:${m}`]) || manual.unified[k] || null]; }))),
};
// Guard against a page redesign or a bad day: big jumps keep the old price until someone looks.
let held = 0; for (const group of ['gpus', 'unified']) for (const [id, p] of Object.entries(next[group])) { const o = old?.[group]?.[id]; if (!o) continue; if (!p || (!accept && Math.abs(p.usd / o.usd - 1) > 0.35)) { console.log(`kept old price for ${id}: $${o.usd} (new: ${p ? '$' + p.usd : 'none'})`); next[group][id] = o; held++; } }
const want = hw.gpus.filter(g => g.sold || manual.gpus[g.id]).length, priced = Object.values(next.gpus).filter(Boolean).length; if (priced < want * 0.8) throw new Error(`only ${priced} of ${want} cards priced: the page layout probably changed, nothing saved`); // cards without a "sold" page are listed without a price
fs.writeFileSync(out, JSON.stringify(next, null, 1) + '\n');
console.log(`${priced} of ${want} cards, ${Object.values(next.unified).filter(Boolean).length} of ${Object.keys(next.unified).length} shared-memory machines priced${held ? `, ${held} kept from before` : ''}`);
console.log('no price:', [...Object.entries(next.gpus), ...Object.entries(next.unified)].filter(x => !x[1]).map(x => x[0]).join(', ') || 'none');
