import type { GenerationResult, TestCase } from '../types.js';
import { escapeSingle, storyLabel } from './util.js';

export function toPlaywrightSpec(result: GenerationResult): string {
  const { story, testCases, stats } = result;
  const out: string[] = [];
  const label = storyLabel(story.id, story.title);

  out.push("import { test, expect } from '@playwright/test';");
  out.push('');
  out.push(`// Generated from ${label}`);
  out.push(`// ${stats.total} cases across ${story.acceptanceCriteria.length} acceptance criteria.`);
  out.push('// Scaffold: replace each TODO with a real locator and test data before running.');
  if (story.source) out.push(`// Source: ${story.source}`);
  out.push('');
  out.push(`test.describe('${escapeSingle(label)}', () => {`);
  out.push('  test.beforeEach(async ({ page }) => {');
  out.push("    await page.goto('/'); // TODO: base URL and any login step");
  out.push('  });');
  out.push('');

  for (const tc of testCases) {
    out.push(...caseBlock(tc));
    out.push('');
  }

  out.push('});');
  out.push('');
  return out.join('\n');
}

function caseBlock(tc: TestCase): string[] {
  const out: string[] = [];
  const tags = [`@${tc.priority}`, `@${tc.type}`, ...(tc.acId ? [`@${tc.acId}`] : [])];
  out.push(`  // tags: ${tags.join(' ')}`);
  out.push(`  test('${escapeSingle(`${tc.id} ${tc.title}`)}', async ({ page }) => {`);

  if (tc.preconditions.length) {
    out.push('    // Preconditions');
    for (const p of tc.preconditions) out.push(`    // - ${p}`);
  }

  tc.steps.forEach((step, i) => {
    out.push(`    // Step ${i + 1}: ${step.action}`);
    for (const line of actionLines(step.action, step.expected)) out.push(`    ${line}`);
  });

  out.push('    // Expected result');
  out.push(`    await expect(page.getByText('${escapeSingle(tc.expectedResult)}')).toBeVisible(); // TODO`);
  out.push('  });');
  return out;
}

function actionLines(action: string, expected?: string): string[] {
  const a = action.toLowerCase();
  const note = `// TODO: ${action}`;

  if (/reload|re-open|reopen|refresh/.test(a)) {
    return ['await page.reload();', ...assertExpected(expected)];
  }
  if (/navigate|open the|go to|launch|load the|entry point/.test(a)) {
    return [`await page.goto('/'); ${note}`, ...assertExpected(expected)];
  }
  if (/log ?in|sign in|authenticate/.test(a)) {
    return ['await page.goto(\'/login\'); // TODO: sign in as a valid user', ...assertExpected(expected)];
  }
  if (/select|choose/.test(a)) {
    return [`await page.getByLabel('<field>').selectOption('<option>'); ${note}`, ...assertExpected(expected)];
  }
  if (/upload|attach/.test(a)) {
    return [`await page.getByLabel('<field>').setInputFiles('<path>'); ${note}`, ...assertExpected(expected)];
  }
  if (/enter|type|fill|input|provide|leave .* empty/.test(a)) {
    return [`await page.getByLabel('<field>').fill('<value>'); ${note}`, ...assertExpected(expected)];
  }
  if (/click|press|tap|submit|pay/.test(a)) {
    return [`await page.getByRole('button', { name: '<name>' }).click(); ${note}`, ...assertExpected(expected)];
  }
  if (/api|endpoint|request|call the/.test(a)) {
    return [`// API step: ${action}`, "// const res = await request.post('/api/<route>', { data: {} });", ...assertExpected(expected)];
  }
  if (/verify|confirm|expect|check|ensure|re-check|inspect/.test(a)) {
    const target = expected ?? action;
    return [`await expect(page.getByText('${escapeSingle(target)}')).toBeVisible(); // TODO`];
  }
  return [note, ...assertExpected(expected)];
}

function assertExpected(expected?: string): string[] {
  if (!expected) return [];
  return [`await expect(page.getByText('${escapeSingle(expected)}')).toBeVisible(); // TODO`];
}
