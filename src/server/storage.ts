import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A tiny key/value store. Two backends are supported:
 *
 * - `file`    — JSON files on disk. Used locally and on hosts with a real
 *               filesystem (Render, Railway, Fly.io, a VPS).
 * - `upstash` — Upstash Redis over its REST API. Used on serverless hosts such
 *               as Vercel, where the filesystem is read-only and ephemeral.
 *
 * Vercel KV is Upstash underneath, so both `UPSTASH_REDIS_REST_*` and
 * `KV_REST_API_*` environment variables are accepted.
 */
export interface KeyValueStore {
  readonly kind: 'file' | 'upstash';
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
}

const DEFAULT_DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));

class FileStore implements KeyValueStore {
  readonly kind = 'file' as const;
  private readonly dir: string;

  constructor(dir = process.env.S2C_DATA_DIR ?? DEFAULT_DATA_DIR) {
    this.dir = dir;
  }

  async read(key: string): Promise<string | null> {
    const file = this.pathFor(key);
    if (!existsSync(file)) return null;
    return readFileSync(file, 'utf8');
  }

  async write(key: string, value: string): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    const file = this.pathFor(key);
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, value, 'utf8');
    renameSync(tmp, file);
  }

  private pathFor(key: string): string {
    return join(this.dir, `${key}.json`);
  }
}

class UpstashStore implements KeyValueStore {
  readonly kind = 'upstash' as const;
  private readonly base: string;
  private readonly token: string;

  constructor(base: string, token: string) {
    this.base = base.replace(/\/$/, '');
    this.token = token;
  }

  async read(key: string): Promise<string | null> {
    const res = await fetch(`${this.base}/get/${encodeURIComponent(key)}`, {
      headers: { authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) throw new Error(`Storage read failed (${res.status})`);
    const body = (await res.json()) as { result?: string | null };
    return body.result ?? null;
  }

  async write(key: string, value: string): Promise<void> {
    const res = await fetch(`${this.base}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'text/plain' },
      body: value,
    });
    if (!res.ok) throw new Error(`Storage write failed (${res.status})`);
  }
}

function upstashConfig(): { base: string; token: string } | null {
  const base =
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.KV_REST_API_URL ??
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.KV_REST_API_TOKEN ??
    '';
  return base && token ? { base, token } : null;
}

let instance: KeyValueStore | null = null;

export function getStore(): KeyValueStore {
  if (instance) return instance;
  const remote = upstashConfig();
  instance = remote ? new UpstashStore(remote.base, remote.token) : new FileStore();
  return instance;
}

export function storageLabel(): string {
  const store = getStore();
  return store.kind === 'upstash' ? 'upstash-redis' : 'local-files';
}
