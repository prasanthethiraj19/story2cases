import { getStore } from './storage.js';

export interface Settings {
  llmBaseUrl?: string;
  llmModel?: string;
  llmApiKey?: string;
  jiraBaseUrl?: string;
  jiraEmail?: string;
  jiraToken?: string;
}

const SETTINGS_KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const raw = await getStore().read(SETTINGS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Settings;
  } catch {
    return {};
  }
}

export async function saveSettings(patch: Settings): Promise<Settings> {
  const next: Settings = { ...(await loadSettings()) };
  for (const [key, value] of Object.entries(patch) as [keyof Settings, unknown][]) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) next[key] = text;
    else delete next[key];
  }
  await getStore().write(SETTINGS_KEY, JSON.stringify(next, null, 2));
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
