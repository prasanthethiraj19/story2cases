import type { GenerationResult, TestCase } from '../types.js';

export function toGherkin(result: GenerationResult): string {
  const { story, testCases } = result;
  const lines: string[] = [];
  lines.push(`# language: en`);
  lines.push(`Feature: ${story.title}`);
  if (story.iWant) lines.push(`  # Goal: ${story.iWant}`);
  lines.push('');

  for (const tc of testCases) {
    lines.push(`  @${tc.id} @${tc.type} @${tc.priority}${tc.acId ? ` @${tc.acId}` : ''}`);
    lines.push(`  Scenario: ${tc.title}`);
    if (tc.preconditions.length) {
      lines.push('    Given the following preconditions:');
      for (const p of tc.preconditions) lines.push(`      | ${p} |`);
    }
    lines.push(...stepsToGherkin(tc));
    lines.push(`    Then ${ensureSentence(tc.expectedResult)}`);
    lines.push('');
  }

  return lines.join('\n');
}

function stepsToGherkin(tc: TestCase): string[] {
  const out: string[] = [];
  tc.steps.forEach((step, i) => {
    const when = i === 0 ? 'When' : 'And';
    out.push(`    ${when} ${ensureSentence(step.action)}`);
    if (step.expected) out.push(`    And ${ensureSentence(step.expected)}`);
  });
  return out;
}

function ensureSentence(text: string): string {
  const t = text.trim().replace(/[.\s]+$/, '');
  return t.charAt(0).toLowerCase() + t.slice(1);
}
