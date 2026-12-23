import cal from '../../data/calibration.json' with { type: 'json' }; import { GIB } from './run.mjs';
export const r0 = x => Math.round(x);
/** The amounts of system RAM someone can pick, in GB. */
export const RAM = [16, 32, 48, 64, 96, 128, 192, 256];
export const gb = x => (x < 10 ? x.toFixed(1) : r0(x)) + ' GB';
/** VRAM and RAM in the GB printed on the box (1.074 billion bytes), so a 24 GB card holds 24 GB. */
export const vr = x => gb(x / GIB);
/** VRAM a model takes. We count it from its files; what a card shows in use differs a little, so it never looks exact. */
export const about = x => '~' + vr(x);
/** What people's cards held for a figure of ours: from a little less to a quarter more. `cap`: what the card can use at most. */
export const inUse = (x, cap = Infinity) => cal.memory.range.map(f => Math.min(cap, x * f));
/** A speed at the precision it deserves: two figures, so 347 is 350. */
export const rough = x => (x < 3 ? +x.toFixed(1) : x < 100 ? r0(x) : +x.toPrecision(2)).toLocaleString('en-US');
/** "240 to 440", or nothing when both ends round to the same. */
export const between = (lo, hi) => { const [a, b] = [rough(lo), rough(hi)]; return a === b ? '' : `${a} to ${b}`; };
export const pct = x => r0(x * 100) + '%';
export const K = x => x >= 1e6 ? '1M' : r0(x / 1024) + 'K';
/** A context length rounded down to what someone would type: 859K becomes 850K. `max` is the model's own limit. */
export const upTo = (n, max) => { if (n >= max) return K(max); const k = n / 1024; return (k >= 100 ? Math.floor(k / 10) * 10 : Math.floor(k)) + 'K'; };
/** The context lengths worth showing for a model, at most six, up to its own limit. */
export const lengths = max => [8, 16, 32, 64, 128, 256, 512, 1024].map(k => k * 1024).filter(c => c <= max).slice(-6);
/** A model's name without the "(preview)", which is shown as a tag instead. */
export const title = x => x.name.replace(/ \(preview\)$/, ''), preview = x => title(x) !== x.name;
export const usd = n => n == null ? 'no price' : '$' + n.toLocaleString('en-US');
export const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Every speed carries a ~, measured or not: nobody gets exactly what someone else got. The badge says how far to trust it. */
export const tok = o => `${o.tps < 1 ? 'under 1' : '~' + rough(o.tps)} tok/s`;
/** Where most people land, for the line under a speed. */
export const range = o => between(o.lo, o.hi);
export const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const engine = o => o.name + (o.draft && !['basalt', 'tensorfold'].includes(o.e) ? ' with drafting' : '');
/** Other ways to run a model, named next to the one shown. */
export const others = (quick, full) => [...quick.map(q => ({ q, text: `Faster: ${q.name}, ${tok(q)}${q.f ? '' : ', part in RAM'}` })), ...(full && !quick.some(q => q.e === full.e && !q.f) ? [{ q: full, text: `Smarter: ${full.name}, ${full.v.q}, ${tok(full)}, part in RAM` }] : [])];
/** How far a figure can be trusted, firmest first. Every figure that is not a plain fact carries one of these. */
export const PROOF = {
  verified: { name: 'Verified', short: 'someone ran it', long: 'Measured by people who ran it on this hardware, or scored by Artificial Analysis' },
  published: { name: 'Published', short: 'maker\'s test', long: 'Measured by whoever made the engine or the setup' },
  calculated: { name: 'Calculated', short: 'from file sizes', long: 'Worked out from the size and layout of the model\'s own files' },
  estimate: { name: 'Estimate', short: 'our best guess', long: 'Nobody has measured this, so it is our best guess' },
};
export const speedProof = o => o.basis === 'measured' ? 'verified' : o.basis === 'bench' ? 'published' : 'estimate';
/** Only the version the lab released has a real score. Every compressed one is our conversion. */
export const scoreProof = l => l.basis === 'native' ? 'verified' : 'estimate';
/** What stands behind a speed, to follow its badge. */
export const basis = o => o.basis === 'measured' ? `by ${o.people === 1 ? '1 person' : o.people + ' people'}` : o.basis === 'near' ? 'from another version' : o.basis === 'bench' ? `by ${o.test.by ?? o.name}` : 'from similar setups';
export const keeps = o => o.loss.mid ? `keeps ${o.loss.basis === 'estimated' ? 'about ' : ''}${pct(o.kept)}` : 'full quality';
/** Where one person's figure can be read: their post, report or test. */
export const source = o => o.test?.url ?? o.url ?? null;
/** Published figures for one user, by kind of text. */
export const kinds = t => [['Prose', t.prose], ['Chat', t.chat], ['Code', t.code], ['Structured, like JSON', t.structured]].filter(([, v]) => v).map(([n, v]) => [n, `~${rough(v)}`]);
/** What a full intelligence bar stands for: just above the best model here, and the same everywhere on the site. */
export const SCALE = 40;
/** The same engine in another way, such as without drafting: said in one line under the way shown. */
export const otherWay = (q, shown) => `${tok(q)} ${[q.draft !== shown.draft && (q.draft ? 'with drafting' : 'without drafting'), q.cards !== shown.cards && (q.cards === 1 ? 'on one' : 'on both')].filter(Boolean).join(', ')}, ${basis(q)}`;
/** The line under a score: what the uncompressed model gets, or how much is kept when there is no score. */
export const scoreNote = (x, o) => !x.score ? keeps(o) : (o.loss.basis === 'native' ? 'uncompressed' : `${x.score.value} uncompressed`) + (x.score.older ? `, v${x.score.version}` : '');
