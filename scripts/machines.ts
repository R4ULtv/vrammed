// Finds the listed card or computer behind whatever name a source uses: "RTX 5090 Laptop GPU", "2x Zotac RTX 3090", "Apple M5 Max (40-core GPU)".
import type { Gpu, HardwareFile } from '../src/lib/types.ts';
import type { FoundMachine } from './types.ts';

const CHIP: [RegExp, string][] = [
  [/395|ai max\+? ?39|38[58]\b|strix halo|gfx1151/i, 'strix-halo'],
  [/gb10|gx10|dgx spark|grace blackwell/i, 'dgx-spark'],
  ...[
    'm5 ultra',
    'm5 max',
    'm5 pro',
    'm4 max',
    'm4 pro',
    'm3 ultra',
    'm2 ultra',
    'm2 max',
    'm2 pro',
    'm1 ultra',
    'm1 max',
    'm6',
    'm4',
  ].map((n): [RegExp, string] => [
    new RegExp(`\\b${n}\\b(?! (max|pro|ultra))`, 'i'),
    n.replace(' ', '-'),
  ]),
];
export const chipOf = (t: string | null | undefined) =>
  CHIP.find(([x]) => x.test(t ?? ''))?.[1] ?? null;
/** Letters and digits only, without the words some people add and others leave out. */
export const norm = (s: string | null | undefined) =>
  (s ?? '')
    .toLowerCase()
    .replace(
      /geforce|radeon|intel|nvidia|amd|workstation edition|max-q|\bgpu\b|\d+ ?gb|[^a-z0-9]/g,
      '',
    );
/** The card of an upload that states its name and memory. Some people give the total of all their cards. */
export const cardOf = (
  gpus: Gpu[],
  { gpu, vram, n }: { gpu?: string | null; vram: number | null; n?: number | null },
) => {
  if (vram == null) return null;
  const same = gpus.filter((g) => norm(g.name) === norm(gpu)),
    count = n ?? 1;
  return (
    same.find((g) => Math.abs(g.vram - vram) <= 1) ??
    (count > 1 ? same.find((g) => Math.abs(g.vram * count - vram) <= count) : null) ??
    null
  );
};

/** How many, where it is said in words. */
const COUNT: [RegExp, number][] = [
  [/\b(four|quad)\b/i, 4],
  [/\b(three|triple)\b/i, 3],
  [/\b(dual|two|pair)\b/i, 2],
];
const WORDS = (s: string) =>
  (
    ' ' +
    s
      .toLowerCase()
      .replace(
        /geforce|radeon|intel|nvidia|amd|blackwell|generation|workstation edition|max-q|\bgpu\b|\(tm\)|\(r\)/g,
        ' ',
      )
      .replace(/(\d)(ti|super|xtx|xt|gre)\b/g, '$1 $2')
      .replace(/[^a-z0-9.]+/g, ' ') +
    ' '
  ).replace(/ +/g, ' ');
/** Reads a free-text description. Null when it names no listed machine, two different ones, or a variant we do not list. */
export function machineIn(
  hw: HardwareFile,
  text: string,
  { mem = null, n = null }: { mem?: number | null; n?: number | null } = {},
): FoundMachine | null {
  const count =
      n ??
      +(
        /(?<![\d.])(\d{1,2}) ?[x×](?= ?[a-z])/i.exec(text)?.[1] ??
        /(?<![a-z])[x×] ?(\d{1,2})\b(?! ?gi?b)/i.exec(text)?.[1] ??
        COUNT.find(([x]) => x.test(text))?.[1] ??
        1
      ),
    chip = chipOf(text),
    eGpu = /\begpu\b/i.test(text),
    t = WORDS(text.replace(/\d+(\.\d+)? ?gi?b\b/gi, ' '));
  const names = hw.gpus
      .map((g) => ({ g, k: WORDS(g.name.replace(/ \d+ GB$/, '')) }))
      .filter((x) => t.includes(x.k))
      .sort((a, b) => b.k.length - a.k.length),
    k = names[0]?.k;
  if (k && names.some((x) => !k.includes(x.k.trimEnd()))) return null; // two different cards
  if (chip) {
    if (k || eGpu) return null;
    const u = hw.unified.find((x) => x.id === chip);
    if (!u) return null;
    const each = mem && chip === 'dgx-spark' ? 128 : mem;
    return { id: u.id, unified: true, mem: each ?? u.memory.at(-1)!, n: count };
  }
  if (
    !k ||
    eGpu ||
    / (laptop|mobile|sff|server edition|d|modded) /.test(t.replace(k, ' ')) ||
    new RegExp(`${k.trim()} (ti|super|xt|xtx|gre|ada|pro)\\b`).test(t)
  )
    return null;
  const gb = +(/(\d+)(?:\.\d+)? ?gi?b\b/i.exec(text)?.[1] ?? 0),
    same = names.filter((x) => x.k === k).map((x) => x.g),
    fits = (v: number | null) =>
      same.find((g) => v && (Math.abs(g.vram - v) <= 1 || Math.abs(g.vram * count - v) <= 2)),
    g = fits(gb) ?? fits(mem) ?? (same.length === 1 && !gb && !mem ? same[0] : null);
  return g ? { id: g.id, unified: false, mem: g.vram, n: count } : null;
}
