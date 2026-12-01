import { BlobError, BlobPreconditionFailedError, get, list, put } from "@vercel/blob";

import { retry } from "./retry";
import { sanitizeKey, type Store } from "./store";

const PREFIX = "parallax/";
const UPDATE_ATTEMPTS = 6;

/** Marks a blob write conflict for retry, preserving the original error. */
class RetryableBlobError extends Error {
  constructor(readonly inner: unknown) {
    super("Retryable blob conflict");
    this.name = "RetryableBlobError";
  }
}

export type BlobStoreOptions = {
  token?: string;
};

export class BlobStore implements Store {
  private token: string | undefined;

  constructor(opts: BlobStoreOptions = {}) {
    this.token = opts.token ?? process.env.BLOB_READ_WRITE_TOKEN;
  }

  private pathFor(key: string): string {
    return `${PREFIX}${sanitizeKey(key, 160)}.json`;
  }

  private async readRaw(pathname: string): Promise<{ text: string; etag: string } | null> {
    const res = await get(pathname, {
      access: "private",
      useCache: false,
      token: this.token,
    });
    if (res === null || res.stream === null) return null;
    const text = await new Response(res.stream).text();
    return { text, etag: res.blob.etag };
  }

  async get(key: string): Promise<string | null> {
    const found = await this.readRaw(this.pathFor(key));
    return found?.text ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    const pathname = this.pathFor(key);
    const found = await this.readRaw(pathname);
    await put(pathname, value, {
      access: "private",
      allowOverwrite: found !== null,
      cacheControlMaxAge: 60,
      token: this.token,
      ...(found ? { ifMatch: found.etag } : {}),
    });
  }

  async listFiles(prefix: string): Promise<string[]> {
    const pathPrefix = `${PREFIX}${sanitizeKey(prefix, 160)}`;
    const out: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: pathPrefix, cursor, token: this.token });
      for (const blob of page.blobs) {
        if (!blob.pathname.startsWith(PREFIX) || !blob.pathname.endsWith(".json")) {
          continue;
        }
        out.push(blob.pathname.slice(PREFIX.length, -".json".length));
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }

  async update<T>(
    key: string,
    updater: (current: T | null) => T | Promise<T>
  ): Promise<T> {
    const pathname = this.pathFor(key);
    try {
      return await retry(
        async () => {
          const found = await this.readRaw(pathname);
          const next = await updater(
            found === null ? null : (JSON.parse(found.text) as T)
          );
          try {
            await put(pathname, JSON.stringify(next), {
              access: "private",
              allowOverwrite: found !== null,
              cacheControlMaxAge: 60,
              token: this.token,
              ...(found ? { ifMatch: found.etag } : {}),
            });
          } catch (e) {
            if (e instanceof BlobPreconditionFailedError) {
              throw new RetryableBlobError(e);
            }
            if (e instanceof BlobError && found === null) {
              throw new RetryableBlobError(e);
            }
            throw e;
          }
          return next;
        },
        {
          attempts: UPDATE_ATTEMPTS,
          shouldRetry: (e) => e instanceof RetryableBlobError,
        }
      );
    } catch (e) {
      if (e instanceof RetryableBlobError) {
        const inner = e.inner instanceof Error ? e.inner.message : String(e.inner);
        throw new Error(
          `Spend ledger could not be updated safely (${inner}). The check was refused.`
        );
      }
      throw e;
    }
  }
}
