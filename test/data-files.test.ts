import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { assert, test } from 'vitest';

import { at } from '../scripts/files.ts';

// A .d.json.ts file promises what is in the JSON next to it, and the type checker believes it without looking. So this writes every file out as code and lets the checker compare the two, misspelt and missing fields included.
test('the data files hold what their types promise', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vrammed-')),
    promised = fs
      .readdirSync(at('data/'))
      .filter((f) => f.endsWith('.d.json.ts'))
      .map((f) => f.replace('.d.json.ts', ''));
  assert.ok(promised.length > 5);
  try {
    const files = promised.map((name) => {
      const type = /import type \{ (\w+) \}/.exec(
          fs.readFileSync(at(`data/${name}.d.json.ts`), 'utf8'),
        )?.[1],
        file = path.join(dir, `${name}.ts`);
      assert.ok(type, name);
      const types = fileURLToPath(at('src/lib/types.ts')).replaceAll('\\', '/'),
        json = fs.readFileSync(at(`data/${name}.json`), 'utf8');
      fs.writeFileSync(
        file,
        `import type { ${type} } from '${types}';\nexport const file: ${type} = ${json};\n`,
      );
      return file;
    });
    const tsrs = fileURLToPath(at('node_modules/tsrs/bin/tsrs')),
      flags = '--ignoreConfig --noEmit --strict --module nodenext --allowImportingTsExtensions';
    const said = await promisify(execFile)(process.execPath, [
      tsrs,
      ...flags.split(' '),
      ...files,
    ]).then(
      () => '',
      (e: { stdout?: string; stderr?: string }) => `${e.stdout}${e.stderr}` || 'no answer',
    );
    assert.strictEqual(said.slice(0, 2000), '');
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}, 30_000);
