import type { AcceptanceCriterion, Priority, UserStory } from '../types.js';
import { clean, uniqueBy } from '../util.js';

const HEADING = /^\s*#{1,6}\s+(.*)$/;
const AC_HEADING =
  /^\s*(?:#{1,6}\s*)?(acceptance criteria|acceptance criterion|acceptance tests?|ac)\s*:?\s*$/i;
const BULLET = /^\s*(?:[-*+•‣▪◦·–—]|\d+[.)]|\(?\d+\)|\[\s?\])\s+(.*)$/;
const GHERKIN_KEYWORD = /\b(given|when|then|and|but)\b/gi;
const META_LINE =
  /^\s*(tags?|labels?|priority|epic|components?|story points?|assignee|sprint|fix ?version|release|story|story id|issue|ticket|persona|goal|value|source|generated|date|author|status)\s*[:\-]/i;
const AC_ITEM = /^\s*(?:AC|Acceptance Criterion|Criterion)\s*[-–—]?\s*(\d+)\s*[.:)\-–—]?\s+(.+)$/i;
const AC_TABLE_HEAD = /^\s*AC\s+(?:Criterion|Test Cases?|Description)\s*$/i;
const SECTION_WORD =
  /^\s*(user stor(?:y|ies)|stor(?:y|ies)|acceptance criteria|acceptance criterion|scope|overview|description|background|context|requirements?|notes?|tags|priority)\s*$/i;

export interface ParseOptions {
  id?: string;
  source?: string;
}

export function parseStory(raw: string, opts: ParseOptions = {}): UserStory {
  const lines = raw.split(/\r?\n/);
  const title = extractTitle(lines);
  const persona = field(raw, /as an?\s+([^,.\n]+?)[,.]?\s*(?:i want|i need|i'd like|i would like)/i);
  const iWant = field(
    raw,
    /(?:i want|i need|i'd like|i would like)\s+([^,.\n]+?)(?:[.\n]|,?\s*so that)/i,
  );
  const soThat = field(raw, /so that\s+([^.\n]+)/i);
  const acTexts = extractAcceptanceCriteria(lines);

  return {
    id: opts.id ?? extractStoryId(raw) ?? 'STORY-1',
    title,
    persona,
    iWant,
    soThat,
    priority: extractPriority(raw),
    acceptanceCriteria: acTexts.map((text, i) => toCriterion(text, i + 1)),
    tags: extractTags(raw),
    source: opts.source,
  };
}

export function parseJsonStory(input: unknown, opts: ParseOptions = {}): UserStory {
  const obj = input as Record<string, any>;
  const fields = (obj?.fields ?? obj) as Record<string, any>;

  const title = fields.summary ?? fields.title ?? obj?.title ?? 'Untitled story';
  const description = fields.description ?? obj?.description ?? '';
  const id =
    opts.id ??
    obj?.key ??
    fields.id ??
    fields.key ??
    extractStoryId(`${title} ${description}`) ??
    'STORY-1';

  const acSource: string[] = [];
  if (Array.isArray(fields.acceptanceCriteria)) {
    for (const ac of fields.acceptanceCriteria) {
      acSource.push(typeof ac === 'string' ? ac : String(ac?.text ?? ac?.title ?? ''));
    }
  }
  if (!acSource.length && typeof description === 'string') {
    return parseStory(`# ${title}\n\n${description}`, { ...opts, id });
  }

  const text = acSource.length ? `# ${title}\n\nAcceptance Criteria\n${acSource.map((a) => `- ${a}`).join('\n')}` : `# ${title}\n\n${description}`;
  return parseStory(text, { ...opts, id });
}

function extractTitle(lines: string[]): string {
  const heading = lines
    .filter((l) => !AC_HEADING.test(l))
    .map((l) => l.match(HEADING))
    .find((m): m is RegExpMatchArray => !!m);
  if (heading) return clean(heading[1]);

  const index = lines.findIndex(
    (l) =>
      l.trim() &&
      !BULLET.test(l) &&
      !AC_HEADING.test(l) &&
      !META_LINE.test(l) &&
      !/^(as an?|i want|i need|so that|acceptance)/i.test(l.trim()),
  );
  if (index < 0) return 'Untitled story';

  // Extracted PDF / Word text wraps long titles across lines, so keep joining
  // short continuation lines until a metadata line or a blank line appears.
  const parts = [lines[index].trim()];
  for (let i = index + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) break;
    if (META_LINE.test(line) || HEADING.test(line) || BULLET.test(line)) break;
    if (AC_HEADING.test(line) || SECTION_WORD.test(line)) break;
    if (line.length > 90) break;
    parts.push(line);
  }
  return clean(parts.join(' '));
}

function field(text: string, re: RegExp): string | undefined {
  const m = text.match(re);
  return m ? clean(m[1]) : undefined;
}

function extractStoryId(text: string): string | undefined {
  const m = text.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
  return m ? m[1] : undefined;
}

function extractPriority(text: string): Priority | undefined {
  const m = text.match(/priority\s*[:\-]?\s*(p[0-3]|high|medium|low|critical|blocker)/i);
  if (!m) return undefined;
  const v = m[1].toLowerCase();
  if (v === 'critical' || v === 'blocker' || v === 'high' || v === 'p0') return 'P0';
  if (v === 'medium' || v === 'p1') return 'P1';
  return 'P2';
}

function extractTags(text: string): string[] {
  const tags: string[] = [];
  const line = text.match(/tags?\s*[:\-]\s*(.+)/i);
  if (line) tags.push(...line[1].split(/[,;]/).map((t) => clean(t)));
  for (const m of text.matchAll(/(?:^|\s)#([a-z0-9_-]{2,})/gi)) {
    tags.push(m[1]);
  }
  return uniqueBy(tags.filter(Boolean), (t) => t.toLowerCase());
}

function extractAcceptanceCriteria(lines: string[]): string[] {
  const hasAcHeading = lines.some((l) => AC_HEADING.test(l));

  const scope = hasAcHeading ? linesAfterAcHeading(lines) : lines;

  const numbered = collectNumberedCriteria(scope);
  if (numbered.length) return numbered;

  const items: string[] = [];
  let current: string | null = null;

  const flush = () => {
    if (current) {
      const text = clean(current);
      if (text) items.push(text);
    }
    current = null;
  };

  for (const raw of scope) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (META_LINE.test(line)) continue;

    const bullet = line.match(BULLET);
    if (bullet) {
      flush();
      current = clean(bullet[1]);
      continue;
    }

    // Wrapped text from PDFs and Word arrives as separate lines. Join it onto
    // the criterion above instead of starting a new one, and stop at a section
    // heading so the next section is not swallowed.
    if (current && !SECTION_WORD.test(line) && !AC_HEADING.test(line)) {
      current = `${current} ${line}`;
      continue;
    }

    flush();
    if (!SECTION_WORD.test(line) && !AC_HEADING.test(line)) current = line;
  }
  flush();

  return items.filter(Boolean);
}

/**
 * Text extracted from PDFs and Word docs often keeps `AC-n` row labels from a
 * table. When present, treat each label as the start of a criterion and append
 * any wrapped continuation lines that follow it.
 */
function collectNumberedCriteria(lines: string[]): string[] {
  const items: string[] = [];
  let current: string[] | null = null;

  const flush = () => {
    if (current) {
      const text = clean(current.join(' '));
      if (text) items.push(text);
    }
    current = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (AC_TABLE_HEAD.test(line)) continue;

    const match = line.match(AC_ITEM);
    if (match) {
      flush();
      current = [match[2]];
      continue;
    }

    if (current) {
      const bullet = line.match(BULLET);
      current.push(bullet ? bullet[1] : line);
    }
  }
  flush();

  return items;
}

function linesAfterAcHeading(lines: string[]): string[] {
  const start = lines.findIndex((l) => AC_HEADING.test(l));
  if (start < 0) return lines;

  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (HEADING.test(line)) break;
    if (SECTION_WORD.test(line)) break;
    out.push(line);
  }
  return out;
}

function toCriterion(text: string, n: number): AcceptanceCriterion {
  const id = `AC-${n}`;
  GHERKIN_KEYWORD.lastIndex = 0;
  if (!GHERKIN_KEYWORD.test(text)) {
    return { id, text, raw: text };
  }

  const tokens = text.split(/\b(given|when|then|and|but)\b/i);
  const acc = { given: [] as string[], when: [] as string[], then: [] as string[] };
  let current: 'given' | 'when' | 'then' | null = null;

  for (let i = 1; i < tokens.length; i += 2) {
    const kw = tokens[i].toLowerCase();
    const val = clean(tokens[i + 1] ?? '');
    if (kw === 'and' || kw === 'but') {
      if (current && val) acc[current].push(val);
      continue;
    }
    current = kw as 'given' | 'when' | 'then';
    if (val) acc[current].push(val);
  }

  const join = (a: string[]) => (a.length ? a.join(' and ') : undefined);
  return {
    id,
    text,
    raw: text,
    given: join(acc.given),
    when: join(acc.when),
    then: join(acc.then),
  };
}
