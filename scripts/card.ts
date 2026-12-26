// What goes into an image about one machine and one engine, for one model or for all that fit, as HTML that Takumi can draw. `image.ts` is the command.
import fs from 'node:fs';

import { BRANDS, ofEngine, ofMachine, ofModel } from '../src/lib/brands.ts';
import { GOOD, R, engines, index, machineOf, models, updated } from '../src/lib/data.ts';
import {
  K,
  PROOF,
  RAM,
  SCALE,
  about,
  basis,
  day,
  engine,
  inUse,
  kinds,
  r0,
  range,
  rough,
  scoreProof,
  speedProof,
  title,
  upTo,
  vr,
} from '../src/lib/format.ts';
import { orders } from '../src/lib/ranking.ts';
import { ALWAYS, GIB, MAIN, times } from '../src/lib/run.ts';
import type {
  EngineId,
  Have,
  InRam,
  InVram,
  Machine,
  Model,
  Option,
  ProofKind,
} from '../src/lib/types.ts';
import { at } from './files.ts';

const SITE = 'vrammed.raulcarini.dev';
/** More rows than this cannot be read on a phone. Where more models fit, five leave the figures more room. */
const MOST = 6;
export const [WIDTH, HEIGHT] = [1200, 675];

interface Row {
  x: Model;
  o: InVram;
  usd: null;
}
export interface Card {
  m: Machine;
  e: EngineId;
  /** Fastest first. */
  rows: Row[];
  /** Models that fit too, but did not make it into the image. */
  more: number;
}

/** The models the site lists for this machine and engine, with its usual target. Null when there are none. */
export function cardFor(have: Have, e: EngineId): Card | null {
  const m = machineOf(have);
  if (!m) return null;
  const all = models.flatMap((x): Row[] => {
      const o = R.best(x, m, { ...GOOD, eng: e });
      return o ? [{ x, o, usd: null }] : [];
    }),
    rows = all
      .toSorted(orders.smart)
      .slice(0, all.length > MOST ? MOST - 1 : MOST)
      .toSorted(orders.fast);
  return rows.length ? { m, e, rows, more: all.length - rows.length } : null;
}

const nameOf = (m: Machine) =>
    times(m.count) + m.name.replace('GeForce ', '').replace(/ \d+ GB$/, ''),
  memoryOf = (m: Machine) => `${m.vram} GB${(m.count ?? 1) > 1 ? ' each' : ''}`,
  inside = (m: Machine) => (m.unified ? 'memory' : 'VRAM');
/** What to call the file: "2x-rtx-5090-vllm-qwen4-35b". */
export const fileOf = (m: Machine, e: EngineId, x?: Model | null) =>
  [(m.count ?? 1) > 1 && `${m.count}x`, m.id, m.unified && m.vram, e, x?.id]
    .filter(Boolean)
    .join('-');

// ---- The parts of an image ----

export const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A logo by its address on the site. The command hands Takumi the file itself. */
export const logo = (key: string | undefined, dark: boolean) => {
  const b = key ? BRANDS[key] : undefined;
  if (!b) return '';
  const file = dark && b.dark ? b.file.replace('.', '-dark.') : b.file,
    look = [b.tile && 'tile', b.plate && 'plate'].filter(Boolean).join(' ');
  return `<img class="${look}" src="/brands/${file}" alt="">`;
};
/** The files a page needs, each once: "/brands/qwen.svg". */
export const filesIn = (page: string) => [
  ...new Set([...page.matchAll(/src="(\/brands\/[^"]+)"/g)].map((l) => l[1]!)),
];
const wordmark = /<svg[\s\S]*<\/svg>/
  .exec(fs.readFileSync(at('src/components/Logo.astro'), 'utf8'))![0]
  .replace(/ class=\{[^}]*\}/, '');
/** The name with the address under it, which is set as wide as the name. */
const brand = `<div class="brand">${wordmark}<span>${SITE}</span></div>`;
/** The icon of each badge, from Lucide like the ones in `Proof.svelte`. Speeds are never "calculated". */
const ICONS: Partial<Record<ProofKind, string[]>> = {
  verified: [
    'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76',
    'm16 9-5.5 5.5L8 12',
  ],
  published: [
    'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2',
    'M6.453 15h11.094',
    'M8.5 2h7',
  ],
  estimate: [
    'M5 15a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0',
    'M5 9a6.5 6.5 0 0 1 7 0 6.5 6.5 0 0 0 7 0',
  ],
};
const icon = (kind: ProofKind) =>
  `<svg class="icon" viewBox="0 0 24 24">${(ICONS[kind] ?? []).map((d) => `<path d="${d}"/>`).join('')}</svg>`;

const share = (v: number, max: number) =>
  `${Math.min(100, Math.max(0, (v / max) * 100)).toFixed(1)}%`;
/** The same bar as on the site: solid up to `to`, pale up to `pale`, with a line at `mark`. */
const bar = (tone: string, max: number, to: number, { pale = 0, mark = 0, guess = false } = {}) =>
  `<div class="bar ${tone}">${pale > to ? `<i class="pale" style="width:${share(pale, max)}"></i>` : ''}<i class="${guess ? 'guess' : ''}" style="width:${share(to, max)}"></i>${mark ? `<i class="mark" style="left:${share(mark, max)}"></i>` : ''}</div>`;

const COLOURS = {
  dark: `--back:#0a0a0a;--text:#f5f5f5;--soft:#a6a6a6;--line:#262626;--track:#303030;--score:#8b7af5;--speed:#f0702a;--memory:#adadad;--context:#27a5cc;--edge:rgb(245 245 245/.3);--plate:#fff`,
  light: `--back:#f7f7f7;--text:#141414;--soft:#636363;--line:#dedede;--track:#e5e5e5;--score:#5b3fe0;--speed:#ea580c;--memory:#4d4d4d;--context:#0a88c4;--edge:transparent;--plate:transparent`,
};
const CSS = `
*{box-sizing:border-box;margin:0}
body{width:${WIDTH}px;height:${HEIGHT}px;padding:36px 48px 28px;display:flex;flex-direction:column;background:var(--back);color:var(--text);font-family:Hanken;font-variant-numeric:tabular-nums;--brand:#ff5a1f}
img{object-fit:contain;flex:none}.tile{border-radius:22%;outline:1.5px solid var(--edge)}.plate{background:var(--plate);padding:3px;border-radius:6px}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:32px}.brand{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px;margin-top:6px;font-size:20.4px;line-height:24px;color:var(--soft)}.brand svg{height:26px;color:var(--text)}
h1{display:flex;align-items:center;gap:14px;font-size:46px;line-height:52px;font-weight:650;letter-spacing:-.02em;white-space:nowrap}h1.long{font-size:32px;gap:12px}h1 img{width:auto;max-width:58px;height:42px}h1.long img{height:28px}h1 span{color:var(--soft);font-weight:450}
.sub{margin-top:6px;font-size:22px;line-height:28px;color:var(--soft)}
.rows{flex:1;display:flex;flex-direction:column;margin-top:14px;min-height:0}
.row,.head{display:grid;grid-template-columns:330px 268px repeat(3,minmax(0,1fr));column-gap:22px}
.head{font-size:18px;line-height:24px;color:var(--soft);padding-bottom:6px}
.row{flex:1;align-items:center;border-top:1px solid var(--line);max-height:128px}
.name{display:flex;gap:16px;align-items:center;min-width:0}.name img{width:44px;height:44px}
b{display:block;font-size:27px;line-height:32px;font-weight:620;letter-spacing:-.01em;white-space:nowrap}small{display:block;font-size:17px;line-height:22px;color:var(--soft);white-space:nowrap}
.big{display:flex;align-items:baseline;gap:7px;font-size:40px;line-height:40px;font-weight:680;letter-spacing:-.02em;white-space:nowrap}.big em{font:450 20px/1 Hanken;color:var(--soft);letter-spacing:0}.big em:last-child:not(:only-of-type){margin-left:auto;font-size:18px}
.mid{font-size:30px;line-height:40px;font-weight:620;letter-spacing:-.01em;white-space:nowrap}.mid em{font:450 18px/1 Hanken;color:var(--soft);letter-spacing:0}
.bar{position:relative;height:9px;margin:5px 0 6px;background:var(--track);border-radius:0 3px 3px 0;overflow:hidden}.bar i{position:absolute;inset:0 auto 0 0;background:var(--tone);border-radius:0 3px 3px 0}.bar .pale{opacity:.35}.bar .mark{width:3px;margin-left:-3px;border-radius:0}.guess{mask-image:repeating-linear-gradient(-45deg,#000 0 4px,rgb(0 0 0/.4) 4px 8px)}
.score{--tone:var(--score)}.speed{--tone:var(--speed)}.memory{--tone:var(--memory)}.context{--tone:var(--context)}
.low{font-size:16px}.proof{display:flex;align-items:center;gap:6px;font-size:15.5px;line-height:22px;color:var(--soft);white-space:nowrap;overflow:hidden}.proof span{overflow:hidden;text-overflow:ellipsis}.proof strong{display:inline-flex;align-items:center;gap:5px;flex:none;padding:0 9px 0 6px;height:22px;border-radius:11px;font-size:15px;font-weight:600;border:1px solid transparent}.verified strong{background:var(--text);color:var(--back)}.published strong{color:var(--text);border-color:color-mix(in srgb,var(--text) 40%,transparent)}.estimate strong{border:1px dashed color-mix(in srgb,var(--text) 45%,transparent)}
.icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.tight .row{padding-bottom:3px}.tight .proof{font-size:15px;line-height:18px}.tight .proof strong{height:18px;font-size:13px}.tight .big{font-size:33px;line-height:33px}.tight .mid{font-size:27px;line-height:33px}.tight .bar{height:7px;margin:3px 0 4px}.tight .low{line-height:18px;font-size:15px}
footer{display:flex;justify-content:space-between;gap:24px;padding-top:14px;border-top:1px solid var(--line);font-size:16px;line-height:21px;color:var(--soft);white-space:nowrap}
.one h1{font-size:54px;line-height:60px}.one h1 img{max-width:72px;height:52px}
.setup{display:flex;align-items:center;gap:10px;margin-top:12px;font-size:25px;line-height:32px;color:var(--soft);white-space:nowrap}.setup b{font-size:25px;color:var(--text)}.setup img{width:auto;max-width:40px;height:26px}
section{flex:1;display:grid;grid-template-columns:minmax(0,1fr);column-gap:64px;align-items:start;align-content:center;min-height:0}section.two{grid-template-columns:minmax(0,1fr) 380px}section small{font-size:20px;line-height:26px}
.hero{display:flex;align-items:baseline;gap:16px;font-size:132px;line-height:128px;font-weight:700;letter-spacing:-.04em;white-space:nowrap;margin-left:-6px}.hero em{font:500 38px/1 Hanken;letter-spacing:-.01em;color:var(--soft)}
section>div>.bar{height:16px;margin:10px 0 14px}section .proof{font-size:20px;line-height:28px;gap:10px}section .proof strong{height:28px;border-radius:14px;font-size:18px;padding:0 12px 0 9px}
.kinds{display:flex;gap:28px;margin-top:14px;font-size:20px;line-height:26px;color:var(--soft)}.kinds b{display:inline;font-size:20px;line-height:26px;color:var(--text)}
.others{display:grid;gap:12px}.other{display:flex;gap:14px;align-items:center;color:var(--soft)}.other img{width:32px;height:32px}.other>div{flex:1}.other p{display:flex;justify-content:space-between;font-size:21px;line-height:26px}.other strong{font-weight:620}.other.on,.other.on p{color:var(--text)}.other .bar{height:8px;margin:4px 0 0}
.facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:36px;border-top:1px solid var(--line);padding:16px 0 14px}.facts small{font-size:18px;line-height:24px}
.fact{font-size:42px;line-height:48px;font-weight:660;letter-spacing:-.02em}.fact em{font:450 24px/1 Hanken;color:var(--soft);letter-spacing:0}`;

/** Who stands behind a speed, short enough for one line. */
const by = (o: Option) =>
  basis(o)
    .replace(', each with their own recipe', '')
    .replace('the author of a public recipe', "a recipe's author");
const sheet = (body: string, dark: boolean, look = 'all') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>:root{${COLOURS[dark ? 'dark' : 'light']}}${CSS}</style></head><body class="${look}">${body}</body></html>`;
const foot = (first: string, scored: Model[]) => {
  const older = scored.find((x) => x.score?.older)?.score?.version;
  return `<footer><span>${first} Scores: Artificial Analysis ${older && scored.length === 1 ? older : `${index}${older ? ` (* ${older})` : ''}`}, lowered for compression.</span><span>${day(updated)}</span></footer>`;
};

/** The image of all models, as a page of WIDTH by HEIGHT. */
export function pageFor({ m, e, rows, more }: Card, dark = false): string {
  const name = nameOf(m),
    long = `${name}${memoryOf(m)}${engines.engines[e].name}`.length > 27,
    fastest = Math.max(...rows.map(({ o }) => o.hi)),
    all = rows.length + more;
  const row = ({ x, o }: Row) => {
    const speed = speedProof(o),
      score = scoreProof(o.loss),
      cards = o.cards < (m.count ?? 1) ? `, on ${o.cards} of ${m.count}` : '';
    return `<div class="row">
<div class="name">${logo(ofModel(x), dark)}<div><b>${esc(title(x))}</b><small>${esc(o.v.q)}${o.draft && !ALWAYS.includes(o.e) ? (cards ? ', drafting' : ', with drafting') : ''}${cards}</small></div></div>
<div><div class="big">~${rough(o.tps)}<em>tok/s</em><em>${range(o)}</em></div>${bar('speed', fastest, o.lo, { pale: o.hi, mark: o.tps, guess: speed === 'estimate' })}<div class="proof ${speed}"><strong>${icon(speed)}${PROOF[speed].name}</strong><span>${esc(by(o))}</span></div></div>
<div><div class="mid">${about(o.f.need).replace(' GB', ' <em>GB</em>')}</div>${bar('memory', o.f.cap, o.f.need, { pale: inUse(o.f.need, o.f.cap)[1] })}<small class="low">of ${vr(o.f.cap)} usable</small></div>
<div><div class="mid">${o.score == null ? '<em>No score</em>' : (score === 'estimate' ? '~' : '') + r0(o.score)}</div>${bar('score', SCALE, o.score ?? 0, { pale: x.score?.value, guess: score === 'estimate' })}<small class="low">${x.score && score === 'estimate' ? `${x.score.value} uncompressed` : x.score ? 'uncompressed' : ''}${x.score?.older ? '*' : ''}</small></div>
<div><div class="mid">${o.f.room < x.ctx ? '~' : ''}${upTo(o.f.room, x.ctx)}</div>${bar('context', x.ctx, o.f.room)}<small class="low">${o.f.room < x.ctx ? `its limit is ${K(x.ctx)}` : 'its maximum'}</small></div>
</div>`;
  };
  return sheet(
    `<header><div><h1 class="${long ? 'long' : ''}">${logo(ofMachine(m), dark)}${esc(name)} <span>${memoryOf(m)}</span> <span>+</span> ${logo(ofEngine(e), dark)}${esc(engines.engines[e].name)}</h1>
<p class="sub">${all === 1 ? '1 model fits' : `${all} models fit`} fully in ${inside(m)}, at ${GOOD.tps}+ tok/s with ${K(GOOD.ctx)} of context${more ? `. The ${rows.length} smartest:` : ''}</p></div>${brand}</header>
<div class="rows ${rows.length > 4 ? 'tight' : ''}"><div class="head"><span></span><span>${e === 'basalt' ? 'Speed in a chat' : 'Speed'}</span><span>${m.unified ? 'Memory' : 'VRAM'}</span><span>Intelligence</span><span>Context</span></div>${rows.map(row).join('')}</div>
${foot(
  'One user, short prompt. Pale bar: where most people land.',
  rows.map(({ x }) => x),
)}`,
    dark,
  );
}

// ---- One model ----

export interface Single {
  x: Model;
  m: Machine;
  o: Option;
  /** The same model on other engines of this machine. Only where someone ran or published it. */
  rest: Option[];
}
/** One model on this machine and engine, at any speed. Where it does not fit in VRAM, a run people did with a part of it in RAM, with as much RAM as that takes. */
export function singleFor(have: Have, e: EngineId, x: Model): Single | null {
  const any = { ...GOOD, tps: 0 };
  for (const ram of RAM.filter((g) => g >= have.ram)) {
    const m = machineOf({ ...have, ram });
    if (!m) return null;
    const o: Option | null =
      R.best(x, m, { ...any, eng: e }) ?? R.spilled(x, m, { ...any, eng: e });
    if (!o) continue;
    const real = [...R.perEngine(x, m, any), ...R.perEngineRam(x, m, any)]
      .filter((q) => q.e !== e && !q.f === !o.f && speedProof(q) !== 'estimate')
      .toSorted((a, b) => b.tps - a.tps)
      .filter((q, i, l) => l.findIndex((a) => a.e === q.e) === i);
    // The one most people run always has a place
    const rest = [...real.filter((q) => q.e === MAIN), ...real.filter((q) => q.e !== MAIN)];
    return { x, m, o, rest: rest.slice(0, 3) };
  }
  return null;
}

/** The RAM to plan for, in the sizes it is sold in. */
const ramFor = (o: InRam) => RAM.find((g) => g >= o.ram / GIB + 4) ?? RAM.at(-1)!;

/** The image of one model, as a page of WIDTH by HEIGHT. */
export function singlePage({ x, m, o, rest }: Single, dark = false): string {
  const speed = speedProof(o),
    score = scoreProof(o.loss),
    top = Math.max(o.hi, ...rest.map((q) => q.tps)),
    texts = o.test ? kinds(o.test) : [],
    cards = o.cards < (m.count ?? 1) ? `, on ${o.cards} of ${m.count}` : '';
  const line = (q: Option, on: boolean) =>
    `<div class="other${on ? ' on' : ''}">${logo(ofEngine(q.e), dark)}<div><p><span>${esc(q.name)}</span><strong>~${rough(q.tps)}</strong></p>${bar(on ? 'speed' : 'memory', top, q.tps)}</div></div>`;
  const fact = (label: string, value: string, drawn: string, note: string) =>
    `<div><small>${label}</small><div class="fact">${value}</div>${drawn}<small>${note}</small></div>`;
  const facts = [
    o.f
      ? fact(
          m.unified ? 'Memory' : 'VRAM',
          about(o.f.need).replace(' GB', ' <em>GB</em>'),
          bar('memory', o.f.cap, o.f.need, { pale: inUse(o.f.need, o.f.cap)[1] }),
          `of ${vr(o.f.cap)} usable, with ${K(GOOD.ctx)} of context`,
        )
      : fact(
          'System RAM',
          `${ramFor(o)} <em>GB</em>`,
          bar('memory', ramFor(o), o.ram > 2 ? o.ram / GIB : 0),
          // Under 2 GB the figure is too rough to name, and the site says "Some"
          o.ram > 2 ? `the model takes ${about(o.ram)}, on top of VRAM` : 'on top of VRAM',
        ),
    fact(
      'Intelligence',
      o.score == null ? '<em>No score</em>' : `${score === 'estimate' ? '~' : ''}${r0(o.score)}`,
      bar('score', SCALE, o.score ?? 0, { pale: x.score?.value, guess: score === 'estimate' }),
      x.score && score === 'estimate' ? `${x.score.value} uncompressed` : 'uncompressed',
    ),
    fact(
      'Context',
      o.f ? `${o.f.room < x.ctx ? '~' : ''}${upTo(o.f.room, x.ctx)}` : K(x.ctx),
      bar('context', x.ctx, o.f?.room ?? x.ctx),
      !o.f
        ? 'model limit, not tested here'
        : o.f.room < x.ctx
          ? `its limit is ${K(x.ctx)}`
          : 'its maximum',
    ),
  ];
  return sheet(
    `<header><h1>${logo(ofModel(x), dark)}${esc(title(x))}</h1>${brand}</header>
<p class="setup">${logo(ofMachine(m), dark)}<b>${esc(nameOf(m))}</b><span>${memoryOf(m)}</span><span>+</span>${logo(ofEngine(o.e), dark)}<b>${esc(engine(o))}</b><span>${esc(o.v.q)}${cards}</span></p>
<section class="${rest.length ? 'two' : ''}"><div><small>${o.e === 'basalt' ? 'Speed in a chat' : 'Speed'}${o.f ? '' : ', partly in system RAM'}</small>
<div class="hero">~${rough(o.tps)}<em>tok/s</em></div>${bar('speed', top, o.lo, { pale: o.hi, mark: o.tps, guess: speed === 'estimate' })}
<div class="proof ${speed}"><strong>${icon(speed)}${PROOF[speed].name}</strong><span>${esc(by(o))}${range(o) ? `, usually ${range(o)}` : ''}</span></div>
${texts.length > 1 ? `<p class="kinds">${texts.map(([n, v]) => `<span>${n.replace(', like JSON', '')} <b>${v}</b></span>`).join('')}</p>` : ''}</div>
${
  rest.length
    ? `<div class="others"><small>On the same ${m.unified ? 'machine' : 'hardware'}</small>${[
        o,
        ...rest,
      ]
        .toSorted((a, b) => b.tps - a.tps)
        .map((q) => line(q, q === o))
        .join('')}</div>`
    : ''
}</section>
<div class="facts">${facts.join('')}</div>
${foot('One user, short prompt. Pale bar: where most people land.', [x])}`,
    dark,
    'one',
  );
}
