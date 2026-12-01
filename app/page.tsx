import { Checker } from "@/components/checker";
import { Gallery } from "@/components/gallery";
import { getGallery } from "@/lib/gallery";

export default async function Home() {
  const gallery = await getGallery();
  return (
    <>
      <section className="px-5 pb-10 pt-12 sm:px-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-ember">
          CLAIRE · EMNLP 2025 · any Wikipedia edition
        </p>
        <h1 className="mt-4 font-serif text-[clamp(3.3rem,8.6vw,7.1rem)] leading-[0.86] tracking-[-0.04em]">
          <span className="text-ember">~80 million</span> contradictions in
          Wikipedia.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-ink-soft">
          Stanford&apos;s CLAIRE study — the first work on corpus-level
          inconsistency detection — estimates 3.3% of English Wikipedia
          facts — 79.9 million, 99% interval 37.6 to 121.9 million —
          contradict another article, and those contradictions propagate into
          the AI stack itself: 7.3% of FEVEROUS and 4.0% of AmbigQA examples.
          Paste any language edition: we read its linked pages{" "}
          <strong>or</strong> other languages and return contradictions with
          quotes on both sides.
        </p>
      </section>

      <Checker />

      <Gallery
        featured={gallery.featured}
        links={gallery.links}
        editions={gallery.editions}
      />

      <section className="px-5 py-14 sm:px-10">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="font-serif text-2xl">01 Read the neighborhood</p>
            <p className="mt-2 text-ink-soft">
              Linked mode reads up to 60 links from the article; editions mode
              reads the same article in other languages.
            </p>
          </div>
          <div>
            <p className="font-serif text-2xl">02 Ask Ember twice, cheaply</p>
            <p className="mt-2 text-ink-soft">
              Extraction runs at low effort and pairwise checks at minimal,
              every prompt under a 180K input cap with the article as a stable
              prefix.
            </p>
          </div>
          <div>
            <p className="font-serif text-2xl">
              03 Throw out anything we cannot quote
            </p>
            <p className="mt-2 text-ink-soft">
              Every finding needs both quotes verbatim in the fetched pages, or
              it is dropped and counted.
            </p>
          </div>
        </div>
      </section>

      <section className="px-5 pb-16 sm:px-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-ember">
          From EMNLP 2025 to your browser
        </p>
        <h2 className="mt-4 max-w-3xl font-serif text-4xl leading-[1.02] tracking-[-0.02em] sm:text-5xl">
          Frontier research, running live.
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-ink-soft">
          CLAIRE is an agentic system that pairs LLM reasoning with retrieval
          to surface inconsistent claims with contextual evidence for human
          review. Built with editors annotating alongside it, Stanford
          released WIKICOLLIDE — the first benchmark of real Wikipedia
          inconsistencies. Parallax puts that loop in production on any
          article, in any edition.
        </p>
        <dl className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="border border-line bg-white/40 p-4">
            <dt className="text-sm text-ink-soft">
              Best automated AUROC on WIKICOLLIDE
            </dt>
            <dd className="mt-1 font-serif text-3xl">
              75.1% <span className="text-base text-ink-soft">headroom</span>
            </dd>
          </div>
          <div className="border border-line bg-white/40 p-4">
            <dt className="text-sm text-ink-soft">
              Editors more confident with CLAIRE
            </dt>
            <dd className="mt-1 font-serif text-3xl">87.5%</dd>
          </div>
          <div className="border border-line bg-white/40 p-4">
            <dt className="text-sm text-ink-soft">
              More inconsistencies found, same time
            </dt>
            <dd className="mt-1 font-serif text-3xl">+64.7%</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
