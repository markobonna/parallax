import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { ResultView } from "@/components/result-view";
import { topCards } from "@/lib/format";
import { getLatestResult } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

type Props = {
  params: Promise<{ title: string[] }>;
  searchParams: Promise<{ debug?: string }>;
};

async function titleOf(params: Props["params"]): Promise<string> {
  const { title } = await params;
  const joined = title.join("/");
  let decoded = joined;
  try {
    decoded = decodeURIComponent(joined);
  } catch {
    // Already decoded, or a bare "%" in the title.
  }
  return decoded.replace(/_/g, " ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const title = await titleOf(params);
  return { title: `Wikipedia disagrees with itself about ${title} · Parallax` };
}

/**
 * An article's page: every contradiction from its latest saved check. A
 * repeat visit costs nothing: no fetch, no Ember calls.
 */
export default async function ArticlePage({ params, searchParams }: Props) {
  await connection();
  const title = await titleOf(params);
  const { debug } = await searchParams;
  const { store } = resolveStore();
  const result = await getLatestResult("en", title, store);
  const wikiUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

  if (!result) {
    return (
      <section className="px-5 py-16 sm:px-10">
        <h1 className="font-serif text-5xl leading-none">Nobody has checked {title} yet.</h1>
        <Link
          href={`/?url=${encodeURIComponent(wikiUrl)}#check`}
          className="mt-8 inline-block rounded-full bg-ember px-6 py-3 font-bold text-paper hover:bg-ember-soft"
        >
          Check it now →
        </Link>
      </section>
    );
  }

  return (
    <section className="px-5 py-12 sm:px-10">
      <ResultView result={result} />
      {topCards(result.contradictions).length > 0 && (
      <p className="mt-8 text-sm text-ink-faint">
        <Link
          href={`/?url=${encodeURIComponent(result.article.url)}&fresh=1#check`}
          className="underline hover:text-ink"
        >
          Check again on today&apos;s Wikipedia
        </Link>
      </p>
      )}
      {debug === "1" && (
        <pre className="mt-8 overflow-x-auto rounded-2xl border border-line bg-panel p-5 text-xs leading-relaxed">
          {JSON.stringify(result.trace ?? [], null, 2)}
        </pre>
      )}
    </section>
  );
}
