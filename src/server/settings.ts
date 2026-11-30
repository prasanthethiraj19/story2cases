import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Settings {
  llmBaseUrl?: string;
  llmModel?: string;
  llmApiKey?: string;
  jiraBaseUrl?: string;
  jiraEmail?: string;
  jiraToken?: string;
}

const DATA_DIR =
  process.env.S2C_DATA_DIR ?? fileURLToPath(new URL('../../data', import.meta.url));
const FILE = join(DATA_DIR, 'settings.json');

export function loadSettings(): Settings {
  if (!existsSync(FILE)) return {};
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Settings;
  } catch {
    return {};
  }
}

export function saveSettings(patch: Settings): Settings {
  const next: Settings = { ...loadSettings() };
  for (const [key, value] of Object.entries(patch) as [keyof Settings, unknown][]) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) next[key] = text;
    else delete next[key];
  }
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  renameSync(tmp, FILE);
  applySettings(next);
  return next;
}

const ENV_MAP: [keyof Settings, string][] = [
  ['llmBaseUrl', 'LLM_BASE_URL'],
  ['llmModel', 'LLM_MODEL'],
  ['llmApiKey', 'LLM_API_KEY'],
  ['jiraBaseUrl', 'JIRA_BASE_URL'],
  ['jiraEmail', 'JIRA_EMAIL'],
  ['jiraToken', 'JIRA_TOKEN'],
];

const managed = new Set<string>();

export function applySettings(settings: Settings): void {
  for (const [field, envName] of ENV_MAP) {
    const value = settings[field];
    if (value) {
      process.env[envName] = value;
      managed.add(envName);
    } else if (managed.has(envName)) {
      delete process.env[envName];
      managed.delete(envName);
    }
  }
}

export function llmConfigured(): boolean {
  return Boolean(process.env.LLM_API_KEY || process.env.OPENAI_API_KEY);
}
