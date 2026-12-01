import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import * as path from "node:path";

export type Store = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  update<T>(
    key: string,
    updater: (current: T | null) => T | Promise<T>
  ): Promise<T>;
  /** Stored keys (sans `.json`) under prefix. Absent when unlistable. */
  listFiles?(prefix: string): Promise<string[]>;
};

export function dataDir(): string {
  if (process.env.PARALLAX_DATA_DIR) return process.env.PARALLAX_DATA_DIR;
  if (process.env.VERCEL) return "/tmp/parallax";
  return path.join(process.cwd(), "data", "runtime");
}

export function publishedDir(): string {
  return path.join(process.cwd(), "data", "published");
}

export function sanitizeKey(key: string, maxLen: number): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, maxLen);
}

const LOCK_ATTEMPTS = 80;
const LOCK_STALE_MS = 15_000;

export type FileStoreOptions = { dir?: string };

export class FileStore implements Store {
  private dir: string;

  constructor(opts: FileStoreOptions = {}) {
    this.dir = opts.dir ?? dataDir();
  }

  private fileFor(key: string): string {
    return path.join(this.dir, `${sanitizeKey(key, 180)}.json`);
  }

  private lockPath(): string {
    return path.join(this.dir, ".lock");
  }

  async get(key: string): Promise<string | null> {
    try {
      return await readFile(this.fileFor(key), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async set(key: string, value: string): Promise<void> {
    const file = this.fileFor(key);
    await mkdir(this.dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, value, "utf8");
    await rename(tmp, file);
  }

  async listFiles(prefix: string): Promise<string[]> {
    try {
      const names = await readdir(this.dir);
      return names
        .filter((n) => n.startsWith(prefix) && n.endsWith(".json"))
        .map((n) => n.slice(0, -".json".length));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
  }

  async update<T>(
    key: string,
    updater: (current: T | null) => T | Promise<T>
  ): Promise<T> {
    await this.lock();
    try {
      const raw = await this.get(key);
      const next = await updater(raw === null ? null : (JSON.parse(raw) as T));
      await this.set(key, JSON.stringify(next));
      return next;
    } finally {
      await this.unlock();
    }
  }

  private async lock(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const lockDir = this.lockPath();
    for (let attempt = 1; attempt <= LOCK_ATTEMPTS; attempt++) {
      try {
        await mkdir(lockDir);
        return;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
      try {
        const st = await stat(lockDir);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
          await rm(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, 25 + attempt * 5));
    }
    throw new Error("Could not lock the spend ledger.");
  }

  private async unlock(): Promise<void> {
    await rm(this.lockPath(), { recursive: true, force: true });
  }
}

export class MemoryStore implements Store {
  private data = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    const value = this.data.get(key);
    return value === undefined ? null : value;
  }

  async set(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }

  async update<T>(
    key: string,
    updater: (current: T | null) => T | Promise<T>
  ): Promise<T> {
    const raw = await this.get(key);
    const next = await updater(raw === null ? null : (JSON.parse(raw) as T));
    await this.set(key, JSON.stringify(next));
    return next;
  }
}
