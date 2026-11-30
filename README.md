# story2cases

Turn a user story + acceptance criteria into structured, traceable test cases.

Pure, dependency-light TypeScript CLI. Works offline with a heuristic engine; optionally
augments coverage with any OpenAI-compatible LLM.

## What it does

Input: a Markdown/text story, or a JSON export (Jira-shaped accepted).

Output: detailed test cases with multi-step actions, per-step expected results, a final
expected result, numbered `TC-001...`, each traced back to its acceptance criterion (`AC-n`).

Every generation also produces three QA documents alongside the cases:

- **Traceability matrix** — every acceptance criterion mapped to its test cases, with
  per-criterion coverage and any story-level cases flagged.
- **Test plan** — objective, scope, approach, deliverables, schedule, and entry / exit criteria.
- **Test strategy** — test levels, test types, environments, tools, entry / exit criteria, and risks.

Everything is emitted as Markdown, PDF, Word (`.docx`), CSV, JSON, Gherkin, and automation
scaffolds for **Playwright (TypeScript)** and **Selenium (Java / TestNG)**.

For every criterion it generates:

- **positive** — the happy path with setup, action, verification, and re-check steps
- **negative** — required-field, malformed, out-of-range, and recovery steps
- **data** — validation, persistence, duplicate, and injection checks (for input-driven criteria)
- **boundary** — min-1 / min / mid / max / max+1 / empty when a numeric range is present

Plus a comprehensive scenario suite for the whole story:

- **end-to-end happy path** · **error handling (offline, timeout, 5xx)** · **cross-browser, responsive & accessibility**
- **data integrity & persistence** · **auth, authorisation & injection** · **API contract & status codes**
- **localisation & timezone** · **regression & edge cases**
- plus **payment**, **search/filter**, and **file-upload** suites when the story mentions them

## Automation scaffolds

Every case also becomes a starter test in two frameworks. One test per case, tagged
with its priority, type, and acceptance criterion, with preconditions and each step mapped to
a suggested call.

```bash
npm start -- -i examples/login-story.md -o out -f playwright,selenium
# out/INS-42.spec.ts              Playwright (TypeScript)
# out/INS42UserLoginTest.java     Selenium (Java, TestNG)
```

- **Playwright** — `test.describe` per story, one `test()` per case, `page.getByRole` /
  `getByLabel` / `getByText` locators, `expect(...).toBeVisible()` assertions.
- **Selenium** — a TestNG class with `@BeforeMethod` / `@AfterMethod` driver lifecycle, one
  `@Test` method per case, `WebDriverWait`, and `Assert.assertTrue` checks.

These are **scaffolds**: step text is prose, so every generated locator, value, and API route
is marked `// TODO`. Replace them with your application's real selectors and test data before
running. The unit tests assert the shape (one test per case, escaped strings, balanced braces),
and the Playwright output is syntax-checked with the TypeScript compiler.

## How story2cases is different

Most AI test-case generators turn a ticket into a flat list of cases and stop there. story2cases
treats the story as a requirement and produces the surrounding QA artefacts too.

| Aspect | Manual writing | Typical AI generator | story2cases |
| --- | --- | --- | --- |
| Output | Cases only | Cases and exports | Cases **plus** traceability matrix, test plan, and test strategy |
| Traceability | Manual, often skipped | Rarely mapped to criteria | Every case mapped to its acceptance criterion, with coverage |
| Offline | n/a | Cloud / account required | Local engine needs no key; AI augmentation is optional |
| Sources | Pasted text | Jira, URL, screenshot | Text, Jira, PDF, screenshots (OCR), several documents combined |
| Editing | Yes | Usually regenerate only | Add, edit, and delete any case, then regenerate |
| Automation | Written by hand | Export only | Playwright and Selenium scaffolds, one test per case |

## Usage

```bash
npm install

# markdown + json + csv + test docs into ./out (default)
npm start -- -i examples/login-story.md -o out

# only the test cases
npm start -- -i examples/login-story.md -o out -f markdown,json,csv

# add automation scaffolds and Gherkin
npm start -- -i examples/login-story.md -o out -f markdown,gherkin,playwright,selenium

# PDF and Word copies of the cases and the test docs
npm start -- -i examples/login-story.md -o out -f pdf,docx,strategy-pdf,plan-docx,traceability-docx

# augment with an LLM (OpenAI-compatible)
LLM_API_KEY=sk-... npm start -- -i examples/login-story.md -o out --llm --llm-model gpt-4o-mini
```

If `-o` is omitted, files are written next to the story (`INS-42.testcases.md`, etc.).

## Options

| Flag | Description |
| --- | --- |
| `-i, --in <file>` | Input story file (`.md`, `.txt`, `.json`) |
| `-o, --out <dir>` | Output directory (default `.`) |
| `-f, --format <list>` | `markdown,json,csv,gherkin,pdf,docx,strategy,plan,traceability,strategy-pdf,strategy-docx,strategy-csv,plan-pdf,plan-docx,plan-csv,traceability-pdf,traceability-docx,playwright,selenium` (default `markdown,json,csv,strategy,plan,traceability`) |
| `--id <id>` | Override the detected story id |
| `--stdout` | Print the Markdown export to stdout |
| `--llm` | Add LLM-generated coverage |
| `--llm-model <model>` | Model name (env `LLM_MODEL`) |
| `--llm-base <url>` | Base URL (env `LLM_BASE_URL`) |

## Web UI

A local web app to add requirement docs / stories, generate, **edit**, and **delete** test cases.
It opens on a **home page** that explains the app, then the generator.

```bash
npm run serve          # http://localhost:4310
npm run dev            # same, with hot reload
PORT=5000 npm run serve
```

What you can do:

- **Home** — a full overview of what the app produces, how it works, and how it differs from
  writing cases by hand or using a case-only AI generator
- **Try me** — run the whole pipeline on a built-in sample story (`S2C-101`, 7 acceptance
  criteria, 30 cases) with no upload: cases, traceability matrix, test plan, test strategy,
  scaffolds, and every export. The sample story is also available as a PDF
  (`examples/S2C-101-sample-story.pdf`, or `GET /api/sample/story.pdf`)
- **Add a story** — paste a requirement doc, attach **one or more documents** (Markdown, text, JSON, **PDF**, or an **image/screenshot**), or give a Jira link and click *Fetch from link*
  - Attach several files at once; test cases are generated from **all of them combined**. Attached documents are listed with a remove (×) control.
  - PDFs are text-extracted server-side (`pdfjs-dist`). Scanned PDFs with no text layer should be attached as an image instead.
  - Images are OCR-ed server-side (`tesseract.js`, English).
- **Preview parse** — see the detected id, title, and acceptance criteria before generating
- **Generate** — heuristic engine, or tick *Augment with AI* for extra coverage
- **Edit** — click any test-case title to edit title, type, priority, AC link, preconditions, steps, expected result, tags
- **Delete** — per test case, or delete the whole story
- **Add manually** — create test cases by hand
- **Regenerate** — rebuild cases for a story, optionally augmenting with AI
- **Test docs** — open the test strategy, test plan, and traceability matrix in a tabbed viewer
- **Automation scaffolds** — open the Playwright (TS) and Selenium (Java) starter files in a viewer with copy and download
- **Export** — pick which documents you need (test cases, strategy, plan, traceability) and a format (Markdown, PDF, Word, CSV, JSON, Gherkin), then download them together

State persists to `data/db.json` (override with `S2C_DATA_DIR`).

### Settings (LLM & Jira)

Click **Settings** in the header to store the LLM and Jira credentials from the UI — saved to `data/settings.json` and applied immediately (no restart). Env vars still work and take precedence when no UI value is set.

- **LLM** — OpenAI-compatible `base URL`, `model`, `API key` (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`).
- **Jira** — `base URL`, `email`, `API token` (`JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_TOKEN`).

The *Augment with AI* checkbox is disabled until a key is set. If AI is requested but unavailable (or the call fails), generation still succeeds with the built-in engine and returns a `warning` explaining why — it never hard-fails.

### Jira integration

Set these to fetch stories straight from a link (`/browse/KEY`):

```bash
export JIRA_BASE_URL=https://yourco.atlassian.net
export JIRA_TOKEN=...            # or JIRA_EMAIL + JIRA_PASSWORD
```

Without them, paste the story text instead — the link is stored either way.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/config` | Jira / LLM availability badges |
| `GET` | `/api/settings` | Current LLM/Jira settings (secrets masked) |
| `POST` | `/api/settings` | Save LLM/Jira settings (applied immediately) |
| `GET` | `/api/stories` | List stories |
| `GET` | `/api/sample` | Built-in sample story with generated cases and docs (no persistence) |
| `GET` | `/api/sample/export?doc=&format=` | Sample exports: `doc` = `cases` \| `strategy` \| `plan` \| `traceability`, `format` = `markdown` \| `pdf` \| `docx` \| `csv` \| `json` \| `gherkin` \| `playwright` \| `selenium` |
| `GET` | `/api/sample/story.pdf` | The sample story itself as a PDF |
| `POST` | `/api/stories` | Create story + generate (`{text, link, id, title, useLlm}`) |
| `GET` | `/api/stories/:id` | Story with test cases |
| `DELETE` | `/api/stories/:id` | Delete story |
| `POST` | `/api/stories/:id/generate` | Regenerate (`{useLlm}`) |
| `POST` | `/api/stories/:id/testcases` | Add a test case |
| `PATCH` | `/api/stories/:id/testcases/:tcId` | Edit a test case |
| `DELETE` | `/api/stories/:id/testcases/:tcId` | Delete a test case |
| `GET` | `/api/stories/:id/export?format=` | `markdown` \| `json` \| `csv` \| `gherkin` \| `pdf` \| `docx` \| `strategy` \| `strategy-pdf` \| `strategy-docx` \| `strategy-csv` \| `plan` \| `plan-pdf` \| `plan-docx` \| `plan-csv` \| `traceability` \| `traceability-pdf` \| `traceability-docx` \| `traceability-csv` \| `playwright` \| `selenium` |
| `POST` | `/api/parse-preview` | Parse without saving |
| `POST` | `/api/extract` | Extract text from an uploaded PDF/image (`{name, mime, data}` base64) |
| `POST` | `/api/jira-preview` | Fetch a Jira issue by link |

## Layout

```
src/
  index.ts              CLI entry
  types.ts              domain types
  util.ts               small helpers
  parsers/story.ts      markdown/text + JSON story parsing, Gherkin splitting
  core/heuristics.ts    rule-based case generation
  core/generator.ts     orchestration, dedupe, id assignment
  core/documents.ts     test strategy, test plan, and traceability matrix
  core/llm.ts           optional OpenAI-compatible augmentation
  exporters/            markdown | json | csv | gherkin | strategy | plan | traceability
  exporters/model.ts    shared document model for PDF / Word / CSV output
  exporters/pdf.ts      PDF rendering (pdfkit)
  exporters/docx.ts     Word rendering (docx)
  exporters/docCsv.ts   CSV rendering of a document
  server/               express API, JSON store, Jira fetcher, PDF/image text extraction
  samples/index.ts      built-in sample story (S2C-101) and its PDF model
  scripts/make-sample.ts  writes examples/S2C-101-sample-story.pdf (npm run sample)
web/                    single-page UI (index.html, app.js, styles.css)
tests/                  node:test unit tests
examples/               sample story (markdown) and sample story PDF
data/                   persisted stories (gitignored)
```

## Tests

```bash
npm test
```
