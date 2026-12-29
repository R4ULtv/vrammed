// The page of one oMLX run. The public list only shows the newest ten for each model and Mac, so runs we already link to are read from their own page once they drop off it.
import type { OmlxRun } from './types.ts';

const strip = (x: string) =>
  x
    .replace(/<[^>]+>/g, ' ')
    .replace(/&middot;/g, '·')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Null if the page has no result for a prompt of 1,024 tokens, the only one we compare. */
export function omlxReport(html: string, id: string, mid: string, hw: string): OmlxRun | null {
  const model = strip(/<h1>(.*?)<\/h1>/s.exec(html)?.[1] ?? ''),
    meta = /<div class="detail-meta">(.*?)<\/div>/s.exec(html)?.[1] ?? '',
    [chip, mem, q] = strip(meta).split(' · '),
    [prompt, , tps] = [...html.matchAll(/<div class="perf-number">(.*?)<\/div>/gs)].map((m) =>
      strip(m[1]).replace(/,/g, ''),
    ),
    at = /data-tip="(\d{4}-\d\d-\d\d)/.exec(meta)?.[1];
  if (!model || !/^M\d/.test(chip) || !(parseInt(mem) > 0) || !q || !at || !prompt)
    throw new Error(`Unrecognised oMLX report ${id}`);
  if (prompt !== '1k' || !(parseFloat(tps) > 0)) return null;
  return {
    id,
    mid,
    hw,
    chip,
    mem: parseInt(mem),
    model,
    q,
    tps: parseFloat(tps),
    how: [...html.matchAll(/<span class="flag-pill">(.*?)<\/span>/gs)]
      .map((m) => strip(m[1]))
      .join(', '),
    at,
  };
}
