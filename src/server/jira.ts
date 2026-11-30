export interface FetchedStory {
  id: string;
  title: string;
  text: string;
  link: string;
}

const KEY_FROM_URL = /(?:browse\/|selectedIssue=|issueKey=)([A-Z][A-Z0-9]+-\d+)/i;

export function extractJiraKey(link: string): string | undefined {
  const m = link.match(KEY_FROM_URL) ?? link.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
  return m ? m[1].toUpperCase() : undefined;
}

export function jiraConfigured(): boolean {
  return Boolean(process.env.JIRA_BASE_URL && (process.env.JIRA_TOKEN || process.env.JIRA_PASSWORD));
}

export async function fetchJiraStory(link: string): Promise<FetchedStory> {
  const key = extractJiraKey(link);
  if (!key) throw new Error('Could not find a Jira issue key in that link.');

  const base = (process.env.JIRA_BASE_URL ?? new URL(link).origin).replace(/\/$/, '');
  const token = process.env.JIRA_TOKEN;
  const auth = token
    ? `Bearer ${token}`
    : process.env.JIRA_EMAIL && process.env.JIRA_PASSWORD
      ? `Basic ${Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_PASSWORD}`).toString('base64')}`
      : undefined;

  if (!auth) {
    throw new Error(
      'Jira is not configured. Set JIRA_BASE_URL + JIRA_TOKEN (or JIRA_EMAIL + JIRA_PASSWORD), or paste the story text directly.',
    );
  }

  const res = await fetch(`${base}/rest/api/3/issue/${key}`, {
    headers: { accept: 'application/json', authorization: auth },
  });
  if (!res.ok) throw new Error(`Jira fetch failed: ${res.status} ${await res.text()}`);

  const issue = (await res.json()) as any;
  const fields = issue.fields ?? {};
  const title = `${key} — ${fields.summary ?? 'Untitled'}`;
  const description = adfToText(fields.description);
  const acList: string[] = [];
  const ac = fields.customfield_acceptance_criteria ?? fields.acceptanceCriteria;
  if (typeof ac === 'string') acList.push(...ac.split(/\r?\n/).filter(Boolean));
  else if (ac) acList.push(adfToText(ac));

  const text = [
    `# ${title}`,
    '',
    description,
    '',
    acList.length ? '## Acceptance Criteria\n' + acList.map((a) => `- ${a}`).join('\n') : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { id: key, title, text, link: `${base}/browse/${key}` };
}

function adfToText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  const parts: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'text') parts.push(n.text ?? '');
    if (n.type === 'paragraph' || n.type === 'listItem' || n.type === 'heading') {
      if (n.content) n.content.forEach(walk);
      parts.push('\n');
      return;
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(node);
  return parts.join('').replace(/\n{3,}/g, '\n\n').trim();
}
