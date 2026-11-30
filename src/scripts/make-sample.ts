import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { renderPdf } from '../exporters/pdf.js';
import { SAMPLE_STORY_ID, sampleStoryModel } from '../samples/index.js';

const outDir = join(process.cwd(), 'examples');
await mkdir(outDir, { recursive: true });
const buffer = await renderPdf(sampleStoryModel());
const file = join(outDir, `${SAMPLE_STORY_ID}-sample-story.pdf`);
await writeFile(file, buffer);
console.log(`Wrote ${file} (${buffer.length} bytes)`);
