// Turns HTML into a picture with Takumi, which needs no browser. `image.ts` and `assets.ts` use it.
import fs from 'node:fs';

import { render } from 'takumi-js';

import { filesIn } from './card.ts';
import { at } from './files.ts';

/** Draws at twice the size, so it stays sharp when a site shrinks it. */
export const draw = (html: string, width: number, height: number) =>
  render(html, {
    width: width * 2,
    height: height * 2,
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
