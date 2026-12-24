import cal from '../../data/calibration.json' with { type: 'json' };
import { ALWAYS, GIB, tally } from './run.ts';
import type { Loss, Model, Option, Pace, ProofKind, Published, Score, Span } from './types.ts';

export const r0 = (x: number) => Math.round(x);
/** The amounts of system RAM someone can pick, in GB. */
export const RAM = [16, 32, 48, 64, 96, 128, 192, 256];
export const gb = (x: number) => (x < 10 ? x.toFixed(1) : r0(x)) + ' GB';
/** VRAM and RAM in the GB printed on the box (1.074 billion bytes), so a 24 GB card holds 24 GB. */
export const vr = (x: number) => gb(x / GIB);
/** VRAM a model takes. We count it from its files; what a card shows in use differs a little, so it never looks exact. */
export const about = (x: number) => '~' + vr(x);
/** What people's cards held for a figure of ours: from a little less to a quarter more. `cap`: what the card can use at most. */
export const inUse = (x: number, cap = Infinity): Span => {
  const [lo, hi] = cal.memory.range;
  return [Math.min(cap, x * lo), Math.min(cap, x * hi)];
};
/** A speed at the precision it deserves: two figures, so 347 is 350. */
export const rough = (x: number) =>
  (x < 3 ? +x.toFixed(1) : x < 100 ? r0(x) : +x.toPrecision(2)).toLocaleString('en-US');
/** "240 to 440", or nothing when both ends round to the same. */
export const between = (lo: number, hi: number) => {
  const [a, b] = [rough(lo), rough(hi)];
  return a === b ? '' : `${a} to ${b}`;
};
export const pct = (x: number) => r0(x * 100) + '%';
export const K = (x: number) => (x >= 1e6 ? '1M' : r0(x / 1024) + 'K');
/** A context length rounded down to what someone would type: 859K becomes 850K. `max` is the model's own limit. */
export const upTo = (n: number, max: number) => {
  if (n >= max) return K(max);
  const k = n / 1024;
  return (k >= 100 ? Math.floor(k / 10) * 10 : Math.floor(k)) + 'K';
};
/** The context lengths worth showing for a model, at most six, up to its own limit. */
export const lengths = (max: number) =>
  [8, 16, 32, 64, 128, 256, 512, 1024]
    .map((k) => k * 1024)
    .filter((c) => c <= max)
    .slice(-6);
/** A model's name without the "(preview)", which is shown as a tag instead. */
export const title = (x: Pick<Model, 'name'>) => x.name.replace(/ \(preview\)$/, ''),
  preview = (x: Pick<Model, 'name'>) => title(x) !== x.name;
export const usd = (n: number | null | undefined) =>
  n == null ? 'no price' : '$' + n.toLocaleString('en-US');
export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Every speed carries a ~, measured or not: nobody gets exactly what someone else got. The badge says how far to trust it. */
export const tok = (o: Pick<Pace, 'tps'>) => `${o.tps < 1 ? 'under 1' : '~' + rough(o.tps)} tok/s`;
/** Where most people land, for the line under a speed. */
export const range = (o: Pick<Pace, 'lo' | 'hi'>) => between(o.lo, o.hi);
export const day = (d: string) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
/** "Dec 2026". American, because British English shortens September to "Sept". */
export const month = (d: string) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
/** When a model came out, and when its maker last updated it: "Sep 2026, updated Dec 2026". */
export const released = (x: Pick<Model, 'released' | 'updated'>, as = month) =>
  as(x.released) + (x.updated ? `, updated ${as(x.updated)}` : '');
export const engine = (o: Pick<Option, 'e' | 'name' | 'draft'>) =>
  o.name + (o.draft && !ALWAYS.includes(o.e) ? ' with drafting' : '');
/** Other ways to run a model, named next to the one shown. */
export const others = (quick: Option[], full: Option | null): { q: Option; text: string }[] => [
  ...quick.map((q) => ({ q, text: `Faster: ${q.name}, ${tok(q)}${q.f ? '' : ', part in RAM'}` })),
  ...(full && !quick.some((q) => q.e === full.e && !q.f)
    ? [{ q: full, text: `Smarter: ${full.name}, ${full.v.q}, ${tok(full)}, part in RAM` }]
    : []),
];
/** How far a figure can be trusted, firmest first. Every figure that is not a plain fact carries one of these. */
export const PROOF: Record<ProofKind, { name: string; short: string; long: string }> = {
  verified: {
    name: 'Verified',
    short: 'someone ran it',
    long: 'Measured by people who ran it on this hardware, or scored by Artificial Analysis',
  },
  published: {
    name: 'Published',
    short: "maker's test",
    long: 'Measured by whoever made the engine or the setup',
  },
  calculated: {
    name: 'Calculated',
    short: 'from file sizes',
    long: "Worked out from the size and layout of the model's own files",
  },
  estimate: {
    name: 'Estimate',
    short: 'our best guess',
    long: 'Nobody has measured this, so it is our best guess',
  },
};
export const speedProof = (o: Pick<Pace, 'basis'>): ProofKind =>
  o.basis === 'measured' ? 'verified' : o.basis === 'bench' ? 'published' : 'estimate';
/** Only the version the lab released has a real score. Every compressed one is our conversion. */
export const scoreProof = (l: Pick<Loss, 'basis'>): ProofKind =>
  l.basis === 'native' ? 'verified' : 'estimate';
/** What stands behind a speed, to follow its badge. */
export const basis = (o: Option) =>
  o.basis === 'measured'
    ? `by ${o.people === 1 ? '1 person' : o.people + ' people'}`
    : o.basis === 'near'
      ? 'from another version'
      : o.basis === 'bench'
        ? `by ${o.test?.by ?? o.name}`
        : 'from similar setups';
export const keeps = (o: Pick<Option, 'loss' | 'kept'>) =>
  o.loss.mid
    ? `keeps ${o.loss.basis === 'estimated' ? 'about ' : ''}${pct(o.kept)}`
    : 'full quality';
/** Where one person's figure can be read: their post, report or test. */
export const source = (o: Pick<Pace, 'test' | 'url'>) => o.test?.url ?? o.url ?? null;
/** Published figures for one user, by kind of text. */
export const kinds = (t: Published): [name: string, speed: string][] =>
  (
    [
      ['Prose', t.prose],
      ['Chat', t.chat],
      ['Code', t.code],
      ['Structured, like JSON', t.structured],
    ] as const
  ).flatMap(([n, v]) => (v ? [[n, `~${rough(v)}`]] : []));
/** What a full intelligence bar stands for: just above the best score here, and the same everywhere on the site. */
export const SCALE = 45;
/** The same engine in another way, such as without drafting: said in one line under the way shown. */
export const otherWay = (q: Option, shown: Option) =>
  `${tok(q)} ${[q.draft !== shown.draft && (q.draft ? 'with drafting' : 'without drafting'), q.cards !== shown.cards && `on ${tally(q.cards)}`].filter(Boolean).join(', ')}, ${basis(q)}`;
/** The line under a score: what the uncompressed model gets, or how much is kept when there is no score. */
export const scoreNote = (x: { score: Score | null }, o: Pick<Option, 'loss' | 'kept'>) =>
  !x.score
    ? keeps(o)
    : (o.loss.basis === 'native' ? 'uncompressed' : `${x.score.value} uncompressed`) +
      (x.score.older ? `, v${x.score.version}` : '');
