import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { extractText } from '../src/server/extract.js';
import { parseStory } from '../src/parsers/story.js';

describe('pdf extraction', () => {
  it('reads a text-layer PDF and keeps wrapped criteria separate', async () => {
    const buffer = await readFile('examples/US-7-invoice-export.pdf');
    const out = await extractText(buffer, 'application/pdf', 'US-7-invoice-export.pdf');
    assert.equal(out.method, 'pdf');

    const parsed = parseStory(out.text);
    assert.equal(parsed.id, 'US-7');
    assert.equal(parsed.title, 'US-7 Invoice export');
    assert.equal(parsed.acceptanceCriteria.length, 3);
    assert.match(parsed.acceptanceCriteria[0].text, /CSV with one row per invoice is downloaded/);
  });

  it('OCR-reads a scanned PDF that has no text layer', async () => {
    const buffer = await readFile('examples/US-3-scanned-story.pdf');
    const out = await extractText(buffer, 'application/pdf', 'US-3-scanned-story.pdf');
    assert.equal(out.method, 'ocr');
    assert.ok(out.note?.includes('OCR'));

    const parsed = parseStory(out.text);
    assert.equal(parsed.id, 'US-3');
    assert.equal(parsed.acceptanceCriteria.length, 3);
  });

  it('parses bullets written with a typographic bullet glyph', () => {
    const parsed = parseStory(
      [
        'US-9 Notes export',
        '',
        '## Acceptance Criteria',
        '',
        '• Given a note When it is exported Then a PDF is produced',
        '• The export must finish in under 5 seconds',
      ].join('\n'),
    );
    assert.equal(parsed.acceptanceCriteria.length, 2);
    assert.match(parsed.acceptanceCriteria[1].text, /under 5 seconds/);
  });
});
