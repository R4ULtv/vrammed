import fs from 'node:fs';

import { assert, test } from 'vitest';

import drawn from '../data/pictures.json' with { type: 'json' };
import { filesIn } from '../scripts/card.ts';
import { pictures, stamp } from '../scripts/pictures.ts';

test('every page has a picture, drawn from the current figures', () => {
  for (const [file, html] of pictures()) {
    assert.ok(fs.existsSync(file), `${file} is missing: pnpm run assets`);
    assert.notMatch(html, /undefined|NaN|null/, file);
    for (const f of filesIn(html)) assert.ok(fs.existsSync(`public${f}`), f);
  }
  assert.strictEqual(
    fs.readdirSync('public/og').length,
    pictures().length - 1,
    'a picture is left over: pnpm run assets',
  );
  assert.strictEqual(drawn.stamp, stamp(), 'the pictures are out of date: pnpm run assets');
});
