import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseStory } from '../src/parsers/story.js';
import { generateTestCases } from '../src/core/generator.js';
import {
  toPlanMarkdown,
  toStrategyMarkdown,
  toTraceabilityCsv,
  toTraceabilityMarkdown,
} from '../src/exporters/documents.js';
import { modelFor } from '../src/exporters/model.js';
import { renderDocCsv } from '../src/exporters/docCsv.js';
import { renderPdf } from '../src/exporters/pdf.js';
import { renderDocx } from '../src/exporters/docx.js';

const story = `# INS-9 Checkout

As a shopper I want to check out so that I can buy items

## Acceptance Criteria

- Given a cart with items When the shopper checks out Then an order is created
- The coupon code must be 4-12 characters
`;

const result = generateTestCases(parseStory(story));

describe('test documents', () => {
  it('maps every acceptance criterion in the traceability matrix', () => {
    const t = result.documents?.traceability;
    assert.ok(t);
    assert.equal(t?.totalCriteria, 2);
    assert.equal(t?.rows.length, 2);
    assert.ok(t?.rows.every((r) => r.covered && r.caseCount > 0));
    assert.equal(t?.coveragePercent, 100);
  });

  it('builds a strategy with levels and types', () => {
    const s = result.documents?.strategy;
    assert.ok(s);
    assert.ok((s?.levels.length ?? 0) > 0);
    assert.ok((s?.types.length ?? 0) > 0);
    assert.ok((s?.entryCriteria.length ?? 0) > 0);
    assert.ok((s?.risks.length ?? 0) > 0);
  });

  it('builds a plan that references the criteria and cases', () => {
    const p = result.documents?.plan;
    assert.ok(p);
    assert.equal(p?.scope.length, 2);
    assert.equal(p?.estimate.cases, result.testCases.length);
    assert.equal(p?.estimate.criteria, 2);
  });

  it('exports strategy, plan, and traceability as markdown and csv', () => {
    assert.match(toStrategyMarkdown(result), /# Test Strategy: .*Checkout/);
    assert.match(toPlanMarkdown(result), /## Exit criteria/);
    assert.match(toTraceabilityMarkdown(result), /\| AC \| Criterion \| Cases/);
    assert.match(toTraceabilityCsv(result), /^AC,Criterion,Test Cases,Types,Count,Covered/);
  });
});

describe('document rendering', () => {
  it('builds a model for every document kind', () => {
    for (const kind of ['cases', 'strategy', 'plan', 'traceability'] as const) {
      const model = modelFor(result, kind);
      assert.ok(model.title.length > 0);
      assert.ok(model.sections.length > 0);
    }
  });

  it('renders a document model to csv', () => {
    const csv = renderDocCsv(modelFor(result, 'plan'));
    assert.match(csv, /^Section,Item,Detail/);
    assert.match(csv, /Objective/);
  });

  it('renders a valid PDF buffer', async () => {
    const buffer = await renderPdf(modelFor(result, 'cases'));
    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 1000);
    assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
  });

  it('renders a valid Word buffer', async () => {
    const buffer = await renderDocx(modelFor(result, 'strategy'));
    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 1000);
    assert.equal(buffer.subarray(0, 2).toString('latin1'), 'PK');
  });
});
