import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { ContradictionCard } from "@/components/result-view";
import { RESEARCH_GROUP, wikiPath } from "@/lib/format";
import { resolveStore } from "@/lib/services";
import { getSharedCard } from "@/lib/share";
import { topicOf } from "@/lib/topics";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

type Params = { params: Promise<{ group: string; card: string }> };

async function load({ params }: Params) {
  await connection();
  const { group, card } = await params;
  const { store } = resolveStore();
  return getSharedCard(group, card, store);
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  const shared = await load(props);
  if (!shared) return { title: "Parallax" };
  const c = shared.contradiction;
  const title = `${c.question} ${c.answerA} or ${c.answerB}?`;
  const description = `${c.titleA} says ${c.answerA}. ${c.titleB} says ${c.answerB}. Both are on Wikipedia.`;
  return {
    title,
    description,
    alternates: { canonical: shared.href },
    openGraph: { title, description, type: "article", url: shared.href, siteName: "Parallax" },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** One card, on its own page, so a shared link opens exactly this clash. */
export default async function CardPage(props: Params) {
  const shared = await load(props);
  if (!shared) notFound();
  const c = shared.contradiction;
  const { group } = await props.params;
  return (
    <section className="mx-auto max-w-3xl px-5 py-12 sm:px-10">
      <ContradictionCard
        contradiction={c}
        topic={topicOf(c.titleA, c.claim)}
        checkedLabel={shared.checkedLabel}
        sharePath={shared.href}
      />
      <div className="mt-10 rounded-[28px] bg-ink px-8 py-10 text-paper">
        <p className="font-serif text-4xl leading-tight">What does Wikipedia get wrong about your hometown?</p>
        <Link
          href="/#check"
          className="mt-6 inline-block rounded-full bg-ember px-6 py-3 font-bold text-paper hover:bg-ember-soft"
        >
          Check any article →
        </Link>
      </div>
      {group !== RESEARCH_GROUP && (
        <p className="mt-6 text-center text-sm">
          <Link href={wikiPath(c.titleA)} className="text-ink-faint underline hover:text-cyan">
            Every contradiction in {c.titleA}
          </Link>
        </p>
      )}
    </section>
  );
}
