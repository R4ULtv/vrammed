// The site's own pictures as HTML that Takumi can draw: what a link to the site shows, and the icons. `assets.ts` is the command.
// They all share the wall from the logo. It runs the full height, and whatever has to fit pushes against it.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

import { START } from '../src/lib/address.ts';
import { ofMachine, ofModel } from '../src/lib/brands.ts';
import { GOOD, R, index, machineOf, models, picks, vramOf, vramSpan } from '../src/lib/data.ts';
import { K, SCALE, about, inUse, r0, range, rough, speedProof, title } from '../src/lib/format.ts';
import { orders } from '../src/lib/ranking.ts';
import { MAIN } from '../src/lib/run.ts';
import type { InVram, Model } from '../src/lib/types.ts';
import { esc, logo } from './card.ts';
import { at } from './files.ts';

/** The size every site asks for. */
export const [WIDTH, HEIGHT] = [1200, 630];
const [WALL, LEFT, GAP] = [48, 60, 14],
  INSIDE = WIDTH - WALL;
/** The card on the home picture, the same one the site opens with. */
const CARD = START.gpu;

const read = (path: string) => fs.readFileSync(at(path), 'utf8').replaceAll('\r', '');
/** The letters of the logo, without its own wall. */
const word = `<svg class="word" viewBox="0 -67.6 540.4 67.6"><path fill="#f5f5f5" d="${/\bd="([^"]+)"/.exec(read('src/components/Logo.astro'))![1]}"/></svg>`;

const CSS = `
*{box-sizing:border-box;margin:0}
body{position:relative;width:${WIDTH}px;height:${HEIGHT}px;background:#0a0a0a;color:#f5f5f5;font-family:Hanken;font-variant-numeric:tabular-nums;overflow:hidden}
b,p,small{display:block;white-space:nowrap}small{color:#a6a6a6}em{font-style:normal;font-weight:450;color:#a6a6a6}
img{object-fit:contain;flex:none}.tile{border-radius:22%;outline:1.5px solid rgb(245 245 245/.3)}
.wall{position:absolute;top:0;right:0;width:${WALL}px;height:${HEIGHT}px;background:#ff5a1f}
.word{position:absolute;right:${WALL + GAP}px}
.home .word{top:50px;width:${INSIDE - GAP - LEFT}px;height:134px}
.line{position:absolute;left:${LEFT}px;right:${WALL + GAP}px;top:216px;display:flex;align-items:center;justify-content:space-between;font-size:38px;line-height:46px;font-weight:600;letter-spacing:-.015em;white-space:nowrap}
.line span{display:flex;align-items:center;gap:12px}.line img{width:48px;height:32px}
.row{position:absolute;left:0;width:${INSIDE}px;height:92px}
.row i{position:absolute;left:0;top:0;height:92px;border-radius:0 10px 10px 0}.pale{background:#1d1d1d}.full{background:#323232}
.name,.speed{position:absolute;top:0;height:92px;display:flex;align-items:center}.name{left:${LEFT}px;gap:22px}.name img{width:54px;height:54px}
.row b{font-size:34px;line-height:38px;font-weight:640;letter-spacing:-.015em}.row small{font-size:23px;line-height:28px}
.speed{flex-direction:column;align-items:flex-end;justify-content:center}.speed b{font-size:44px;line-height:42px;font-weight:700;letter-spacing:-.025em}.speed b em{font-size:26px;letter-spacing:0}
.model .word{bottom:52px;width:392px;height:49px}
.title{position:absolute;left:${LEFT}px;top:64px;display:flex;align-items:center;gap:30px}.title img{width:104px;height:104px}.title b{font-size:80px;line-height:88px;font-weight:680;letter-spacing:-.03em}.title b.long{font-size:72px}
.ask{position:absolute;left:${LEFT}px;bottom:52px;font-size:34px;line-height:40px;color:#a6a6a6}
.facts{position:absolute;left:${LEFT}px;top:228px;width:${INSIDE - LEFT * 2}px;display:grid;grid-template-columns:230px 1fr 230px;column-gap:48px}
.facts p{font-size:28px;line-height:34px;color:#a6a6a6}.facts b{height:100px;font-size:92px;line-height:100px;font-weight:700;letter-spacing:-.035em}.facts b em{font-size:36px;letter-spacing:0}.facts small{font-size:23px;line-height:30px}
.bar{position:relative;height:14px;margin:10px 0 14px;background:#303030;border-radius:0 4px 4px 0;overflow:hidden}.bar i{position:absolute;left:0;top:0;height:14px;border-radius:0 4px 4px 0;background:var(--tone)}.bar .most{opacity:.4}`;
const sheet = (look: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${CSS}</style></head><body class="${look}"><div class="wall"></div>${word}${body}</body></html>`;

/** The home page: what one common card holds, each model as wide as the VRAM it takes. Only speeds people measured. */
export function homePage(): string {
  const m = machineOf({ ...START, gpu: CARD })!,
    rows = picks
      .flatMap((x) => {
        const o = R.best(x, m, { ...GOOD, eng: MAIN });
        return o && speedProof(o) === 'verified' ? [{ x, o, usd: null }] : [];
      })
      .toSorted(orders.smart)
      .slice(0, 3);
  const row = ({ x, o }: { x: Model; o: InVram }, i: number) => {
    const wide = (gb: number) => r0((gb / o.f.cap) * INSIDE),
      to = wide(o.f.need);
    return `<div class="row" style="top:${290 + i * 102}px"><i class="pale" style="width:${wide(inUse(o.f.need, o.f.cap)[1])}px"></i><i class="full" style="width:${to}px"></i>
<div class="name">${logo(ofModel(x), true)}<div><b>${esc(title(x))}</b><small>${about(o.f.need)} of VRAM</small></div></div>
<div class="speed" style="right:${INSIDE - Math.max(to, 640) + 26}px"><b>~${rough(o.tps)} <em>tok/s</em></b><small>usually ${range(o)}</small></div></div>`;
  };
  return sheet(
    'home',
    `<div class="line"><p>What your hardware can really run</p><span>${logo(ofMachine(m), true)}${esc(m.name.replace('GeForce ', ''))} <em>${m.vram} GB</em></span></div>${rows.map(row).join('')}`,
  );
}

/** A model's page: the three figures at its top. No speed, because that depends on the hardware. */
export function modelPage(x: Model): string {
  const name = title(x),
    needs = x.quants.map((v) => vramOf(x, v));
  const bar = (tone: string, to: number, most = 0) =>
    `<div class="bar" style="--tone:${tone}">${[most, to].map((v, i) => (v ? `<i class="${i ? '' : 'most'}" style="width:${(Math.min(1, v) * 100).toFixed(1)}%"></i>` : '')).join('')}</div>`;
  const fact = (label: string, value: string, drawn: string, note: string) =>
    `<div><p>${label}</p><b>${value}</b>${drawn}<small>${note}</small></div>`;
  const facts = [
    fact(
      'Intelligence',
      x.score ? `${x.score.value}` : '<em>No score</em>',
      bar('#8b7af5', (x.score?.value ?? 0) / SCALE),
      x.score ? `Artificial Analysis ${x.score.older ? x.score.version : index}` : '',
    ),
    fact(
      'VRAM it needs',
      `~${vramSpan(x)} <em>GB</em>`,
      bar('#adadad', Math.min(...needs) / Math.max(...needs), 1),
      x.quants.length > 1 ? 'smallest to largest version' : 'one version',
    ),
    fact('Context', K(x.ctx), bar('#27a5cc', 1), 'the most it can take'),
  ];
  return sheet(
    'model',
    `<div class="title">${logo(ofModel(x), true)}<b class="${name.length > 18 ? 'long' : ''}">${esc(name)}</b></div>
<div class="facts">${facts.join('')}</div>
<p class="ask">What runs it, and how fast</p>`,
  );
}

const icon = read('public/favicon.svg').trim().replace('<svg ', '<svg width="100%" height="100%" ');
/** The icon as a page. Phones round the corners themselves, so theirs is square. */
export const iconPage = (square = false) =>
  `<!doctype html><html lang="en"><body style="margin:0">${square ? icon.replace(' rx="7"', '') : icon}</body></html>`;

/** Every page with a picture, by the file it becomes. */
export const pictures = (): [file: string, html: string][] => [
  ['public/og.png', homePage()],
  ...models.map((x): [string, string] => [`public/og/${x.id}.png`, modelPage(x)]),
];
/** Changes with any figure, name or colour in the pictures. The command keeps it, so a test can tell when they are out of date. */
export const stamp = () =>
  createHash('sha256').update(JSON.stringify(pictures())).digest('hex').slice(0, 16);
