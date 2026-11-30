import type { TestCase, UserStory } from '../types.js';

export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

export function resolveApiKey(explicit?: string): string | undefined {
  return explicit ?? process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY;
}

export async function augmentWithLlm(
  story: UserStory,
  existing: TestCase[],
  config: LlmConfig,
): Promise<TestCase[]> {
  const apiKey = resolveApiKey(config.apiKey);
  if (!apiKey) {
    throw new Error('No LLM API key found. Set LLM_API_KEY or OPENAI_API_KEY, or omit --llm.');
  }

  const prompt = buildPrompt(story, existing);
  const res = await fetch(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a senior QA engineer. Return ONLY JSON: {"testCases":[{"title":string,"type":"positive|negative|boundary|security|api|ui|data|accessibility","priority":"P0|P1|P2","preconditions":string[],"steps":[{"action":string,"expected":string}],"expectedResult":string,"tags":string[]}]}. Cover edge cases and negative paths the given scenarios miss. Do not repeat existing titles.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`LLM request failed: ${res.status} ${await res.text()}`);
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content ?? '{}';
  const parsed = safeParse(content);
  const list = Array.isArray(parsed?.testCases) ? parsed.testCases : [];

  return list.map((raw: any) => normalizeCase(raw, story));
}

function buildPrompt(story: UserStory, existing: TestCase[]): string {
  return [
    `Story ${story.id}: ${story.title}`,
    story.iWant ? `Goal: ${story.iWant}` : '',
    story.soThat ? `Value: ${story.soThat}` : '',
    '',
    'Acceptance criteria:',
    ...story.acceptanceCriteria.map((ac) => `- ${ac.id}: ${ac.text}`),
    '',
    'Test cases already generated (do not duplicate):',
    ...existing.map((tc) => `- ${tc.title}`),
    '',
    'Add additional distinct test cases that meaningfully improve coverage.',
  ]
    .filter(Boolean)
    .join('\n');
}

function safeParse(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : {};
  }
}

function normalizeCase(raw: any, story: UserStory): TestCase {
  return {
    id: '',
    storyId: story.id,
    acId: raw?.acId,
    title: String(raw?.title ?? 'Untitled case').trim(),
    type: raw?.type ?? 'positive',
    priority: raw?.priority ?? 'P1',
    preconditions: Array.isArray(raw?.preconditions) ? raw.preconditions.map(String) : [],
    steps: Array.isArray(raw?.steps)
      ? raw.steps.map((s: any) => ({ action: String(s?.action ?? ''), expected: s?.expected ? String(s.expected) : undefined }))
      : [],
    expectedResult: String(raw?.expectedResult ?? ''),
    tags: Array.isArray(raw?.tags) ? raw.tags.map(String) : [],
  };
}
