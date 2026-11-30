import type { GenerationResult } from '../types.js';
import { csvEscape } from '../util.js';

export function toCsv(result: GenerationResult): string {
  const header = [
    'ID',
    'Story',
    'AC',
    'Title',
    'Type',
    'Priority',
    'Preconditions',
    'Steps',
    'Test Data',
    'Expected Result',
    'Tags',
  ];

  const rows = result.testCases.map((tc) => [
    tc.id,
    tc.storyId,
    tc.acId ?? '',
    tc.title,
    tc.type,
    tc.priority,
    tc.preconditions.join(' | '),
    tc.steps
      .map((s, i) => `${i + 1}. ${s.action}${s.expected ? ` => ${s.expected}` : ''}`)
      .join(' || '),
    tc.testData ? Object.entries(tc.testData).map(([k, v]) => `${k}=${v}`).join('; ') : '',
    tc.expectedResult,
    tc.tags.join(', '),
  ]);

  return [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
}
