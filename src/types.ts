export type TestCaseType =
  | 'positive'
  | 'negative'
  | 'boundary'
  | 'security'
  | 'api'
  | 'ui'
  | 'data'
  | 'accessibility';

export type Priority = 'P0' | 'P1' | 'P2';

export interface AcceptanceCriterion {
  id: string;
  text: string;
  raw: string;
  given?: string;
  when?: string;
  then?: string;
}

export interface UserStory {
  id: string;
  title: string;
  description?: string;
  persona?: string;
  iWant?: string;
  soThat?: string;
  priority?: Priority;
  acceptanceCriteria: AcceptanceCriterion[];
  tags: string[];
  source?: string;
}

export interface TestStep {
  action: string;
  expected?: string;
}

export interface TestCase {
  id: string;
  storyId: string;
  acId?: string;
  title: string;
  type: TestCaseType;
  priority: Priority;
  preconditions: string[];
  steps: TestStep[];
  testData?: Record<string, string>;
  expectedResult: string;
  tags: string[];
}

export interface TraceabilityRow {
  acId: string;
  criterion: string;
  testCaseIds: string[];
  types: string[];
  caseCount: number;
  covered: boolean;
}

export interface TraceabilityMatrix {
  rows: TraceabilityRow[];
  totalCriteria: number;
  coveredCriteria: number;
  coveragePercent: number;
  unmappedTestCaseIds: string[];
  totalCases: number;
}

export interface StrategyLevel {
  level: string;
  focus: string;
  types: string[];
  caseCount: number;
}

export interface RiskItem {
  risk: string;
  impact: string;
  mitigation: string;
}

export interface TestStrategy {
  objective: string;
  scope: string[];
  outOfScope: string[];
  levels: StrategyLevel[];
  types: { type: string; description: string; caseCount: number }[];
  environments: string[];
  tools: string[];
  entryCriteria: string[];
  exitCriteria: string[];
  risks: RiskItem[];
}

export interface TestPlan {
  objective: string;
  scope: string[];
  approach: string[];
  deliverables: string[];
  schedule: { phase: string; focus: string; caseCount: number }[];
  entryCriteria: string[];
  exitCriteria: string[];
  risks: RiskItem[];
  estimate: { cases: number; criteria: number; p0: number; coveragePercent: number };
}

export interface TestDocuments {
  strategy: TestStrategy;
  plan: TestPlan;
  traceability: TraceabilityMatrix;
}

export interface GenerationResult {
  story: UserStory;
  testCases: TestCase[];
  stats: {
    total: number;
    byType: Record<string, number>;
    generatedAt: string;
    generator: string;
  };
  documents?: TestDocuments;
}
