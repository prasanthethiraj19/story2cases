import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Vercel's static output directory is `public/`. The UI lives in `web/`, so the
// build mirrors it there. `web/` stays the single source of truth.
const root = process.cwd();
const src = join(root, 'web');
const dest = join(root, 'public');

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
await cp(src, dest, { recursive: true });

console.log('Copied web/ to public/');
