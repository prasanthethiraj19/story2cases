#!/usr/bin/env node
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { Command } from 'commander';

import { parseJsonStory, parseStory } from './parsers/story.js';
import { generateTestCases } from './core/generator.js';
import { augmentWithLlm } from './core/llm.js';
import { toMarkdown } from './exporters/markdown.js';
import { toJson } from './exporters/json.js';
import { toCsv } from './exporters/csv.js';
import { toGherkin } from './exporters/gherkin.js';
import {
  toPlanMarkdown,
  toStrategyMarkdown,
  toTraceabilityCsv,
  toTraceabilityMarkdown,
} from './exporters/documents.js';
import { toPlaywrightSpec } from './codegen/playwright.js';
import { seleniumClassName, toSeleniumJava } from './codegen/selenium.js';
import { modelFor, type DocKind } from './exporters/model.js';
import { renderPdf } from './exporters/pdf.js';
import { renderDocx } from './exporters/docx.js';
import { renderDocCsv } from './exporters/docCsv.js';
import type { GenerationResult } from './types.js';

const program = new Command();

program
  .name('story2cases')
  .description('Generate structured, traceable test cases from a user story / acceptance criteria')
  .version('0.1.0')
  .requiredOption('-i, --in <file>', 'input story file (.md, .txt, or .json)')
  .option('-o, --out <dir>', 'output directory', '.')
  .option(
    '-f, --format <formats>',
    'comma list: markdown,json,csv,gherkin,pdf,docx,strategy,plan,traceability,strategy-pdf,plan-pdf,traceability-pdf,playwright,selenium',
    'markdown,json,csv,strategy,plan,traceability',
  )
  .option('--id <id>', 'override the story id')
  .option('--stdout', 'print the markdown export to stdout', false)
  .option('--llm', 'augment coverage with an LLM (OpenAI-compatible)', false)
  .option('--llm-model <model>', 'LLM model name', process.env.LLM_MODEL ?? 'gpt-4o-mini')
  .option('--llm-base <url>', 'LLM base URL', process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1')
  .action(async (opts) => {
    try {
      const result = await run(opts);
      report(result, opts);
    } catch (error) {
      console.error(`\u2717 ${(error as Error).message}`);
      process.exitCode = 1;
    }
  });

async function run(opts: any): Promise<GenerationResult> {
  const inputPath = resolve(opts.in);
  const raw = await readFile(inputPath, 'utf8');
  const source = basename(inputPath);

  const story =
    extname(inputPath).toLowerCase() === '.json'
      ? parseJsonStory(JSON.parse(raw), { id: opts.id, source })
      : parseStory(raw, { id: opts.id, source });

  let extraCases = undefined;
  let generator = 'story2cases-heuristics';
  if (opts.llm) {
    extraCases = await augmentWithLlm(story, [], {
      baseUrl: opts.llmBase,
      model: opts.llmModel,
    });
    generator = `story2cases-heuristics + ${opts.llmModel}`;
  }

  const result = generateTestCases(story, { extraCases, generator });

  const outDir = resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const formats = String(opts.format)
    .split(',')
    .map((f) => f.trim().toLowerCase())
    .filter(Boolean);
  const stem = story.id.replace(/[^A-Za-z0-9_-]+/g, '-');

  if (formats.includes('markdown')) {
    await writeFile(join(outDir, `${stem}.testcases.md`), toMarkdown(result), 'utf8');
  }
  if (formats.includes('json')) {
    await writeFile(join(outDir, `${stem}.testcases.json`), toJson(result), 'utf8');
  }
  if (formats.includes('csv')) {
    await writeFile(join(outDir, `${stem}.testcases.csv`), toCsv(result), 'utf8');
  }
  if (formats.includes('gherkin')) {
    await writeFile(join(outDir, `${stem}.feature`), toGherkin(result), 'utf8');
  }
  if (formats.includes('strategy')) {
    await writeFile(join(outDir, `${stem}.test-strategy.md`), toStrategyMarkdown(result), 'utf8');
  }
  if (formats.includes('plan')) {
    await writeFile(join(outDir, `${stem}.test-plan.md`), toPlanMarkdown(result), 'utf8');
  }
  if (formats.includes('traceability')) {
    await writeFile(join(outDir, `${stem}.traceability.md`), toTraceabilityMarkdown(result), 'utf8');
    await writeFile(join(outDir, `${stem}.traceability.csv`), toTraceabilityCsv(result), 'utf8');
  }
  if (formats.includes('playwright')) {
    await writeFile(join(outDir, `${stem}.spec.ts`), toPlaywrightSpec(result), 'utf8');
  }
  if (formats.includes('selenium')) {
    await writeFile(join(outDir, `${seleniumClassName(result)}.java`), toSeleniumJava(result), 'utf8');
  }
  if (formats.includes('pdf')) {
    await writeFile(join(outDir, `${stem}.testcases.pdf`), await renderPdf(modelFor(result, 'cases')));
  }
  if (formats.includes('docx')) {
    await writeFile(join(outDir, `${stem}.testcases.docx`), await renderDocx(modelFor(result, 'cases')));
  }

  const docFiles: Array<[DocKind, string]> = [
    ['strategy', 'test-strategy'],
    ['plan', 'test-plan'],
    ['traceability', 'traceability'],
  ];
  for (const [kind, base] of docFiles) {
    if (formats.includes(`${kind}-pdf`)) {
      await writeFile(join(outDir, `${stem}.${base}.pdf`), await renderPdf(modelFor(result, kind)));
    }
    if (formats.includes(`${kind}-docx`)) {
      await writeFile(join(outDir, `${stem}.${base}.docx`), await renderDocx(modelFor(result, kind)));
    }
    if (formats.includes(`${kind}-csv`)) {
      await writeFile(join(outDir, `${stem}.${base}.csv`), renderDocCsv(modelFor(result, kind)), 'utf8');
    }
  }

  return result;
}

function label(id: string, title: string): string {
  return title.startsWith(id) ? title : `${id} — ${title}`;
}

function report(result: GenerationResult, opts: any): void {
  const { story, testCases, stats } = result;
  if (opts.stdout) {
    console.log(toMarkdown(result));
    return;
  }
  console.log(`\u2713 ${label(story.id, story.title)}`);
  console.log(`  Generated ${stats.total} test cases across ${story.acceptanceCriteria.length} acceptance criteria`);
  console.log(`  By type: ${Object.entries(stats.byType).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  console.log(`  Written to: ${resolve(opts.out)}`);
  console.log('');
  for (const tc of testCases) {
    console.log(`  ${tc.id}  [${tc.type}/${tc.priority}] ${tc.title}`);
  }
}

program.parseAsync(process.argv);
