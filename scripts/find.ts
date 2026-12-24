// Hardware, engines and models by the names people type, for the commands.
import { START } from '../src/lib/address.ts';
import { engines, hw, models } from '../src/lib/data.ts';
import { title } from '../src/lib/format.ts';
import type { EngineId, Have, Model } from '../src/lib/types.ts';
import { machineIn } from './machines.ts';

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const only = <T>(l: T[]): T | undefined => (l.length === 1 ? l[0] : undefined);
export const ENGINES = Object.keys(engines.engines) as EngineId[];

/** "basalt", "llama.cpp" or "llamacpp". */
export const engineIn = (word: string): EngineId | undefined =>
  ENGINES.find((e) => [e, engines.engines[e].name].some((n) => plain(n) === plain(word)));

/** "5090", "2x rtx 3090", "rtx-4060-ti-16" or "m5 max 128gb". Throws with what is missing. */
export function hardwareIn(text: string): Have {
  const n = +(/^\s*([1-4]) ?x\s/i.exec(text)?.[1] ?? 1),
    name = text.replace(/^\s*[1-4] ?x\s+/i, '').trim(),
    slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    card =
      hw.gpus.find((g) => g.id === slug) ?? only(hw.gpus.filter((g) => g.id.endsWith(`-${slug}`)));
  if (card) return { ...START, gpu: card.id, n };
  const gb = +(/(\d+) ?gb?\b/i.exec(name)?.[1] ?? 0),
    found = machineIn(hw, name.replaceAll('-', ' '), { mem: gb || null, n }),
    u = found?.unified ? hw.unified.find((x) => x.id === found.id) : undefined;
  if (u) {
    const mem = gb || only(u.memory);
    if (!mem || !u.memory.includes(mem))
      throw new Error(`Say how much memory the ${u.name} has: ${u.memory.join(', ')} GB.`);
    return { ...START, gpu: u.id, n, mem };
  }
  if (found) return { ...START, gpu: found.id, n };
  const near = [...hw.gpus, ...hw.unified].filter((g) =>
    slug.split('-').some((w) => /\d/.test(w) && g.id.split('-').includes(w)),
  );
  throw new Error(
    `"${name}" is not on the list, or could be several.${near.length ? ` Did you mean ${near.map((g) => g.id).join(', ')}?` : ' The names are in data/hardware.json.'}`,
  );
}

/** "qwen4", "glimmer" or "Qwen3.8 27B". Throws when it could be several, or none. */
export function modelIn(text: string): Model {
  const all = models.filter((x) => [x.id, x.name].some((n) => plain(n).includes(plain(text)))),
    x = only(all) ?? all.find((a) => [a.id, title(a)].some((n) => plain(n) === plain(text)));
  if (!x)
    throw new Error(
      all.length
        ? `"${text}" could be ${all.map(title).join(', ')}.`
        : `"${text}" is not on the list. The models are ${models.map(title).join(', ')}.`,
    );
  return x;
}
