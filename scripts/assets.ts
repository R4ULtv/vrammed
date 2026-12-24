// Draws the site's own pictures from the logo and the current data: what a link to a page shows, and the icons made from public/favicon.svg.
//   pnpm run assets
import fs from 'node:fs';

import { render } from 'takumi-js';

import { draw } from './draw.ts';
import { at } from './files.ts';
import { HEIGHT, WIDTH, iconPage, pictures, stamp } from './pictures.ts';

const save = (file: string, data: Uint8Array | string) => {
  fs.writeFileSync(at(file), data);
  console.log(file);
};

fs.rmSync(at('public/og/'), { recursive: true, force: true }); // so a model that left the list leaves no picture
fs.mkdirSync(at('public/og/'));
for (const [file, html] of pictures()) save(file, await draw(html, WIDTH, HEIGHT));
save('public/apple-touch-icon.png', await render(iconPage(true), { width: 180, height: 180 }));
save('public/favicon.ico', await render(iconPage(), { width: 32, height: 32, format: 'ico' }));
save('data/pictures.json', `${JSON.stringify({ stamp: stamp() }, null, 2)}\n`);
