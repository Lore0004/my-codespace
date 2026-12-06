import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pagesAssets } from './server.mjs';

const output = fileURLToPath(new URL('dist-pages/', import.meta.url));
await rm(output, { recursive: true, force: true });
for await (const [path, bytes] of pagesAssets()) {
  const file = join(output, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}
await writeFile(join(output, '.nojekyll'), '');
console.log('Built GitHub Pages assets in dist-pages/');
