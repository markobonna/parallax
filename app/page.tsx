import { Checker } from "@/components/checker";

export default function Home() {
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
          Stanford&apos;s CLAIRE study estimates 3.3% of English Wikipedia
          facts — 79.9 million, 99% interval 37.6 to 121.9 million —
          contradict another article. Paste any language edition: we read its
          linked pages <strong>or</strong> other languages and return
          contradictions with quotes on both sides.
        </p>
      </section>

      <Checker />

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
    </>
  );
}
