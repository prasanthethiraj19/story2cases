import type { GenerationResult } from '../types.js';

export type DocBlock =
  | { type: 'para'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface DocSection {
  heading: string;
  blocks: DocBlock[];
}

export interface DocModel {
  title: string;
  meta: string[];
  sections: DocSection[];
}

export function strategyModel(result: GenerationResult): DocModel {
  const { story, stats, documents } = result;
  const s = documents?.strategy;

  const meta = [
    `Story: ${story.id}`,
    story.priority ? `Priority: ${story.priority}` : '',
    `Test cases: ${stats.total}`,
    `Acceptance criteria: ${story.acceptanceCriteria.length}`,
    `Generated: ${stats.generatedAt} (${stats.generator})`,
  ].filter(Boolean);

  if (!s) return { title: `Test Strategy: ${story.title}`, meta, sections: [] };

  return {
    title: `Test Strategy: ${story.title}`,
    meta,
    sections: [
      { heading: 'Objective', blocks: [{ type: 'para', text: s.objective }] },
      { heading: 'Scope', blocks: [{ type: 'bullets', items: s.scope }] },
      { heading: 'Out of scope', blocks: [{ type: 'bullets', items: s.outOfScope }] },
      {
        heading: 'Test levels',
        blocks: [
          {
            type: 'table',
            headers: ['Level', 'Focus', 'Types', 'Cases'],
            rows: s.levels.map((l) => [l.level, l.focus, l.types.join(', '), String(l.caseCount)]),
          },
        ],
      },
      {
        heading: 'Test types',
        blocks: [
          {
            type: 'table',
            headers: ['Type', 'Description', 'Cases'],
            rows: s.types.map((t) => [t.type, t.description, String(t.caseCount)]),
          },
        ],
      },
      { heading: 'Environments', blocks: [{ type: 'bullets', items: s.environments }] },
      { heading: 'Tools', blocks: [{ type: 'bullets', items: s.tools }] },
      { heading: 'Entry criteria', blocks: [{ type: 'bullets', items: s.entryCriteria }] },
      { heading: 'Exit criteria', blocks: [{ type: 'bullets', items: s.exitCriteria }] },
      {
        heading: 'Risks and mitigations',
        blocks: [
          {
            type: 'table',
            headers: ['Risk', 'Impact', 'Mitigation'],
            rows: s.risks.map((r) => [r.risk, r.impact, r.mitigation]),
          },
        ],
      },
    ],
  };
}

export function planModel(result: GenerationResult): DocModel {
  const { story, documents } = result;
  const p = documents?.plan;

  const meta = [
    `Story: ${story.id}`,
    story.persona ? `Persona: ${story.persona}` : '',
    story.iWant ? `Goal: ${story.iWant}` : '',
    story.soThat ? `Value: ${story.soThat}` : '',
  ].filter(Boolean);

  if (!p) return { title: `Test Plan: ${story.title}`, meta, sections: [] };

  return {
    title: `Test Plan: ${story.title}`,
    meta,
    sections: [
      { heading: 'Objective', blocks: [{ type: 'para', text: p.objective }] },
      {
        heading: 'Estimate',
        blocks: [
          {
            type: 'table',
            headers: ['Metric', 'Value'],
            rows: [
              ['Test cases', String(p.estimate.cases)],
              ['Acceptance criteria', String(p.estimate.criteria)],
              ['P0 cases', String(p.estimate.p0)],
              ['Criteria coverage', `${p.estimate.coveragePercent}%`],
            ],
          },
        ],
      },
      { heading: 'Scope', blocks: [{ type: 'bullets', items: p.scope }] },
      { heading: 'Approach', blocks: [{ type: 'bullets', items: p.approach }] },
      { heading: 'Deliverables', blocks: [{ type: 'bullets', items: p.deliverables }] },
      {
        heading: 'Schedule',
        blocks: [
          {
            type: 'table',
            headers: ['Phase', 'Focus', 'Cases'],
            rows: p.schedule.map((s) => [s.phase, s.focus, String(s.caseCount)]),
          },
        ],
      },
      { heading: 'Entry criteria', blocks: [{ type: 'bullets', items: p.entryCriteria }] },
      { heading: 'Exit criteria', blocks: [{ type: 'bullets', items: p.exitCriteria }] },
      {
        heading: 'Risks and mitigations',
        blocks: [
          {
            type: 'table',
            headers: ['Risk', 'Impact', 'Mitigation'],
            rows: p.risks.map((r) => [r.risk, r.impact, r.mitigation]),
          },
        ],
      },
    ],
  };
}

export function traceabilityModel(result: GenerationResult): DocModel {
  const { story, documents } = result;
  const t = documents?.traceability;
  const meta = [`Story: ${story.id}`];
  if (!t) return { title: `Traceability Matrix: ${story.title}`, meta, sections: [] };

  const sections: DocSection[] = [
    {
      heading: 'Coverage',
      blocks: [
        {
          type: 'para',
          text: `${t.coveredCriteria} of ${t.totalCriteria} acceptance criteria are covered (${t.coveragePercent}%). ${t.totalCases} test cases in total.`,
        },
      ],
    },
    {
      heading: 'Matrix',
      blocks: [
        {
          type: 'table',
          headers: ['AC', 'Criterion', 'Test cases', 'Types', 'Count', 'Covered'],
          rows: t.rows.map((r) => [
            r.acId,
            r.criterion,
            r.testCaseIds.join(', ') || '-',
            r.types.join(', ') || '-',
            String(r.caseCount),
            r.covered ? 'Yes' : 'No',
          ]),
        },
      ],
    },
  ];

  if (t.unmappedTestCaseIds.length) {
    sections.push({
      heading: 'Story-level cases',
      blocks: [{ type: 'para', text: t.unmappedTestCaseIds.join(', ') }],
    });
  }

  return {
    title: `Traceability Matrix: ${story.title}`,
    meta: [...meta, `Coverage: ${t.coveragePercent}%`],
    sections,
  };
}

export function testCasesModel(result: GenerationResult): DocModel {
  const { story, testCases, stats, documents } = result;
  const meta = [
    `Story: ${story.id}`,
    story.priority ? `Priority: ${story.priority}` : '',
    `Total cases: ${stats.total}`,
    `Acceptance criteria: ${story.acceptanceCriteria.length}`,
    `Criteria coverage: ${documents?.traceability?.coveragePercent ?? 0}%`,
  ].filter(Boolean);

  const sections: DocSection[] = testCases.map((tc) => {
    const facts = [`Type: ${tc.type}`, `Priority: ${tc.priority}`, tc.acId ? `Traces to: ${tc.acId}` : '']
      .filter(Boolean)
      .join('  ·  ');

    const blocks: DocBlock[] = [{ type: 'para', text: facts }];

    if (tc.preconditions.length) {
      blocks.push({ type: 'bullets', items: tc.preconditions.map((p) => `Precondition: ${p}`) });
    }

    blocks.push({
      type: 'table',
      headers: ['#', 'Action', 'Expected'],
      rows: tc.steps.map((step, i) => [String(i + 1), step.action, step.expected ?? '']),
    });

    blocks.push({ type: 'para', text: `Expected result: ${tc.expectedResult}` });

    if (tc.testData && Object.keys(tc.testData).length) {
      const data = Object.entries(tc.testData)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      blocks.push({ type: 'para', text: `Test data: ${data}` });
    }

    if (tc.tags.length) blocks.push({ type: 'para', text: `Tags: ${tc.tags.join(', ')}` });

    return { heading: `${tc.id} — ${tc.title}`, blocks };
  });

  return { title: `Test Cases: ${story.title}`, meta, sections };
}

export function modelFor(result: GenerationResult, kind: DocKind): DocModel {
  switch (kind) {
    case 'cases':
      return testCasesModel(result);
    case 'strategy':
      return strategyModel(result);
    case 'plan':
      return planModel(result);
    case 'traceability':
      return traceabilityModel(result);
  }
}

export type DocKind = 'cases' | 'strategy' | 'plan' | 'traceability';
