import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import express, { type Request, type Response } from 'express';

import { parseJsonStory, parseStory } from '../parsers/story.js';
import { generateTestCases } from '../core/generator.js';
import { augmentWithLlm } from '../core/llm.js';
import { toMarkdown } from '../exporters/markdown.js';
import { toJson } from '../exporters/json.js';
import { toCsv } from '../exporters/csv.js';
import { toGherkin } from '../exporters/gherkin.js';
import {
  toPlanMarkdown,
  toStrategyMarkdown,
  toTraceabilityCsv,
  toTraceabilityMarkdown,
} from '../exporters/documents.js';
import { buildTestDocuments } from '../core/documents.js';
import { modelFor, type DocKind } from '../exporters/model.js';
import { renderPdf } from '../exporters/pdf.js';
import { renderDocx } from '../exporters/docx.js';
import { renderDocCsv } from '../exporters/docCsv.js';
import { SAMPLE_STORY_ID, SAMPLE_STORY_TEXT, sampleStoryModel } from '../samples/index.js';
import type { GenerationResult, TestCase, UserStory } from '../types.js';
import {
  addStory,
  getStory,
  listStories,
  nextTestCaseId,
  removeStory,
  storyIdExists,
  updateStory,
  type StoredStory,
} from './store.js';
import { extractJiraKey, fetchJiraStory, jiraConfigured } from './jira.js';
import { extractText } from './extract.js';
import { applySettings, llmConfigured, loadSettings, saveSettings } from './settings.js';
import { storageLabel, storageIsDurable } from './storage.js';
import { toPlaywrightSpec } from '../codegen/playwright.js';
import { seleniumClassName, toSeleniumJava } from '../codegen/selenium.js';

// Load stored settings once at boot and prime the environment. Every request
// awaits this so a serverless cold start never serves a half-configured app.
export const settingsReady = loadSettings().then((saved) => applySettings(saved));

const app = express();
app.use(express.json({ limit: '30mb' }));

// Wait for stored settings before handling any request. On a serverless host
// this runs once per cold start; the promise resolves immediately afterwards.
app.use(async (_req, _res, next) => {
  try {
    await settingsReady;
  } catch {
    // a failed settings read must not take the whole app down
  }
  next();
});

/**
 * `web/` sits beside `src/`, but a bundled or compiled deploy may resolve
 * elsewhere. Try the usual candidates and serve the first that exists.
 */
function resolveWebDir(): string {
  const candidates = [
    new URL('../../web', import.meta.url),
    new URL('../web', import.meta.url),
    new URL('./web', import.meta.url),
  ];
  for (const url of candidates) {
    try {
      const dir = fileURLToPath(url);
      if (existsSync(dir)) return dir;
    } catch {
      // ignore malformed candidate
    }
  }
  return process.cwd();
}

app.use(
  express.static(resolveWebDir(), {
    setHeaders: (res) => res.setHeader('cache-control', 'no-store'),
  }),
);

const PORT = Number(process.env.PORT ?? 4310);

function toUserStory(story: StoredStory): UserStory {
  return {
    id: story.id,
    title: story.title,
    persona: story.persona,
    iWant: story.iWant,
    soThat: story.soThat,
    priority: story.priority as any,
    acceptanceCriteria: story.acceptanceCriteria,
    tags: story.tags,
    source: story.link,
  };
}

function toResult(story: StoredStory): GenerationResult {
  const byType: Record<string, number> = {};
  for (const tc of story.testCases) byType[tc.type] = (byType[tc.type] ?? 0) + 1;
  const userStory = toUserStory(story);
  return {
    story: userStory,
    testCases: story.testCases,
    stats: {
      total: story.testCases.length,
      byType,
      generatedAt: story.updatedAt,
      generator: 'story2cases',
    },
    documents: buildTestDocuments(userStory, story.testCases),
  };
}

function withDocuments(story: StoredStory): StoredStory & { documents: GenerationResult['documents'] } {
  return { ...story, documents: buildTestDocuments(toUserStory(story), story.testCases) };
}

app.get('/api/config', (_req, res) => {
  res.json({
    jira: jiraConfigured(),
    llm: llmConfigured(),
    llmModel: process.env.LLM_MODEL ?? 'gpt-4o-mini',
    llmBaseUrl: process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
    storage: storageLabel(),
  });
});

app.get('/api/settings', async (_req, res) => {
  const s = await loadSettings();
  res.json({
    llmBaseUrl: s.llmBaseUrl ?? process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
    llmModel: s.llmModel ?? process.env.LLM_MODEL ?? 'gpt-4o-mini',
    hasLlmApiKey: llmConfigured(),
    jiraBaseUrl: s.jiraBaseUrl ?? process.env.JIRA_BASE_URL ?? '',
    jiraEmail: s.jiraEmail ?? process.env.JIRA_EMAIL ?? '',
    hasJiraToken: Boolean(s.jiraToken ?? process.env.JIRA_TOKEN ?? process.env.JIRA_PASSWORD),
  });
});

app.post('/api/settings', async (req, res) => {
  const body = req.body ?? {};
  const patch: Record<string, string> = {};
  for (const key of ['llmBaseUrl', 'llmModel', 'llmApiKey', 'jiraBaseUrl', 'jiraEmail', 'jiraToken']) {
    if (typeof body[key] === 'string') patch[key] = body[key];
  }
  await saveSettings(patch);
  res.json({ ok: true, llm: llmConfigured(), jira: jiraConfigured() });
});

app.get('/api/sample', (_req, res) => {
  const story = parseStory(SAMPLE_STORY_TEXT);
  const result = generateTestCases(story);
  res.json({
    id: SAMPLE_STORY_ID,
    text: SAMPLE_STORY_TEXT,
    story,
    testCases: result.testCases,
    stats: result.stats,
    documents: result.documents,
  });
});

app.get('/api/sample/story.pdf', async (_req, res) => {
  try {
    const buffer = await renderPdf(sampleStoryModel());
    res.setHeader('content-disposition', `attachment; filename="${SAMPLE_STORY_ID}-sample-story.pdf"`);
    res.setHeader('content-type', 'application/pdf');
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.get('/api/sample/export', async (req, res) => {
  try {
    const doc = String(req.query.doc ?? 'cases').toLowerCase() as DocKind;
    const format = String(req.query.format ?? 'markdown').toLowerCase();
    const kind: DocKind = ['cases', 'strategy', 'plan', 'traceability'].includes(doc)
      ? doc
      : 'cases';
    const result = generateTestCases(parseStory(SAMPLE_STORY_TEXT));
    const stem = SAMPLE_STORY_ID;

    const isDocx = format === 'docx';
    const isPdf = format === 'pdf';
    const isCsv = format === 'csv';
    const isPlaywright = format === 'playwright';
    const isSelenium = format === 'selenium';
    const isGherkin = format === 'gherkin';
    const isJson = format === 'json';

    const suffix: Record<DocKind, string> = {
      cases: 'testcases',
      strategy: 'test-strategy',
      plan: 'test-plan',
      traceability: 'traceability',
    };

    let body: string | Buffer;
    let extension = 'md';
    let type = 'text/markdown';

    if (isPdf) {
      body = await renderPdf(modelFor(result, kind));
      extension = 'pdf';
      type = 'application/pdf';
    } else if (isDocx) {
      body = await renderDocx(modelFor(result, kind));
      extension = 'docx';
      type = DOCX_MIME;
    } else if (isCsv) {
      body = renderDocCsv(modelFor(result, kind));
      extension = 'csv';
      type = 'text/csv';
    } else if (isPlaywright) {
      body = toPlaywrightSpec(result);
      extension = 'spec.ts';
      type = 'text/plain';
    } else if (isSelenium) {
      body = toSeleniumJava(result);
      extension = 'java';
      type = 'text/plain';
    } else if (isGherkin) {
      body = toGherkin(result);
      extension = 'feature';
      type = 'text/plain';
    } else if (isJson) {
      body = toJson(result);
      extension = 'json';
      type = 'application/json';
    } else {
      body =
        kind === 'cases'
          ? toMarkdown(result)
          : kind === 'strategy'
            ? toStrategyMarkdown(result)
            : kind === 'plan'
              ? toPlanMarkdown(result)
              : toTraceabilityMarkdown(result);
    }

    res.setHeader('content-disposition', `attachment; filename="${stem}.${suffix[kind]}.${extension}"`);
    res.setHeader('content-type', type);
    res.send(body);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.get('/api/stories', async (_req, res) => {
  const stories = await listStories();
  res.json(
    stories.map((s) => ({
      id: s.id,
      title: s.title,
      link: s.link,
      tags: s.tags,
      caseCount: s.testCases.length,
      updatedAt: s.updatedAt,
    })),
  );
});

app.get('/api/stories/:id', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  res.json(withDocuments(story));
});

app.post('/api/stories', async (req: Request, res: Response) => {
  try {
    const { text, link, id, title, useLlm, documents } = req.body ?? {};
    const docList: { name: string; text: string; method?: string }[] = Array.isArray(documents)
      ? documents
          .filter((d: any) => d && typeof d.text === 'string' && d.text.trim())
          .map((d: any) => ({
            name: String(d.name ?? 'document'),
            text: String(d.text),
            method: d.method ? String(d.method) : undefined,
          }))
      : [];

    if (!text && !link && !docList.length) {
      return res.status(400).json({ error: 'Provide story text, at least one document, or a link' });
    }

    let storyText = String(text ?? '');
    let finalLink: string | undefined = link ? String(link) : undefined;
    let forcedId: string | undefined = id ? String(id).trim() : undefined;

    if (!storyText && !docList.length && finalLink) {
      const fetched = await fetchJiraStory(finalLink);
      storyText = fetched.text;
      forcedId = forcedId ?? fetched.id;
      finalLink = fetched.link;
    }

    const parts: string[] = [];
    if (storyText.trim()) parts.push(storyText.trim());
    for (const doc of docList) parts.push(doc.text.trim());
    const combined = parts.join('\n\n');

    const parsed = parseStory(combined, { id: forcedId, source: finalLink });
    if (title) parsed.title = String(title);

    const uniqueId = await ensureUniqueId(parsed.id);
    const now = new Date().toISOString();
    const story: StoredStory = {
      id: uniqueId,
      title: parsed.title,
      link: finalLink,
      sourceText: combined,
      sources: [
        ...(storyText.trim() ? [{ name: 'Pasted text', chars: storyText.trim().length, method: 'pasted' }] : []),
        ...docList.map((d) => ({ name: d.name, chars: d.text.length, method: d.method })),
      ],
      persona: parsed.persona,
      iWant: parsed.iWant,
      soThat: parsed.soThat,
      priority: parsed.priority,
      acceptanceCriteria: parsed.acceptanceCriteria,
      tags: parsed.tags,
      testCases: [],
      createdAt: now,
      updatedAt: now,
    };

    const { result, warning } = await runGeneration(story, Boolean(useLlm));
    story.testCases = result.testCases;
    await addStory(story);
    const payload = withDocuments(story);

    const notices = [warning];
    if (!storageIsDurable()) {
      notices.push(
        'Storage is not configured on this deployment, so this story is not saved. Connect Upstash Redis (KV_REST_API_URL / KV_REST_API_TOKEN) to keep stories between visits.',
      );
    }
    const notice = notices.filter(Boolean).join(' ');
    res.status(201).json(notice ? { ...payload, warning: notice } : payload);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.post('/api/stories/:id/generate', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  try {
    const { result, warning } = await runGeneration(story, Boolean(req.body?.useLlm));
    story.testCases = result.testCases;
    await updateStory(story.id, { testCases: result.testCases });
    const payload = withDocuments(story);
    res.json(warning ? { ...payload, warning } : payload);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.delete('/api/stories/:id', async (req, res) => {
  const ok = await removeStory(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Story not found' });
  res.status(204).end();
});

app.post('/api/stories/:id/testcases', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  const tc = normalizeCase(req.body ?? {}, story.id, nextTestCaseId(story));
  story.testCases.push(tc);
  await updateStory(story.id, { testCases: story.testCases });
  res.status(201).json(tc);
});

app.patch('/api/stories/:id/testcases/:tcId', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  const tc = story.testCases.find((t) => t.id === req.params.tcId);
  if (!tc) return res.status(404).json({ error: 'Test case not found' });
  Object.assign(tc, normalizePatch(req.body ?? {}));
  await updateStory(story.id, { testCases: story.testCases });
  res.json(tc);
});

app.delete('/api/stories/:id/testcases/:tcId', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  const before = story.testCases.length;
  story.testCases = story.testCases.filter((t) => t.id !== req.params.tcId);
  if (story.testCases.length === before) return res.status(404).json({ error: 'Test case not found' });
  await updateStory(story.id, { testCases: story.testCases });
  res.status(204).end();
});

app.get('/api/stories/:id/export', async (req, res) => {
  const story = await getStory(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  const result = toResult(story);
  const format = String(req.query.format ?? 'markdown').toLowerCase();
  const stem = story.id.replace(/[^A-Za-z0-9_-]+/g, '-');

  const picked = resolveExport(format, result, stem);
  if (!picked) return res.status(400).json({ error: `Unsupported format: ${format}` });

  const body = await picked.body();
  res.setHeader('content-disposition', `attachment; filename="${picked.filename}"`);
  res.setHeader('content-type', picked.type);
  res.send(body);
});

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface ExportEntry {
  filename: string;
  type: string;
  body: () => string | Buffer | Promise<Buffer>;
}

function resolveExport(format: string, result: GenerationResult, stem: string): ExportEntry | undefined {
  const pdf = (kind: DocKind) => () => renderPdf(modelFor(result, kind));
  const docx = (kind: DocKind) => () => renderDocx(modelFor(result, kind));
  const docCsv = (kind: DocKind) => () => renderDocCsv(modelFor(result, kind));

  const entries: Record<string, ExportEntry> = {
    markdown: { filename: `${stem}.testcases.md`, type: 'text/markdown', body: () => toMarkdown(result) },
    md: { filename: `${stem}.testcases.md`, type: 'text/markdown', body: () => toMarkdown(result) },
    json: { filename: `${stem}.testcases.json`, type: 'application/json', body: () => toJson(result) },
    csv: { filename: `${stem}.testcases.csv`, type: 'text/csv', body: () => toCsv(result) },
    gherkin: { filename: `${stem}.feature`, type: 'text/plain', body: () => toGherkin(result) },
    pdf: { filename: `${stem}.testcases.pdf`, type: 'application/pdf', body: pdf('cases') },
    docx: { filename: `${stem}.testcases.docx`, type: DOCX_MIME, body: docx('cases') },

    strategy: { filename: `${stem}.test-strategy.md`, type: 'text/markdown', body: () => toStrategyMarkdown(result) },
    'strategy-pdf': { filename: `${stem}.test-strategy.pdf`, type: 'application/pdf', body: pdf('strategy') },
    'strategy-docx': { filename: `${stem}.test-strategy.docx`, type: DOCX_MIME, body: docx('strategy') },
    'strategy-csv': { filename: `${stem}.test-strategy.csv`, type: 'text/csv', body: docCsv('strategy') },

    plan: { filename: `${stem}.test-plan.md`, type: 'text/markdown', body: () => toPlanMarkdown(result) },
    'plan-pdf': { filename: `${stem}.test-plan.pdf`, type: 'application/pdf', body: pdf('plan') },
    'plan-docx': { filename: `${stem}.test-plan.docx`, type: DOCX_MIME, body: docx('plan') },
    'plan-csv': { filename: `${stem}.test-plan.csv`, type: 'text/csv', body: docCsv('plan') },

    traceability: { filename: `${stem}.traceability.md`, type: 'text/markdown', body: () => toTraceabilityMarkdown(result) },
    'traceability-pdf': { filename: `${stem}.traceability.pdf`, type: 'application/pdf', body: pdf('traceability') },
    'traceability-docx': { filename: `${stem}.traceability.docx`, type: DOCX_MIME, body: docx('traceability') },
    'traceability-csv': { filename: `${stem}.traceability.csv`, type: 'text/csv', body: () => toTraceabilityCsv(result) },

    playwright: { filename: `${stem}.spec.ts`, type: 'text/plain', body: () => toPlaywrightSpec(result) },
    selenium: { filename: `${seleniumClassName(result)}.java`, type: 'text/plain', body: () => toSeleniumJava(result) },
  };

  return entries[format];
}

app.post('/api/extract', async (req, res) => {
  try {
    const { name, mime, data } = req.body ?? {};
    if (!data) return res.status(400).json({ error: 'No file data received' });
    const base64 = String(data).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) return res.status(400).json({ error: 'File was empty' });
    const result = await extractText(buffer, String(mime ?? ''), String(name ?? ''));
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.post('/api/parse-preview', (req, res) => {
  try {
    const { text, id, documents } = req.body ?? {};
    const parts: string[] = [];
    const pasted = String(text ?? '').trim();
    if (pasted) parts.push(pasted);
    if (Array.isArray(documents)) {
      for (const doc of documents) {
        if (doc && typeof doc.text === 'string' && doc.text.trim()) parts.push(String(doc.text).trim());
      }
    }
    const story = parseStory(parts.join('\n\n'), { id });
    res.json(story);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.post('/api/jira-preview', async (req, res) => {
  try {
    const link = String(req.body?.link ?? '');
    if (!extractJiraKey(link)) return res.status(400).json({ error: 'No Jira key found in link' });
    const fetched = await fetchJiraStory(link);
    res.json(fetched);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.post('/api/import-json', (req, res) => {
  try {
    const parsed = parseJsonStory(req.body?.story);
    res.json(parsed);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

async function runGeneration(
  story: StoredStory,
  useLlm: boolean,
): Promise<{ result: GenerationResult; warning?: string }> {
  const parsed = {
    ...parseStory(story.sourceText, { id: story.id }),
    title: story.title,
    persona: story.persona,
    iWant: story.iWant,
    soThat: story.soThat,
    tags: story.tags,
  };
  let extraCases: TestCase[] | undefined;
  let generator = 'story2cases-heuristics';
  let warning: string | undefined;

  if (useLlm) {
    if (!llmConfigured()) {
      warning =
        'LLM is not configured, so the built-in engine was used. Add an API key under Settings to enable AI augmentation.';
    } else {
      try {
        extraCases = await augmentWithLlm(parsed, story.testCases, {
          baseUrl: process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
          model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
        });
        generator = `story2cases-heuristics + ${process.env.LLM_MODEL ?? 'gpt-4o-mini'}`;
      } catch (error) {
        warning = `LLM step failed (${(error as Error).message}). Used the built-in engine instead.`;
      }
    }
  }

  return { result: generateTestCases(parsed, { extraCases, generator }), warning };
}

async function ensureUniqueId(base: string): Promise<string> {
  if (!(await storyIdExists(base))) return base;
  let n = 2;
  while (await storyIdExists(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

function normalizeCase(raw: any, storyId: string, id: string): TestCase {
  return {
    id,
    storyId,
    acId: raw.acId ? String(raw.acId) : undefined,
    title: String(raw.title ?? 'Untitled case'),
    type: raw.type ?? 'positive',
    priority: raw.priority ?? 'P1',
    preconditions: asStringArray(raw.preconditions),
    steps: Array.isArray(raw.steps)
      ? raw.steps.map((s: any) => ({
          action: String(s?.action ?? ''),
          expected: s?.expected ? String(s.expected) : undefined,
        }))
      : [],
    testData: raw.testData && typeof raw.testData === 'object' ? raw.testData : undefined,
    expectedResult: String(raw.expectedResult ?? ''),
    tags: asStringArray(raw.tags),
  };
}

function normalizePatch(raw: any): Partial<TestCase> {
  const patch: Partial<TestCase> = {};
  if (raw.title !== undefined) patch.title = String(raw.title);
  if (raw.type !== undefined) patch.type = raw.type;
  if (raw.priority !== undefined) patch.priority = raw.priority;
  if (raw.acId !== undefined) patch.acId = raw.acId ? String(raw.acId) : undefined;
  if (raw.preconditions !== undefined) patch.preconditions = asStringArray(raw.preconditions);
  if (raw.expectedResult !== undefined) patch.expectedResult = String(raw.expectedResult);
  if (raw.tags !== undefined) patch.tags = asStringArray(raw.tags);
  if (raw.steps !== undefined) {
    patch.steps = Array.isArray(raw.steps)
      ? raw.steps.map((s: any) => ({
          action: String(s?.action ?? ''),
          expected: s?.expected ? String(s.expected) : undefined,
        }))
      : [];
  }
  return patch;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === 'string') return value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return [];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  app.listen(PORT, () => {
    console.log(`story2cases web UI → http://localhost:${PORT}`);
    console.log(`  jira: ${jiraConfigured() ? 'configured' : 'not configured'}`);
  });
}

export { app };
