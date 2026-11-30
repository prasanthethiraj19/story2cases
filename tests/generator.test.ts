import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseStory } from '../src/parsers/story.js';
import { generateTestCases } from '../src/core/generator.js';
import { toCsv } from '../src/exporters/csv.js';
import { toGherkin } from '../src/exporters/gherkin.js';

const story = `# INS-7 — Reset password

As a user
I want to reset my password
So that I can regain access

## Acceptance Criteria

- Given a registered user When they request a reset Then a reset link is emailed
- The new password must be 10-32 characters
`;

describe('parseStory', () => {
  it('extracts id, persona, and gherkin criteria', () => {
    const parsed = parseStory(story);
    assert.equal(parsed.id, 'INS-7');
    assert.equal(parsed.persona, 'user');
    assert.equal(parsed.acceptanceCriteria.length, 2);
    assert.equal(parsed.acceptanceCriteria[0].when, 'they request a reset');
    assert.equal(parsed.acceptanceCriteria[0].then, 'a reset link is emailed');
  });

  it('ignores trailing metadata lines inside the criteria section', () => {
    const parsed = parseStory(`${story}\nTags: auth, ui\nPriority: High\n`);
    assert.equal(parsed.acceptanceCriteria.length, 2);
    assert.ok(parsed.acceptanceCriteria.every((ac) => !/^tags/i.test(ac.text)));
    assert.deepEqual(parsed.tags, ['auth', 'ui']);
  });
});

describe('generateTestCases', () => {
  it('produces positive, negative, and boundary cases with unique ids', () => {
    const { testCases } = generateTestCases(parseStory(story));
    const types = new Set(testCases.map((tc) => tc.type));
    assert.ok(types.has('positive'));
    assert.ok(types.has('negative'));
    assert.ok(types.has('boundary'));
    const ids = testCases.map((tc) => tc.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids[0], 'TC-001');
  });

  it('finds the boundary range from free text', () => {
    const { testCases } = generateTestCases(parseStory(story));
    const boundary = testCases.find((tc) => tc.type === 'boundary');
    assert.ok(boundary);
    assert.equal(boundary?.testData?.min, '10');
    assert.equal(boundary?.testData?.max, '32');
  });
});

describe('exporters', () => {
  it('emits csv header and gherkin feature', () => {
    const result = generateTestCases(parseStory(story));
    assert.match(toCsv(result), /^ID,Story,AC,Title/);
    assert.match(toGherkin(result), /Feature: .*Reset password/);
  });
});
