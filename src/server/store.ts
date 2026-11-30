import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AcceptanceCriterion, TestCase } from '../types.js';
import { pad } from '../util.js';

export interface StorySource {
  name: string;
  chars: number;
  method?: string;
}

export interface StoredStory {
  id: string;
  title: string;
  link?: string;
  sourceText: string;
  sources?: StorySource[];
  persona?: string;
  iWant?: string;
  soThat?: string;
  priority?: string;
  acceptanceCriteria: AcceptanceCriterion[];
  tags: string[];
  testCases: TestCase[];
  createdAt: string;
  updatedAt: string;
}

interface Db {
  stories: StoredStory[];
}

const DATA_DIR =
  process.env.S2C_DATA_DIR ?? fileURLToPath(new URL('../../data', import.meta.url));
const DB_FILE = join(DATA_DIR, 'db.json');

let cache: Db | null = null;

function load(): Db {
  if (cache) return cache;
  if (!existsSync(DB_FILE)) {
    cache = { stories: [] };
    return cache;
  }
  cache = JSON.parse(readFileSync(DB_FILE, 'utf8')) as Db;
  return cache;
}

function persist(db: Db): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  renameSync(tmp, DB_FILE);
  cache = db;
}

export function listStories(): StoredStory[] {
  return load()
    .stories.map((s) => ({ ...s, testCases: s.testCases }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getStory(id: string): StoredStory | undefined {
  return load().stories.find((s) => s.id === id);
}

export function storyIdExists(id: string): boolean {
  return load().stories.some((s) => s.id === id);
}

export function addStory(story: StoredStory): StoredStory {
  const db = load();
  db.stories.push(story);
  persist(db);
  return story;
}

export function updateStory(id: string, patch: Partial<StoredStory>): StoredStory | undefined {
  const db = load();
  const story = db.stories.find((s) => s.id === id);
  if (!story) return undefined;
  Object.assign(story, patch, { updatedAt: new Date().toISOString() });
  persist(db);
  return story;
}

export function removeStory(id: string): boolean {
  const db = load();
  const before = db.stories.length;
  db.stories = db.stories.filter((s) => s.id !== id);
  if (db.stories.length === before) return false;
  persist(db);
  return true;
}

export function nextTestCaseId(story: StoredStory): string {
  const max = story.testCases
    .map((tc) => Number(tc.id.replace(/\D+/g, '')))
    .filter((n) => Number.isFinite(n))
    .reduce((a, b) => Math.max(a, b), 0);
  return `TC-${pad(max + 1)}`;
}

export function touch(story: StoredStory): void {
  updateStory(story.id, { testCases: story.testCases });
}
