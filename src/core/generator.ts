import { generateFromStory } from './heuristics.js';
import { buildTestDocuments } from './documents.js';
import type { GenerationResult, TestCase, UserStory } from '../types.js';
import { normalize, pad, uniqueBy } from '../util.js';

export interface GenerateOptions {
  extraCases?: TestCase[];
  generator?: string;
}

export function generateTestCases(story: UserStory, opts: GenerateOptions = {}): GenerationResult {
  const all = [...generateFromStory(story), ...(opts.extraCases ?? [])];
  const deduped = uniqueBy(all, (tc) => normalize(tc.title));
  const testCases = deduped.map((tc, i) => ({ ...tc, id: `TC-${pad(i + 1)}` }));

  const byType: Record<string, number> = {};
  for (const tc of testCases) {
    byType[tc.type] = (byType[tc.type] ?? 0) + 1;
  }

  return {
    story,
    testCases,
    stats: {
      total: testCases.length,
      byType,
      generatedAt: new Date().toISOString(),
      generator: opts.generator ?? 'story2cases-heuristics',
    },
    documents: buildTestDocuments(story, testCases),
  };
}
