// The public listings contain the report details and notes together. Keep only
// the fields needed to identify a setup. Never run any JavaScript from the page.
import type { Report } from './types.ts';

interface Listing {
  public_id: string;
  gpu_slug: string | null;
  gpu_count: number;
  family_slug: string;
  family_name: string;
  variant_name: string | null;
  variant_name_raw: string | null;
  parameter_count_b: string | null;
  quant_code: string | null;
  engine_slug: string | null;
  generation_tps: string | null;
  notes: string | null;
  created_at: string;
  features: {
    speculative_decoding?: boolean;
    cpu_offload?: boolean;
    concurrent_requests?: number;
    prompt_tokens?: number;
    input_tokens?: number;
    depth_tokens?: number;
  } | null;
}

function payload(html: string) {
  return [...html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)]
    .map((m) => (JSON.parse(m[1]) as [number, string])[1])
    .join('');
}

/** Some reports give the total of a whole session here. No model reads more than about a million tokens at once, so such a figure says nothing about the prompt. */
const promptOf = (f: NonNullable<Listing['features']>) => {
  const n = f.prompt_tokens ?? f.input_tokens ?? f.depth_tokens;
  return n && n <= 2 ** 20 ? n : undefined;
};

function report(r: Listing): Report[] {
  const f = r.features;
  if (
    !r.gpu_slug ||
    !r.engine_slug ||
    !r.quant_code ||
    !r.generation_tps ||
    !r.notes ||
    r.notes.startsWith('$') ||
    !f ||
    (f.concurrent_requests ?? 1) !== 1 ||
    !Number.isInteger(r.gpu_count) ||
    r.gpu_count < 1
  )
    return [];
  const date = /^\$D(\d{4}-\d\d-\d\d)T/.exec(r.created_at)?.[1];
  if (!date || !/^[0-9a-f-]{36}$/.test(r.public_id))
    throw new Error('Unrecognised llamaperf report');
  return [
    {
      url: 'https://llamaperf.com/report/' + r.public_id,
      engine_slug: r.engine_slug,
      model: [r.family_name, r.variant_name, r.variant_name_raw].filter(Boolean).join(' '),
      model_family_slug: r.family_slug,
      parameters_b: r.parameter_count_b == null ? null : Number(r.parameter_count_b),
      hardware_slug: r.gpu_slug,
      gpu_count: r.gpu_count,
      quant: r.quant_code,
      run_kind: f.speculative_decoding
        ? 'speculative'
        : f.cpu_offload
          ? 'offloaded'
          : f.speculative_decoding === false && f.cpu_offload === false
            ? 'plain'
            : 'unknown',
      off: f.cpu_offload === true,
      prompt: promptOf(f),
      notes: r.notes.replace(/\s+/g, ' '),
      generation_tokens_per_second: Number(r.generation_tps),
      reported_on: date,
    },
  ];
}

export async function publicReports(wanted: Set<string>, page: (url: string) => Promise<string>) {
  const home = 'https://llamaperf.com/';
  const index = /"families":(\[.*?\])/.exec(payload(await page(home)));
  if (!index) throw new Error('Missing llamaperf model list');
  const families = JSON.parse(index[1]) as { id: number; slug: string }[];
  const reports = new Map<string, Report>();
  for (const slug of wanted) {
    const id = families.find((f) => f.slug === slug)?.id;
    if (!id) throw new Error('Missing llamaperf model ' + slug);
    for (let n = 1, pages = 1; n <= pages; n++) {
      const data = payload(await page(home + '?family=' + id + '&page=' + n));
      const match = /"records":(\[.*?\]),"inserts":/s.exec(data);
      const info = /"total":(\d+),"page":(\d+),"pageSize":(\d+)/.exec(data);
      if (!match || !info || +info[2] !== n || !+info[3])
        throw new Error('Missing llamaperf page for ' + slug);
      const rows = JSON.parse(match[1]) as Listing[];
      pages = Math.ceil(+info[1] / +info[3]);
      if (
        rows.length !== Math.min(+info[3], +info[1] - (n - 1) * +info[3]) ||
        rows.some((r) => r.family_slug !== slug)
      )
        throw new Error('Incomplete llamaperf page for ' + slug);
      for (const r of rows.flatMap(report)) reports.set(r.url, r);
    }
  }
  if (!reports.size) throw new Error('No usable llamaperf reports');
  return [...reports.values()];
}
