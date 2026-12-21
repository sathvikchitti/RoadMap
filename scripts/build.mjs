import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist', root);
await rm(output, { recursive: true, force: true });
await mkdir(output);

for (const entry of ['index.html', 'src', 'assets']) {
  await cp(new URL(entry, root), new URL(`dist/${entry}`, root), { recursive: true });
}

const overpassMapsKey = process.env.ROADMAP_OVERPASS_MAPS_KEY?.trim();
if (overpassMapsKey) {
  // The Maps-only key must be restricted to the site's allowed referrers.
  await writeFile(new URL('dist/assets/data/search-config.json', root), JSON.stringify({ overpassMapsKey }));
}
