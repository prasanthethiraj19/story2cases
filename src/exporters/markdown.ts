import type { GenerationResult, TestCase } from '../types.js';

export function toMarkdown(result: GenerationResult): string {
  const { story, testCases, stats } = result;
  const lines: string[] = [];

  lines.push(`# Test Cases: ${story.title}`);
  lines.push('');
  lines.push(`- Story: \`${story.id}\``);
  if (story.persona) lines.push(`- Persona: ${story.persona}`);
  if (story.iWant) lines.push(`- Goal: ${story.iWant}`);
  if (story.soThat) lines.push(`- Value: ${story.soThat}`);
  if (story.priority) lines.push(`- Priority: ${story.priority}`);
  if (story.tags.length) lines.push(`- Tags: ${story.tags.map((t) => `\`${t}\``).join(', ')}`);
  lines.push(`- Total cases: **${stats.total}**`);
  lines.push('');

  lines.push('## Summary');
  lines.push('');
  lines.push('| Type | Count |');
  lines.push('| --- | --- |');
  for (const [type, count] of Object.entries(stats.byType)) {
    lines.push(`| ${type} | ${count} |`);
  }
  lines.push('');

  lines.push('## Traceability');
  lines.push('');
  lines.push('| Test Case | AC | Type | Priority | Title |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const tc of testCases) {
    lines.push(`| ${tc.id} | ${tc.acId ?? '-'} | ${tc.type} | ${tc.priority} | ${tc.title} |`);
  }
  lines.push('');

  lines.push('## Details');
  lines.push('');
  for (const tc of testCases) {
    lines.push(...caseToMarkdown(tc));
    lines.push('');
  }

  return lines.join('\n');
}

function caseToMarkdown(tc: TestCase): string[] {
  const out: string[] = [];
  out.push(`### ${tc.id} — ${tc.title}`);
  out.push('');
  out.push(`- Type: \`${tc.type}\``);
  out.push(`- Priority: \`${tc.priority}\``);
  if (tc.acId) out.push(`- Traces to: \`${tc.acId}\``);
  if (tc.tags.length) out.push(`- Tags: ${tc.tags.map((t) => `\`${t}\``).join(', ')}`);
  out.push('');
  out.push('**Preconditions**');
  out.push(tc.preconditions.length ? tc.preconditions.map((p) => `- ${p}`).join('\n') : '- None');
  out.push('');
  out.push('**Steps**');
  out.push('');
  out.push('| # | Action | Expected |');
  out.push('| --- | --- | --- |');
  tc.steps.forEach((s, i) => {
    out.push(`| ${i + 1} | ${s.action} | ${s.expected ?? ''} |`);
  });
  out.push('');
  out.push(`**Expected result:** ${tc.expectedResult}`);
  if (tc.testData) {
    out.push('');
    out.push(`**Test data:** ${Object.entries(tc.testData).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  return out;
}
