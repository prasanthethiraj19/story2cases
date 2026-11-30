import type { AcceptanceCriterion, TestCase } from '../types.js';
import { pad } from '../util.js';
import { getStore } from './storage.js';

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

const DB_KEY = 'db';

let cache: Db | null = null;
let loaded = false;

async function load(): Promise<Db> {
  if (cache && loaded) return cache;
  const raw = await getStore().read(DB_KEY);
  cache = raw ? (JSON.parse(raw) as Db) : { stories: [] };
  loaded = true;
  return cache;
}

async function persist(db: Db): Promise<void> {
  await getStore().write(DB_KEY, JSON.stringify(db, null, 2));
  cache = db;
  loaded = true;
}

export async function listStories(): Promise<StoredStory[]> {
  const db = await load();
  return db.stories
    .map((s) => ({ ...s, testCases: s.testCases }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getStory(id: string): Promise<StoredStory | undefined> {
  const db = await load();
  return db.stories.find((s) => s.id === id);
}

export async function storyIdExists(id: string): Promise<boolean> {
  const db = await load();
  return db.stories.some((s) => s.id === id);
}

export async function addStory(story: StoredStory): Promise<StoredStory> {
  const db = await load();
  db.stories.push(story);
  await persist(db);
  return story;
}

export async function updateStory(
  id: string,
  patch: Partial<StoredStory>,
): Promise<StoredStory | undefined> {
  const db = await load();
  const story = db.stories.find((s) => s.id === id);
  if (!story) return undefined;
  Object.assign(story, patch, { updatedAt: new Date().toISOString() });
  await persist(db);
  return story;
}

export async function removeStory(id: string): Promise<boolean> {
  const db = await load();
  const before = db.stories.length;
  db.stories = db.stories.filter((s) => s.id !== id);
  if (db.stories.length === before) return false;
  await persist(db);
  return true;
}

export function nextTestCaseId(story: StoredStory): string {
  const max = story.testCases
    .map((tc) => Number(tc.id.replace(/\D+/g, '')))
    .filter((n) => Number.isFinite(n))
    .reduce((a, b) => Math.max(a, b), 0);
  return `TC-${pad(max + 1)}`;
}

export async function touch(story: StoredStory): Promise<void> {
  await updateStory(story.id, { testCases: story.testCases });
}
