import type {
  RiskItem,
  StrategyLevel,
  TestCase,
  TestCaseType,
  TestDocuments,
  TestPlan,
  TestStrategy,
  TraceabilityMatrix,
  TraceabilityRow,
  UserStory,
} from '../types.js';

const TYPE_DESCRIPTIONS: Record<TestCaseType, string> = {
  positive: 'Happy-path functional checks that the acceptance criterion is satisfied as written.',
  negative: 'Invalid, malformed, empty, and out-of-range input, ensuring graceful rejection.',
  boundary: 'Edge values around documented ranges: min-1, min, mid, max, max+1, and empty.',
  security: 'Authentication, authorisation, injection, and data-exposure checks.',
  api: 'Contract, status codes, and payload validation for the API surface.',
  ui: 'Cross-browser, responsive, keyboard, and accessibility behaviour.',
  data: 'Validation, persistence, duplicate handling, and data integrity.',
  accessibility: 'Localisation, formatting, RTL, and timezone handling.',
};

const TYPE_LEVEL: Record<TestCaseType, string> = {
  positive: 'Component & functional',
  negative: 'Negative & boundary (robustness)',
  boundary: 'Negative & boundary (robustness)',
  data: 'Data integrity',
  api: 'API & contract',
  security: 'Security',
  ui: 'Compatibility & UI',
  accessibility: 'Localisation & accessibility',
};

const LEVEL_FOCUS: Record<string, string> = {
  'Component & functional': 'Confirm each acceptance criterion is met on the intended happy path.',
  'Negative & boundary (robustness)':
    'Confirm invalid, malformed, empty, and out-of-range input is rejected safely.',
  'Data integrity': 'Confirm data is validated on input, persisted correctly, and free of duplicates.',
  'API & contract': 'Confirm the API honours its documented contract for valid and invalid calls.',
  Security: 'Confirm authentication, authorisation, and input safety are enforced.',
  'Compatibility & UI': 'Confirm consistent behaviour across browsers, viewports, and assistive tech.',
  'Localisation & accessibility': 'Confirm correct behaviour across locales, formats, and timezones.',
};

const LEVEL_ORDER = [
  'Component & functional',
  'Negative & boundary (robustness)',
  'Data integrity',
  'API & contract',
  'Security',
  'Compatibility & UI',
  'Localisation & accessibility',
];

export function buildTraceability(story: UserStory, testCases: TestCase[]): TraceabilityMatrix {
  const rows: TraceabilityRow[] = story.acceptanceCriteria.map((ac) => {
    const mapped = testCases.filter((tc) => tc.acId === ac.id);
    const types = [...new Set(mapped.map((tc) => tc.type))];
    return {
      acId: ac.id,
      criterion: ac.text,
      testCaseIds: mapped.map((tc) => tc.id),
      types,
      caseCount: mapped.length,
      covered: mapped.length > 0,
    };
  });

  const coveredCriteria = rows.filter((r) => r.covered).length;
  const totalCriteria = rows.length;
  const unmappedTestCaseIds = testCases.filter((tc) => !tc.acId).map((tc) => tc.id);

  return {
    rows,
    totalCriteria,
    coveredCriteria,
    coveragePercent: totalCriteria ? Math.round((coveredCriteria / totalCriteria) * 100) : 100,
    unmappedTestCaseIds,
    totalCases: testCases.length,
  };
}

export function buildStrategy(story: UserStory, testCases: TestCase[]): TestStrategy {
  const byType = countBy(testCases, (tc) => tc.type as string);

  const levels: StrategyLevel[] = LEVEL_ORDER.map((level) => {
    const types = (Object.keys(byType) as TestCaseType[]).filter((t) => TYPE_LEVEL[t] === level);
    return {
      level,
      focus: LEVEL_FOCUS[level] ?? '',
      types,
      caseCount: types.reduce((sum, t) => sum + (byType[t] ?? 0), 0),
    };
  }).filter((l) => l.caseCount > 0);

  const types = (Object.keys(byType) as TestCaseType[])
    .sort((a, b) => (byType[b] ?? 0) - (byType[a] ?? 0))
    .map((type) => ({
      type,
      description: TYPE_DESCRIPTIONS[type] ?? '',
      caseCount: byType[type] ?? 0,
    }));

  return {
    objective: `Validate "${story.title}" (${story.id}) against its ${story.acceptanceCriteria.length} acceptance criteria using risk-weighted functional, negative, boundary, data, security, and API coverage.`,
    scope: [
      `${story.acceptanceCriteria.length} acceptance criteria for ${story.id}`,
      `${testCases.length} generated test cases across ${types.length} test types`,
      story.persona ? `Primary persona: ${story.persona}` : 'Primary user persona described in the story',
      story.iWant ? `Primary goal: ${story.iWant}` : 'Primary user goal described in the story',
    ],
    outOfScope: [
      'Performance, load, and scalability testing (covered by a separate performance plan)',
      'Penetration testing beyond input-safety and authorisation checks',
      'Infrastructure, deployment, and disaster-recovery validation',
      'Features and modules not referenced by this story',
    ],
    levels,
    types,
    environments: [
      'Functional test environment matching production configuration',
      'Supported browsers: Chrome, Firefox, Edge, Safari',
      'Mobile and tablet viewports',
      'API sandbox / staging endpoint',
    ],
    tools: [
      'story2cases (heuristic and optional AI test design)',
      'Playwright (TypeScript) automation scaffolds',
      'Selenium (Java / TestNG) automation scaffolds',
      'Accessibility scanner (WCAG A/AA)',
      'Network throttling and mock-service tooling',
    ],
    entryCriteria: entryCriteria(story, testCases),
    exitCriteria: exitCriteria(),
    risks: risks(story, testCases, buildTraceability(story, testCases)),
  };
}

export function buildPlan(story: UserStory, testCases: TestCase[]): TestPlan {
  const trace = buildTraceability(story, testCases);
  const p0 = testCases.filter((tc) => tc.priority === 'P0').length;
  const p1 = testCases.filter((tc) => tc.priority === 'P1').length;
  const p2 = testCases.filter((tc) => tc.priority === 'P2').length;

  return {
    objective: `Plan, execute, and report testing for ${story.id} — "${story.title}" — with full acceptance-criteria traceability before release.`,
    scope: story.acceptanceCriteria.map((ac) => `${ac.id}: ${ac.text}`),
    approach: [
      'Design: derive test cases per acceptance criterion using the story2cases engine, then review and refine by hand.',
      'Execution: run P0 cases first, then P1/P2, recording a per-step result for each case.',
      'Negative and boundary first: confirm invalid and edge input is rejected before happy-path sign-off.',
      'Traceability: map every case to its acceptance criterion and confirm 100% criterion coverage.',
      'Automation: convert accepted cases into the provided Playwright / Selenium scaffolds.',
      'Defect management: raise, triage, and retest defects against the affected case ids.',
    ],
    deliverables: [
      `${testCases.length} test cases (Markdown / JSON / CSV / Gherkin)`,
      'Test strategy and this test plan',
      'Traceability matrix (acceptance criteria to test cases)',
      'Playwright (TypeScript) and Selenium (Java) automation scaffolds',
      'Execution results and defect summary',
    ],
    schedule: [
      { phase: '1. Test design', focus: 'Generate, review, and finalise cases and traceability', caseCount: testCases.length },
      { phase: '2. Environment setup', focus: 'Deploy build, seed test data and accounts', caseCount: 0 },
      { phase: '3. Execution', focus: 'Run P0 then P1/P2 cases and log per-step results', caseCount: p0 + p1 + p2 },
      { phase: '4. Defect triage', focus: 'Raise, triage, and retest defects', caseCount: p0 },
      { phase: '5. Regression', focus: 'Re-run affected and P0 cases on the fixed build', caseCount: p0 + p1 },
      { phase: '6. Sign-off', focus: 'Confirm exit criteria and report coverage', caseCount: 0 },
    ],
    entryCriteria: entryCriteria(story, testCases),
    exitCriteria: exitCriteria(),
    risks: risks(story, testCases, trace),
    estimate: {
      cases: testCases.length,
      criteria: story.acceptanceCriteria.length,
      p0,
      coveragePercent: trace.coveragePercent,
    },
  };
}

export function buildTestDocuments(story: UserStory, testCases: TestCase[]): TestDocuments {
  return {
    strategy: buildStrategy(story, testCases),
    plan: buildPlan(story, testCases),
    traceability: buildTraceability(story, testCases),
  };
}

function entryCriteria(story: UserStory, testCases: TestCase[]): string[] {
  return [
    `Story ${story.id} and its ${story.acceptanceCriteria.length} acceptance criteria are approved and frozen`,
    'Build under test is deployed to the test environment',
    'Test data, accounts, and any required API credentials are available',
    `The ${testCases.length} generated cases have been reviewed and accepted`,
  ];
}

function exitCriteria(): string[] {
  return [
    'All P0 test cases pass',
    'Acceptance-criteria coverage is 100% in the traceability matrix',
    'No open Severity 1 or Severity 2 defects',
    'All P1/P2 cases executed, with any failures triaged and accepted',
    'Traceability matrix and execution results reviewed and signed off',
  ];
}

function risks(
  story: UserStory,
  testCases: TestCase[],
  trace: TraceabilityMatrix,
): RiskItem[] {
  const out: RiskItem[] = [];

  if (!story.acceptanceCriteria.length) {
    out.push({
      risk: 'No acceptance criteria were detected in the source document',
      impact: 'High — coverage cannot be proven against requirements',
      mitigation: 'Add explicit Given/When/Then or bulleted acceptance criteria and regenerate',
    });
  }

  if (trace.coveragePercent < 100) {
    out.push({
      risk: `${trace.totalCriteria - trace.coveredCriteria} acceptance criteria have no mapped test case`,
      impact: 'High — untested requirements may reach production',
      mitigation: 'Add manual cases for the uncovered criteria and re-check the traceability matrix',
    });
  }

  if (!testCases.some((tc) => tc.type === 'boundary')) {
    out.push({
      risk: 'No numeric or range limits were detected, so boundary coverage is absent',
      impact: 'Medium — off-by-one and limit errors may go undetected',
      mitigation: 'Confirm whether limits exist and add boundary cases where they do',
    });
  }

  out.push(
    {
      risk: 'Generated cases are heuristic or AI derived and may miss domain specifics',
      impact: 'Medium — coverage gaps specific to this feature',
      mitigation: 'Review every case with a domain expert and add exploratory tests',
    },
    {
      risk: 'Automation scaffolds contain TODO placeholders for locators, data, and routes',
      impact: 'Low — scaffolds do not run until completed',
      mitigation: 'Replace each TODO with real selectors and test data before running the suite',
    },
    {
      risk: 'Test environment or data may differ from production',
      impact: 'Medium — results may not reflect production behaviour',
      mitigation: 'Keep the test environment close to production and refresh test data regularly',
    },
  );

  return out;
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
