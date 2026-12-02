/**
 * Wikipedia API access: parse article URLs, fetch extracts/wikitext,
 * linked-article intros, language editions, and top-pageview lists.
 *
 * Only this module talks to *.wikipedia.org / wikimedia.org.
 */

import { UserInputError } from "./errors";

export const WIKI_USER_AGENT =
  "Parallax/0.2 (https://parallax-six-sable.vercel.app; Wikipedia contradiction finder for the Meta Muse Ember hackathon)";

export type WikiRef = { lang: string; title: string };

export type ArticleSection = { heading: string; paragraphs: string[] };

export type Article = {
  lang: string;
  title: string;
  pageid: number;
  revid: number;
  timestamp: string;
  url: string;
  extract: string;
  wikitext: string;
  sections: ArticleSection[];
};

export type BundleStats = {
  /** Distinct article links in the source article. */
  linksFound: number;
  /** Linked pages requested (the first `maxLinks`). */
  requested: number;
  loaded: number;
  /** Linked pages read in full; the rest were read up to their opening section. */
  fullText?: number;
  /** "Title: reason" for every linked page that failed or was missing. */
  failed: string[];
};

export type WikiBundle = { article: Article; linked: Article[]; stats?: BundleStats };

export type LangLink = {
  lang: string;
  title: string;
  url: string;
  name: string;
  autonym: string;
};

export type TopDay = { year: string; month: string; day: string };

export const articleCharCap = 24_000;
export const wikiConcurrency = 4;

const EXTRACT_CHAR_CAP = 80_000;
const FETCH_TIMEOUT_MS = 15_000;
const FETCH_ATTEMPTS = 4;
const RETRY_BASE_MS = 500;
const MAXLAG_WAIT_MS = 1500;

const RESERVED_WIKIS = new Set([
  "commons",
  "meta",
  "species",
  "wikidata",
  "outreach",
  "foundation",
  "mediawiki",
  "donate",
  "login",
]);

const NAMESPACE_RE =
  /^(File|Image|Category|Wikipedia|WP|Template|Help|Portal|Draft|Module|MediaWiki|Special|Talk|User|User talk|TimedText|Book|MOS|P):/i;

const SKIP_TITLES = new Set([
  "isbn",
  "issn",
  "doi",
  "pmid",
  "arxiv",
  "wayback machine",
  "wikidata",
  "geographic coordinate system",
  "international standard book number",
  "international standard serial number",
  "digital object identifier",
  "pubmed",
  "oclc",
  "bibcode",
]);

const HOST_RE = /^([a-z0-9-]+)\.(?:m\.)?wikipedia\.org$/;
const LANG_RE = /^[a-z]{2,12}(-[a-z0-9]{1,12})*$/;
const LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
const HEADING_RE = /^(={2,})\s*(.+?)\s*\1\s*$/;

const URL_EXAMPLES =
  "Try https://en.wikipedia.org/wiki/Ada_Lovelace or https://fr.wikipedia.org/wiki/Londres.";

export function apiFor(lang: string): string {
  return `https://${lang}.wikipedia.org/w/api.php`;
}

export function parseWikiUrl(input: string): WikiRef {
  const raw = input.trim();
  if (!raw) throw new UserInputError("Paste a Wikipedia article URL.");
  const fail = (reason: string): UserInputError =>
    new UserInputError(`${reason} Not a Wikipedia article URL. ${URL_EXAMPLES}`);
  const withScheme = raw.includes("://") ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw fail("Could not read that address.");
  }
  let host = url.hostname.toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);
  const match = HOST_RE.exec(host);
  if (!match) throw fail(`"${url.hostname}" is not a Wikipedia edition host.`);
  const lang = match[1];
  if (!LANG_RE.test(lang)) throw fail(`"${lang}" is not a valid edition code.`);
  if (RESERVED_WIKIS.has(lang)) throw fail(`"${lang}" is a reserved wiki, not an article edition.`);
  if (!url.pathname.startsWith("/wiki/")) throw fail("Only /wiki/ article pages are supported.");
  let title = url.pathname.slice("/wiki/".length);
  try {
    title = decodeURIComponent(title);
  } catch {
    throw fail("Could not decode that title.");
  }
  title = title.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (!title) throw fail("The URL has no article title.");
  if (title.includes(":")) throw fail(`"${title}" is not a mainspace article.`);
  if (NAMESPACE_RE.test(title)) throw fail(`"${title}" is not a mainspace article.`);
  return { lang, title };
}

export function revisionUrl(pageUrl: string, revid: number): string {
  const url = new URL(pageUrl);
  url.host = url.host.replace(".m.wikipedia.org", ".wikipedia.org");
  return `https://${url.host}/w/index.php?oldid=${revid}`;
}

export function sectionUrl(pageUrl: string, section: string): string {
  const base = pageUrl.split("#", 1)[0];
  const name = section.trim();
  if (!name || name === "Lead") return base;
  return `${base}#${encodeURIComponent(name.replace(/ /g, "_"))}`;
}

export function extractLinks(
  wikitext: string,
  sourceTitle: string,
  maxLinks = 60
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const source = sourceTitle.toLowerCase();
  for (const m of wikitext.matchAll(LINK_RE)) {
    if (out.length >= maxLinks) break;
    const raw = m[1] ?? "";
    if (!raw || raw.startsWith(":") || raw.includes("|")) continue;
    const title = raw.replace(/_/g, " ").replace(/\s+/g, " ").trim();
    if (!title || title.includes(":")) continue;
    if (NAMESPACE_RE.test(title)) continue;
    const key = title.toLowerCase();
    if (key === source || SKIP_TITLES.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

export function splitSections(extract: string): ArticleSection[] {
  const sections: ArticleSection[] = [];
  let heading = "Lead";
  let lines: string[] = [];
  const flush = () => {
    const paragraphs = lines
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter((p) => p.length >= 80);
    if (paragraphs.length > 0 || sections.length === 0) {
      sections.push({ heading, paragraphs });
    }
    lines = [];
  };
  for (const line of extract.split("\n")) {
    const m = HEADING_RE.exec(line.trim());
    if (m) {
      flush();
      heading = m[2].trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

export function articleForModel(article: Article, cap = articleCharCap): string {
  const header =
    `# ${article.title} (${article.lang}.wikipedia)\n` +
    `${article.url} (rev ${article.revid}, ${article.timestamp})`;
  const blocks = [header];
  let len = header.length;
  let trimmed = false;
  for (const section of article.sections) {
    for (const block of [`## ${section.heading}`, ...section.paragraphs]) {
      if (len + 1 + block.length > cap) {
        trimmed = true;
        break;
      }
      blocks.push(block);
      len += 1 + block.length;
    }
    if (trimmed) break;
  }
  return trimmed ? blocks.join("\n") + "\n…[trimmed]" : blocks.join("\n");
}

type ApiPage = {
  title?: string;
  pageid?: number;
  fullurl?: string;
  lastrevid?: number;
  missing?: boolean;
  extract?: string;
  revisions?: {
    revid?: number;
    timestamp?: string;
    slots?: { main?: { content?: string } };
  }[];
  langlinks?: {
    lang?: string;
    title?: string;
    url?: string;
    langname?: string;
    autonym?: string;
    "*"?: string;
  }[];
};

type ApiResponse = {
  query?: { pages?: ApiPage[]; search?: { title?: string }[] };
  continue?: { llcontinue?: string };
  error?: { code?: string; info?: string };
};

type QueryParams = Record<string, string>;

/**
 * Headers for every Wikipedia request. With WIKIPEDIA_ACCESS_TOKEN (an
 * owner-only OAuth 2.0 token from meta.wikimedia.org) requests count as
 * authenticated: 10,000 per hour instead of a few hundred shared by everyone.
 */
export function wikiHeaders(): Record<string, string> {
  const token = process.env.WIKIPEDIA_ACCESS_TOKEN ?? "";
  return {
    "User-Agent": WIKI_USER_AGENT,
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiGet(lang: string, params: QueryParams, attempts = FETCH_ATTEMPTS): Promise<ApiResponse> {
  const search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    maxlag: "2",
  });
  for (const [key, value] of Object.entries(params)) search.set(key, value);
  const target = `${apiFor(lang)}?${search}`;
  let lastError: unknown = new Error("Wikipedia API request failed");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const res = await fetch(target, {
      headers: wikiHeaders(),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`Wikipedia API HTTP ${res.status}`);
      if (attempt < attempts) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 4000)
            : RETRY_BASE_MS * 2 ** (attempt - 1)
        );
        continue;
      }
      throw lastError;
    }
    if (!res.ok) throw new Error(`Wikipedia API HTTP ${res.status}`);
    const json = (await res.json()) as ApiResponse;
    if (json?.error?.code === "maxlag") {
      lastError = new Error("Wikipedia API maxlag");
      if (attempt < attempts) {
        await sleep(MAXLAG_WAIT_MS);
        continue;
      }
      throw lastError;
    }
    if (json?.error) {
      throw new Error(
        `Wikipedia API: ${json.error.code ?? "error"} — ${json.error.info ?? ""}`.trim()
      );
    }
    return json;
  }
  throw lastError;
}

function articleFromPage(page: ApiPage, lang: string, withWikitext: boolean): Article {
  const revision = page.revisions?.[0];
  const title = page.title ?? "";
  const extract = String(page.extract ?? "");
  return {
    lang,
    title,
    pageid: page.pageid ?? 0,
    revid: revision?.revid ?? page.lastrevid ?? 0,
    timestamp: revision?.timestamp ?? "",
    url:
      page.fullurl ??
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    extract,
    wikitext: withWikitext ? (revision?.slots?.main?.content ?? "") : "",
    sections: splitSections(extract),
  };
}

export async function fetchSourceArticle(ref: WikiRef): Promise<Article> {
  const json = await apiGet(ref.lang, {
    redirects: "1",
    prop: "extracts|revisions|info",
    titles: ref.title,
    explaintext: "1",
    exsectionformat: "wiki",
    inprop: "url",
    rvprop: "content|ids|timestamp",
    rvslots: "main",
  });
  const page = json?.query?.pages?.[0];
  if (!page || page.missing) {
    throw new Error(`No ${ref.lang}.wikipedia article titled "${ref.title}".`);
  }
  const article = articleFromPage(page, ref.lang, true);
  article.extract = article.extract.slice(0, EXTRACT_CHAR_CAP);
  article.sections = splitSections(article.extract);
  return article;
}

/** Full-text requests in flight at once. More than this and Wikipedia answers 429. */
const LINKED_CONCURRENCY = 3;
/** Per linked page: enough for a long article, bounded so a check stays fast. */
const LINKED_CHAR_CAP = 40_000;
/** Time allowed for upgrading linked pages from their intro to their full text. */
const FULL_TEXT_BUDGET_MS = 6_000;

/**
 * The article plus up to `maxLinks` pages it links to.
 * Step 1: every page's opening section, 20 pages per request (fast).
 * Step 2: full text, one page per request, until FULL_TEXT_BUDGET_MS runs
 * out; a page not upgraded in time keeps its opening section.
 */
export async function fetchBundle(ref: WikiRef, maxLinks = 60): Promise<WikiBundle> {
  const article = await fetchSourceArticle(ref);
  const titles = extractLinks(article.wikitext, article.title, maxLinks);
  const failed: string[] = [];

  const intros: Article[] = [];
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20);
    try {
      const json = await apiGet(ref.lang, {
        redirects: "1",
        prop: "extracts|info|revisions",
        titles: chunk.join("|"),
        explaintext: "1",
        exsectionformat: "wiki",
        exintro: "1",
        exlimit: "20",
        inprop: "url",
        rvprop: "ids|timestamp",
      });
      for (const page of json?.query?.pages ?? []) {
        if (!page || page.missing) {
          failed.push(`${page?.title ?? "?"}: missing`);
          continue;
        }
        intros.push(articleFromPage(page, ref.lang, false));
      }
    } catch (e) {
      failed.push(`${chunk.length} pages (${chunk[0]}…): ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const deadline = Date.now() + FULL_TEXT_BUDGET_MS;
  let upgraded = 0;
  const linked = await mapPool(intros, LINKED_CONCURRENCY, async (intro) => {
    if (Date.now() > deadline) return intro;
    try {
      const json = await apiGet(ref.lang, {
        redirects: "1",
        prop: "extracts",
        titles: intro.title,
        explaintext: "1",
        exsectionformat: "wiki",
      });
      const text = String(json?.query?.pages?.[0]?.extract ?? "").slice(0, LINKED_CHAR_CAP);
      if (text.length <= intro.extract.length) return intro;
      upgraded += 1;
      return { ...intro, extract: text, sections: splitSections(text) };
    } catch {
      return intro;
    }
  });

  return {
    article,
    linked,
    stats: {
      linksFound: extractLinks(article.wikitext, article.title, Number.MAX_SAFE_INTEGER).length,
      requested: titles.length,
      loaded: linked.length,
      fullText: upgraded,
      failed,
    },
  };
}

export async function fetchLanglinks(ref: WikiRef): Promise<LangLink[]> {
  const out: LangLink[] = [];
  let llcontinue: string | undefined;
  for (let page = 0; page < 6; page++) {
    const params: QueryParams = {
      redirects: "1",
      prop: "langlinks",
      titles: ref.title,
      lllimit: "500",
      llprop: "url|langname|autonym",
    };
    if (llcontinue) params.llcontinue = llcontinue;
    const json = await apiGet(ref.lang, params);
    const pg = json?.query?.pages?.[0];
    if (!pg || pg.missing) {
      throw new Error(`No ${ref.lang}.wikipedia article titled "${ref.title}".`);
    }
    for (const item of pg.langlinks ?? []) {
      const lang = item.lang ?? "";
      if (!lang || lang === ref.lang || lang.includes("*")) continue;
      const title = item.title ?? item["*"] ?? "";
      if (!title) continue;
      out.push({
        lang,
        title,
        url:
          item.url ??
          `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
        name: item.langname ?? lang,
        autonym: item.autonym ?? lang,
      });
    }
    llcontinue = json?.continue?.llcontinue;
    if (!llcontinue) break;
  }
  return out;
}

async function mapPool<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(size, items.length) },
    async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }
  );
  await Promise.all(workers);
  return results;
}

export async function fetchEditions(
  langlinks: LangLink[],
  codes: string[],
  maxEditions: number
): Promise<Article[]> {
  const wanted = new Set(codes);
  const picked = langlinks.filter((l) => wanted.has(l.lang)).slice(0, maxEditions);
  return mapPool(picked, wikiConcurrency, async (link) => {
    const json = await apiGet(link.lang, {
      redirects: "1",
      prop: "extracts|info|revisions",
      titles: link.title,
      explaintext: "1",
      exsectionformat: "wiki",
      exintro: "1",
      inprop: "url",
      rvprop: "ids|timestamp",
    });
    const page = json?.query?.pages?.[0];
    if (!page || page.missing) {
      throw new Error(`No ${link.lang}.wikipedia article titled "${link.title}".`);
    }
    return articleFromPage(page, link.lang, false);
  });
}

type TopResponse = {
  items?: { articles?: { article?: string }[] }[];
};

export async function fetchTopPageviews(day: TopDay): Promise<string[]> {
  const target =
    `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/` +
    `${day.year}/${day.month}/${day.day}`;
  const res = await fetch(target, {
    headers: { "User-Agent": WIKI_USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Top pageviews HTTP ${res.status}`);
  const json = (await res.json()) as TopResponse;
  const articles = json?.items?.[0]?.articles ?? [];
  return articles
    .map((a) => String(a.article ?? ""))
    .filter((t) => t && t !== "Main_Page" && t !== "-" && !t.includes(":"))
    .map((t) => t.replace(/_/g, " "));
}

export async function recentTopDay(): Promise<TopDay> {
  const cursor = new Date();
  cursor.setUTCDate(cursor.getUTCDate() - 1);
  let lastError: unknown = new Error("No top-pageviews day found in the last 5 days");
  for (let i = 0; i < 5; i++) {
    const day: TopDay = {
      year: String(cursor.getUTCFullYear()),
      month: String(cursor.getUTCMonth() + 1).padStart(2, "0"),
      day: String(cursor.getUTCDate()).padStart(2, "0"),
    };
    try {
      await fetchTopPageviews(day);
      return day;
    } catch (e) {
      lastError = e;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
  }
  throw lastError;
}

/** Titles of the articles Wikipedia's own search ranks best for a query. */
export async function searchTitles(lang: string, query: string, limit: number): Promise<string[]> {
  const json = await apiGet(
    lang,
    {
      list: "search",
      srsearch: query,
      srlimit: String(limit),
      srnamespace: "0",
      srprop: "",
    },
    2
  );
  return (json?.query?.search ?? []).map((r) => r.title ?? "").filter(Boolean);
}

/** Pages fetched at once when reading evidence. Authenticated requests allow this. */
const EVIDENCE_CONCURRENCY = 4;

/**
 * Full text of several pages, one request each, in parallel. Keyed by the
 * title asked for. A page that fails is listed, never fatal.
 */
export async function fetchPages(
  lang: string,
  titles: string[],
  signal?: AbortSignal
): Promise<{ pages: Map<string, Article>; failed: string[] }> {
  const pages = new Map<string, Article>();
  const failed: string[] = [];
  await mapPool(titles, EVIDENCE_CONCURRENCY, async (title) => {
    if (signal?.aborted) return;
    try {
      // Evidence pages overlap a lot; one that is rate-limited is skipped
      // after a single retry instead of holding up the whole check.
      const json = await apiGet(
        lang,
        {
          redirects: "1",
          prop: "extracts|info|revisions",
          titles: title,
          explaintext: "1",
          exsectionformat: "wiki",
          inprop: "url",
          rvprop: "ids|timestamp",
        },
        2
      );
      const page = json?.query?.pages?.[0];
      if (!page || page.missing) {
        failed.push(`${title}: missing`);
        return;
      }
      const article = articleFromPage(page, lang, false);
      article.extract = article.extract.slice(0, 40_000);
      article.sections = splitSections(article.extract);
      pages.set(title, article);
    } catch (e) {
      failed.push(`${title}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return { pages, failed };
}
