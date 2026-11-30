import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseStory } from '../src/parsers/story.js';
import { generateTestCases } from '../src/core/generator.js';
import { toPlaywrightSpec } from '../src/codegen/playwright.js';
import { seleniumClassName, toSeleniumJava } from '../src/codegen/selenium.js';

const story = `# ACC-5 Transfer funds

As a customer I want to transfer funds so that I can move money

## Acceptance Criteria

- Given two accounts with balance When the customer transfers a valid amount Then the balance is updated
- The transfer amount must be 1-100000
`;

const result = generateTestCases(parseStory(story));

describe('playwright codegen', () => {
  const spec = toPlaywrightSpec(result);

  it('emits a valid spec shape', () => {
    assert.match(spec, /import \{ test, expect \} from '@playwright\/test';/);
    assert.match(spec, /test\.describe\(/);
    assert.match(spec, /await page\.goto/);
  });

  it('emits one test per case with tags and ids', () => {
    const tests = spec.match(/\n  test\(/g) ?? [];
    assert.equal(tests.length, result.testCases.length);
    assert.match(spec, /test\('TC-001 /);
    assert.match(spec, /\/\/ tags: @P0 @positive @AC-1/);
  });

  it('escapes quotes so the file stays syntactically valid', () => {
    assert.doesNotMatch(spec, /test\('[^']*'[^,]/);
  });
});

describe('selenium codegen', () => {
  const java = toSeleniumJava(result);

  it('emits a valid TestNG class', () => {
    const name = seleniumClassName(result);
    assert.match(java, new RegExp(`public class ${name} \\{`));
    assert.match(java, /import org\.testng\.annotations\.Test;/);
    assert.match(java, /@BeforeMethod/);
    assert.match(java, /@AfterMethod/);
  });

  it('emits one method per case', () => {
    const methods = java.match(/@Test\(priority =/g) ?? [];
    assert.equal(methods.length, result.testCases.length);
    assert.match(java, /public void tc001/);
  });

  it('balances braces', () => {
    const open = (java.match(/\{/g) ?? []).length;
    const close = (java.match(/\}/g) ?? []).length;
    assert.equal(open, close);
  });
});
