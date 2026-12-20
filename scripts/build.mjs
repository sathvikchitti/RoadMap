import { cp, mkdir, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist', root);
await rm(output, { recursive: true, force: true });
await mkdir(output);

for (const entry of ['index.html', 'src', 'assets']) {
  await cp(new URL(entry, root), new URL(`dist/${entry}`, root), { recursive: true });
}
