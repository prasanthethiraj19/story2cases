import type { AcceptanceCriterion, Priority, TestCase, TestCaseType, UserStory } from '../types.js';
import { clean, lowerFirst, titleCase } from '../util.js';

const DEFAULT_PRIORITY: Record<TestCaseType, Priority> = {
  positive: 'P0',
  negative: 'P1',
  boundary: 'P1',
  security: 'P0',
  api: 'P1',
  ui: 'P2',
  data: 'P1',
  accessibility: 'P2',
};

const INPUT_ACTION =
  /submit|enter|type|input|upload|fill|provide|save|create|update|add|register|request|sign in|sign up|log ?in|search|filter|send/i;

export function generateFromStory(story: UserStory): TestCase[] {
  const cases: TestCase[] = [];
  for (const ac of story.acceptanceCriteria) {
    cases.push(...fromCriterion(story, ac));
  }
  cases.push(...scenarioSuites(story));
  return cases;
}

function fromCriterion(story: UserStory, ac: AcceptanceCriterion): TestCase[] {
  const out: TestCase[] = [];
  const precondition = ac.given ? titleCase(ac.given) : undefined;
  const preconditions = precondition
    ? [precondition]
    : ['Application is available and a valid test account with the required access exists'];
  const hasGherkin = Boolean(ac.when || ac.then);

  out.push(
    base(story, {
      acId: ac.id,
      type: 'positive',
      title: hasGherkin
        ? `Verify ${label(story, ac)}: happy path`
        : `Verify ${label(story, ac)}`,
      preconditions,
      steps: happySteps(ac, story),
      expectedResult: ac.then ? titleCase(ac.then) : titleCase(ac.text),
    }),
  );

  out.push(
    base(story, {
      acId: ac.id,
      type: 'negative',
      title: `Verify ${label(story, ac)}: invalid, malformed, and empty input`,
      preconditions,
      steps: negativeSteps(ac),
      expectedResult:
        'Every invalid submission is blocked with a specific validation message and no state or data is changed',
    }),
  );

  if (hasGherkin && INPUT_ACTION.test(ac.when ?? '')) {
    out.push(
      base(story, {
        acId: ac.id,
        type: 'data',
        title: `Verify ${label(story, ac)}: data validation and persistence`,
        preconditions,
        steps: [
          { action: 'Enter valid values in every field and submit', expected: 'Values are accepted and saved exactly as entered' },
          { action: 'Re-open the record / reload the page', expected: 'The saved values are displayed correctly' },
          { action: 'Submit the same record again (duplicate)', expected: 'Duplicate is rejected with a clear message' },
          { action: 'Enter special characters (Ünïcode, <b>, quotes) and submit', expected: 'Stored and rendered safely with no injection or XSS' },
          { action: 'Leave an optional field blank and submit', expected: 'Accepted only if truly optional; otherwise validated' },
        ],
        expectedResult: 'Data is validated on input, persisted correctly, and protected against malformed values',
      }),
    );
  }

  for (const limit of findLimits(ac.text)) {
    out.push(boundaryCase(story, ac, limit, preconditions));
  }

  return out;
}

function happySteps(ac: AcceptanceCriterion, story: UserStory) {
  const steps: Array<{ action: string; expected?: string }> = [];
  if (ac.given) {
    steps.push({ action: `Prepare the precondition: ${titleCase(ac.given)}`, expected: 'Precondition is met and the screen is ready for input' });
  } else {
    steps.push({ action: `Launch the application and open the ${story.title} screen`, expected: 'Screen loads with all controls enabled and no errors' });
  }
  if (ac.when) {
    steps.push({ action: `${titleCase(ac.when)}`, expected: 'The action is processed without any error or warning' });
  } else {
    steps.push({ action: `Perform the action described in ${ac.id}`, expected: 'Action executes successfully' });
  }
  steps.push({ action: 'Verify the resulting UI and system state', expected: ac.then ? titleCase(ac.then) : 'The requirement is satisfied' });
  steps.push({ action: 'Confirm no validation, warning, or system error messages are displayed', expected: 'No error messages are shown' });
  steps.push({ action: 'Reload / re-open the screen and re-check the outcome', expected: 'The outcome is retained consistently' });
  return steps;
}

function negativeSteps(_ac: AcceptanceCriterion) {
  return [
    { action: 'Open the screen and submit with all required fields left empty', expected: 'A required-field validation message is shown for each empty field' },
    { action: 'Enter malformed / invalid values and submit', expected: 'Field-level validation rejects the invalid input with a clear message' },
    { action: 'Enter values outside the allowed range or format and submit', expected: 'Submission is blocked; inline errors are highlighted' },
    { action: 'Confirm the outcome after each rejected attempt', expected: 'No data is saved and no state changes occur' },
    { action: 'Correct the input and resubmit', expected: 'The valid submission succeeds' },
  ];
}

function boundaryCase(
  story: UserStory,
  ac: AcceptanceCriterion,
  limit: Limit,
  preconditions: string[],
): TestCase {
  return base(story, {
    acId: ac.id,
    type: 'boundary',
    title: `Verify boundary values ${limit.min}-${limit.max} ${limit.unit}`,
    preconditions,
    steps: [
      { action: `Enter ${limit.min - 1} ${limit.unit} (just below minimum)`, expected: 'Rejected with a message stating the minimum allowed' },
      { action: `Enter exactly ${limit.min} ${limit.unit} (minimum boundary)`, expected: 'Accepted' },
      { action: `Enter a mid-range value`, expected: 'Accepted' },
      { action: `Enter exactly ${limit.max} ${limit.unit} (maximum boundary)`, expected: 'Accepted' },
      { action: `Enter ${limit.max + 1} ${limit.unit} (just above maximum)`, expected: 'Rejected with a message stating the maximum allowed' },
      { action: 'Enter an empty value (0 / blank)', expected: 'Rejected as required if the field is mandatory' },
    ],
    expectedResult: `Only values between ${limit.min} and ${limit.max} ${limit.unit} are accepted; all others show a clear validation message`,
    testData: { min: String(limit.min), max: String(limit.max), unit: limit.unit },
  });
}

function scenarioSuites(story: UserStory): TestCase[] {
  const haystack = `${story.title} ${story.iWant ?? ''} ${story.acceptanceCriteria
    .map((a) => a.text)
    .join(' ')}`.toLowerCase();
  const out: TestCase[] = [];

  out.push(
    base(story, {
      type: 'positive',
      title: `End-to-end happy path for ${story.title}`,
      preconditions: ['Application is reachable', 'A valid test account with the required permissions exists'],
      steps: [
        { action: `Navigate to the ${story.title} entry point`, expected: 'Entry screen loads with all required elements visible' },
        { action: 'Authenticate and set up the required session / data', expected: 'User reaches the starting state without errors' },
        { action: 'Complete the primary flow with valid data', expected: 'The flow completes and the success state is displayed' },
        { action: 'Verify the resulting state and any created / updated data', expected: 'State and data match the acceptance criteria' },
        { action: 'Check the browser console and network tab for errors', expected: 'No console errors and no failed requests' },
      ],
      expectedResult: `${story.title} completes successfully end to end with no errors`,
    }),
  );

  out.push(
    base(story, {
      type: 'negative',
      title: `Error handling: network, timeout, and server failures for ${story.title}`,
      preconditions: ['Network throttling / mocking tooling is available'],
      steps: [
        { action: 'Simulate loss of connectivity in the middle of the flow', expected: 'A friendly offline/retry message is shown; the app does not crash' },
        { action: 'Simulate a slow response that times out', expected: 'Timeout is handled with a retry option and no duplicate submission' },
        { action: 'Simulate a 500 / 503 response from the backend', expected: 'A generic error is shown and the user can recover' },
        { action: 'Restore connectivity and retry', expected: 'The flow resumes and completes successfully' },
      ],
      expectedResult: 'All failure modes are handled gracefully with no data loss or corruption',
    }),
  );

  out.push(
    base(story, {
      type: 'ui',
      title: `Cross-browser, responsive, and accessibility checks for ${story.title}`,
      preconditions: ['Supported browsers and a mobile viewport are available'],
      steps: [
        { action: 'Run the flow in Chrome, Firefox, Edge, and Safari', expected: 'Behaviour and layout are consistent across browsers' },
        { action: 'Resize to mobile and tablet viewports', expected: 'Layout adapts with no overlap, clipping, or horizontal scroll' },
        { action: 'Complete the flow using only the keyboard (Tab / Shift+Tab / Enter / Space)', expected: 'All controls are reachable, focus is visible, and there are no focus traps' },
        { action: 'Run an accessibility scan against WCAG A/AA', expected: 'No critical violations; labels and colour contrast pass' },
      ],
      expectedResult: 'The feature is usable, consistent, and accessible across browsers and devices',
    }),
  );

  out.push(
    base(story, {
      type: 'data',
      title: `Data integrity, validation, and persistence for ${story.title}`,
      preconditions: ['Database / API access for verification is available'],
      steps: [
        { action: 'Submit valid data with maximum-length and unicode field values', expected: 'Values are stored and returned unchanged' },
        { action: 'Reload the page / restart the session', expected: 'Data persists and is displayed correctly' },
        { action: 'Attempt to submit duplicate or conflicting data', expected: 'Rejected with a clear conflict/duplicate message' },
        { action: "Enter `' OR '1'='1`, `<script>alert(1)</script>`, and path traversal strings", expected: 'Input is sanitised and escaped; no injection or XSS' },
        { action: 'Attempt to submit with a mix of valid and invalid fields', expected: 'Whole submission is rejected atomically; no partial writes' },
      ],
      expectedResult: 'Data is validated, persisted atomically, and protected against malformed input',
    }),
  );

  out.push(
    base(story, {
      type: 'security',
      title: `Authentication, authorisation, and input-safety checks for ${story.title}`,
      preconditions: ['Test accounts for different roles are available'],
      steps: [
        { action: 'Access the feature without being authenticated', expected: 'Redirected to login or a 401 is returned' },
        { action: 'Access the feature with insufficient role permissions', expected: '403 is returned and no sensitive data is exposed' },
        { action: "Submit injection payloads (`' OR '1'='1`, `<script>`, `../`)", expected: 'Payloads are neutralised; no injection, XSS, or traversal' },
        { action: 'Perform repeated rapid / failed attempts', expected: 'Rate limiting or account lockout is triggered' },
        { action: 'Inspect the response/traffic for sensitive data exposure', expected: 'No secrets, tokens, or PII leak in responses or logs' },
      ],
      expectedResult: 'The feature enforces authentication, authorisation, and input safety',
    }),
  );

  out.push(
    base(story, {
      type: 'api',
      title: `API contract, status codes, and payload validation for ${story.title}`,
      preconditions: ['API base URL and valid credentials are configured'],
      steps: [
        { action: 'Call the endpoint with a valid payload', expected: '2xx and the response matches the documented schema' },
        { action: 'Call with a missing required field', expected: '400 with a descriptive error body' },
        { action: 'Call with invalid data types or an oversized payload', expected: '400 / 413 with a clear error message' },
        { action: 'Call without authentication', expected: '401 / 403' },
        { action: 'Call an unknown route or unsupported method', expected: '404 / 405 with a consistent error format' },
      ],
      expectedResult: 'The API honours its contract for valid, invalid, and unauthorised requests',
    }),
  );

  out.push(
    base(story, {
      type: 'accessibility',
      title: `Localisation, formatting, and timezone handling for ${story.title}`,
      preconditions: ['Multiple locales and timezones are configured'],
      steps: [
        { action: 'Switch locale to a non-English language', expected: 'All labels, currency, and dates are localised correctly' },
        { action: 'Set the timezone to a different region and re-run the flow', expected: 'Date/time values are correct with no off-by-one errors' },
        { action: 'Select an RTL locale (e.g. Arabic)', expected: 'Layout mirrors correctly with no broken alignment' },
      ],
      expectedResult: 'The feature behaves correctly across locales, formats, and timezones',
    }),
  );

  out.push(
    base(story, {
      type: 'ui',
      title: `Regression and edge-case sweep for ${story.title}`,
      preconditions: ['A baseline / previous build is available for comparison'],
      steps: [
        { action: 'Run the existing regression suite for the affected module', expected: 'No previously passing test now fails' },
        { action: 'Exercise edge cases (very long input, zero/negative numbers, rapid double-click submit)', expected: 'Handled without crash or duplicate actions' },
        { action: 'Leave the flow mid-way and resume later', expected: 'State is handled consistently on resume' },
      ],
      expectedResult: 'No regressions are introduced and edge cases are handled safely',
    }),
  );

  if (/payment|checkout|card|refund|billing|invoice/.test(haystack)) {
    out.push(
      base(story, {
        type: 'negative',
        title: 'Verify payment failures are handled and no money is lost',
        preconditions: ['Test payment-gateway sandbox is available'],
        steps: [
          { action: 'Pay with a declined card', expected: 'Failure is shown and no order is created' },
          { action: 'Trigger a gateway timeout during payment', expected: 'A retry path is offered with no double charge' },
          { action: 'Request an invalid or negative refund amount', expected: 'Rejected with a validation error' },
          { action: 'Replay / resubmit the same payment request', expected: 'Idempotency prevents a duplicate charge' },
        ],
        expectedResult: 'Payment failures are surfaced and leave the system in a consistent, non-duplicated state',
      }),
    );
  }

  if (/search|filter|sort|query|list/.test(haystack)) {
    out.push(
      base(story, {
        type: 'negative',
        title: 'Verify search / filter handles empty, no-match, and special input',
        preconditions: ['A searchable data set exists'],
        steps: [
          { action: 'Search with an empty query', expected: 'A prompt or the full list is shown with no error' },
          { action: 'Search with a term that matches nothing', expected: 'A clear "no results" state is displayed' },
          { action: 'Search with special characters and wildcards', expected: 'No injection or server error; results are correct' },
          { action: 'Combine multiple filters that conflict', expected: 'Filters apply consistently and the result set is correct' },
        ],
        expectedResult: 'Search degrades gracefully for empty, no-match, and special-character input',
      }),
    );
  }

  if (/upload|attach|file|document|import/.test(haystack)) {
    out.push(
      base(story, {
        type: 'positive',
        title: 'Verify file upload validation: type, size, and limit',
        preconditions: ['Sample files of various types and sizes are available'],
        steps: [
          { action: 'Upload a supported file within the size limit', expected: 'File uploads successfully and is listed' },
          { action: 'Attempt to upload an unsupported file type', expected: 'Rejected with a clear message naming allowed types' },
          { action: 'Attempt to upload a file above the size limit', expected: 'Rejected with the maximum size stated' },
          { action: 'Upload multiple files up to and beyond the allowed count', expected: 'Allowed count enforced with a clear message' },
          { action: 'Remove / delete an uploaded file', expected: 'File is removed and the list updates' },
        ],
        expectedResult: 'Uploads enforce type, size, and count limits and can be managed afterwards',
      }),
    );
  }

  return out;
}

function base(
  story: UserStory,
  partial: Omit<TestCase, 'id' | 'storyId' | 'priority' | 'tags'> & { priority?: Priority },
): TestCase {
  return {
    id: '',
    storyId: story.id,
    priority: partial.priority ?? DEFAULT_PRIORITY[partial.type],
    tags: [...story.tags],
    ...partial,
  };
}

function label(story: UserStory, ac: AcceptanceCriterion): string {
  const source = ac.then ?? ac.when ?? ac.text;
  const words = clean(source).split(' ').slice(0, 12).join(' ');
  return lowerFirst(words || story.title);
}

interface Limit {
  min: number;
  max: number;
  unit: string;
}

function findLimits(text: string): Limit[] {
  const limits: Limit[] = [];
  const range = /(\d+)\s*(?:to|-|–|—)\s*(\d+)\s*(characters?|chars?|digits?|letters?|items?|words?|kb|mb|gb)?/gi;
  for (const m of text.matchAll(range)) {
    const min = Number(m[1]);
    const max = Number(m[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min < max) {
      limits.push({ min, max, unit: m[3] ? m[3].toLowerCase() : 'units' });
    }
  }
  return limits;
}
