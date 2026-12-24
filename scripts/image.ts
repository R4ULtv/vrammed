// Makes an image of what one machine does with one engine, in images/.
//   pnpm run image rtx 5090 basalt qwen4    one model
//   pnpm run image rtx 5090 basalt          all models that fit
//   --dark                                  a dark image instead of a light one
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { render } from 'takumi-js';

import { HEIGHT, WIDTH, cardFor, fileOf, filesIn, pageFor, singleFor, singlePage } from './card.ts';
import { at, message } from './files.ts';
import { ENGINES, engineIn, hardwareIn, modelIn } from './find.ts';

/** Draws at twice the size, so it stays sharp when a site shrinks it. */
const draw = (html: string) =>
  render(html, {
    width: WIDTH * 2,
    height: HEIGHT * 2,
    devicePixelRatio: 2,
    images: filesIn(html).map((src) => ({ src, data: fs.readFileSync(at(`public${src}`)) })),
    fonts: [
      {
        name: 'Hanken',
        data: fs.readFileSync(
          at(
            'node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2',
          ),
        ),
      },
    ],
  });

try {
  const args = process.argv.slice(2),
    flags = args.filter((a) => a.startsWith('--')),
    words = args.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(/\s+/)),
    split = words.findIndex((w) => engineIn(w)),
    e = engineIn(words[split] ?? ''),
    odd = flags.find((f) => f !== '--dark'),
    dark = flags.includes('--dark');
  if (odd) throw new Error(`Unknown option ${odd}. There is only --dark.`);
  if (!e || !split)
    throw new Error(
      `Name the hardware, the engine, and a model if you want just one: pnpm run image rtx 5090 basalt qwen4\nEngines: ${ENGINES.join(', ')}`,
    );
  const have = hardwareIn(words.slice(0, split).join(' ')),
    about = words.slice(split + 1).join(' '),
    x = about ? modelIn(about) : null,
    one = x && singleFor(have, e, x),
    all = x ? null : cardFor(have, e),
    card = one ?? all;
  if (!card) {
    const works = ENGINES.filter((o) => (x ? singleFor(have, o, x) : cardFor(have, o)));
    throw new Error(
      `The site lists nothing for ${x ? `${x.name} on ` : ''}${have.gpu} with ${e}. Engines that work there: ${works.join(', ') || 'none'}.`,
    );
  }
  const file = fileURLToPath(at(`images/${fileOf(card.m, e, x)}${dark ? '-dark' : ''}.png`));
  fs.mkdirSync(at('images/'), { recursive: true });
  fs.writeFileSync(file, await draw(one ? singlePage(one, dark) : pageFor(all!, dark)));
  console.log(file);
} catch (e) {
  console.error(message(e));
  process.exitCode = 1;
}
