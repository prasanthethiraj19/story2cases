import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SAMPLE_STORY_ID,
  SAMPLE_STORY_TEXT,
  buildSampleResult,
  sampleStoryModel,
} from '../src/samples/index.js';
import { renderPdf } from '../src/exporters/pdf.js';

describe('sample story', () => {
  const result = buildSampleResult();

  it('has the documented id and a rich set of criteria', () => {
    assert.equal(result.story.id, SAMPLE_STORY_ID);
    assert.ok(result.story.acceptanceCriteria.length >= 7);
    assert.ok(SAMPLE_STORY_TEXT.includes('Given'));
  });

  it('covers every acceptance criterion', () => {
    const t = result.documents?.traceability;
    assert.ok(t);
    assert.equal(t?.coveragePercent, 100);
    assert.ok((t?.totalCases ?? 0) >= 25);
  });

  it('exercises boundary, payment, search, and upload suites', () => {
    const types = new Set(result.testCases.map((tc) => tc.type));
    assert.ok(types.has('boundary'));
    assert.ok(types.has('security'));
    assert.ok(types.has('api'));
    const titles = result.testCases.map((tc) => tc.title).join(' ');
    assert.match(titles, /payment/i);
    assert.match(titles, /search/i);
    assert.match(titles, /file upload/i);
  });

  it('renders the sample story to a PDF', async () => {
    const buffer = await renderPdf(sampleStoryModel());
    assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(buffer.length > 1500);
  });
});
