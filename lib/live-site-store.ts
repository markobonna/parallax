/**
 * On someone's own computer, the site shows the live site's checks as well as
 * its own: anything not saved locally is fetched from the live site, and the
 * two Explore lists are merged by date. A check fetched from the live site is
 * saved on this computer (a check never changes), so each one is downloaded
 * once; only the small Explore list and latest-check pointers are re-fetched.
 * Writes stay local (finished checks are uploaded separately, see
 * app/api/check/route.ts).
 */
import { PUBLIC_SITE } from "./format";
import type { Store } from "./store";

/** Keys the live site hands out: checks, an article's latest check, the Explore list. */
export const PUBLIC_KEY_RE = /^(result_[\w-]{4,40}|latest_[\p{L}\p{N}_-]+|explore_index)$/u;
export const EXPLORE_KEY = "explore_index";
const EXPLORE_MAX = 500;
/** A check never changes once saved; the latest-check pointers and Explore list do. */
const FRESH_MS = 30_000;

type Entry = { id: string; title: string; createdAt: string; cards: number };

// Shared across requests: each page render makes a new store.
const cache = new Map<string, { value: string | null; at: number }>();

async function fromLiveSite(key: string): Promise<string | null> {
  const hit = cache.get(key);
  const keep = key.startsWith("result_") && hit?.value != null;
  if (hit && (keep || Date.now() - hit.at < FRESH_MS)) return hit.value;
  let value: string | null = null;
  try {
    const res = await fetch(`${PUBLIC_SITE}/api/store?key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    value = res.ok ? await res.text() : null;
  } catch {
    // Live site unreachable: show what's on this computer.
    return hit?.value ?? null;
  }
  cache.set(key, { value, at: Date.now() });
  return value;
}

function parseEntries(raw: string | null): Entry[] {
  try {
    const list = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Both lists, newest first, one entry per article (the newest check). */
export function mergeExplore(a: Entry[], b: Entry[]): Entry[] {
  const byTitle = new Map<string, Entry>();
  for (const e of [...a, ...b]) {
    const seen = byTitle.get(e.title);
    if (!seen || e.createdAt > seen.createdAt) byTitle.set(e.title, e);
  }
  return [...byTitle.values()].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, EXPLORE_MAX);
}

export class LiveSiteStore implements Store {
  constructor(private local: Store) {}

  async get(key: string): Promise<string | null> {
    const local = await this.local.get(key);
    if (key === EXPLORE_KEY) {
      const live = await fromLiveSite(key);
      return JSON.stringify(mergeExplore(parseEntries(local), parseEntries(live)));
    }
    if (local !== null || !PUBLIC_KEY_RE.test(key)) return local;
    const live = await fromLiveSite(key);
    if (live !== null && key.startsWith("result_")) {
      await this.local.set(key, live).catch(() => {
        // Couldn't save it: it's fetched again next time.
      });
    }
    return live;
  }

  set(key: string, value: string): Promise<void> {
    return this.local.set(key, value);
  }

  update<T>(key: string, updater: (current: T | null) => T | Promise<T>): Promise<T> {
    return this.local.update(key, updater);
  }

  listFiles(prefix: string): Promise<string[]> {
    return this.local.listFiles ? this.local.listFiles(prefix) : Promise.resolve([]);
  }
}
