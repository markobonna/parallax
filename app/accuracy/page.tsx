/**
 * Frontier Research: the pitch. Why Parallax is frontier tech, in fixed text.
 * Every number is from the CLAIRE paper or Muse Ember's published pricing,
 * except the pipeline strip (counted live from committed research-cards.json)
 * and PARALLAX_AUROC, written in by hand once `pnpm run eval -- --live` runs.
 */
import { getFunnelCounts } from "@/lib/gallery";

const STANFORD_AUROC = 75.1;
/** Parallax's measured WikiCollide AUROC. Null until measured; never estimated. */
const PARALLAX_AUROC: number | null = null;

/** Position on the frontier line, which runs from 50% (coin flip) to 100% (perfect). */
function linePos(aurocPct: number): string {
  const clamped = Math.min(100, Math.max(50, aurocPct));
  return `${((clamped - 50) / 50) * 100}%`;
}

// 10 lit out of 300 = 3.3%, spread so the grid reads as scattered.
const LIT = new Set([17, 44, 73, 98, 131, 166, 190, 223, 251, 286]);

const STEPS = [
  {
    n: "01",
    title: "Split it into facts",
    body: "Muse Ember breaks your article into about 25 self-contained facts and, like Stanford's agent, writes its own Wikipedia searches for each one.",
    rule: "border-ink",
  },
  {
    n: "02",
    title: "Search all of Wikipedia",
    body: "Wikipedia's own search runs those searches across every article. Our code reads the results and keeps the 15 passages most relevant to each fact.",
    rule: "border-amber",
  },
  {
    n: "03",
    title: "Check every fact, in parallel",
    body: "Muse Ember checks each fact against its passages and scores it 0 to 1, Stanford's retrieve-and-verify method. Anything at 0.6 or more gets a second, more careful look.",
    rule: "border-ember",
  },
  {
    n: "04",
    title: "Verified, or it's gone",
    body: "Both sentences must appear word for word on the live pages, and both answers must be copied from them. Anything else is thrown out.",
    rule: "border-cyan",
  },
];

export default async function FrontierResearchPage() {
  const funnel = await getFunnelCounts();
  return (
    <div className="px-5 sm:px-10">
      <section className="pb-6 pt-10">
        <p className="font-mono text-xs tracking-[0.2em] text-cyan sm:text-sm">FRONTIER RESEARCH</p>
        <h1 className="mt-5 max-w-5xl font-serif text-[clamp(3rem,7.5vw,5.75rem)] leading-[0.96] tracking-[-0.01em]">
          Stanford proved it in a lab. <em className="anaglyph">We put it in your browser.</em>
        </h1>
        <p className="mt-7 max-w-3xl text-lg leading-relaxed text-ink-soft sm:text-xl">
          In 2025, Stanford&apos;s CLAIRE study found that about 1 in 30 Wikipedia facts is contradicted by
          another Wikipedia fact. Their tool helped editors, working alongside it, find those contradictions.
          Parallax takes the same idea to anyone, on any article, in seconds.{" "}
          <a href="https://arxiv.org/abs/2509.23233" target="_blank" rel="noreferrer" className="underline hover:text-cyan">
            Read the paper
          </a>
          .
        </p>
      </section>

      <section className="flex flex-wrap gap-6 py-6">
        <div className="min-w-0 flex-[1_1_520px] rounded-[28px] border border-line bg-paper-deep p-6 sm:p-9">
          <h2 className="font-serif text-4xl leading-tight">1 in 30 facts is contradicted.</h2>
          <p className="mt-2 text-ink-soft">Each dot is a Wikipedia fact. The red ones clash with another article.</p>
          <div aria-hidden="true" className="mt-6 grid grid-cols-[repeat(30,minmax(0,1fr))] gap-1.5">
            {Array.from({ length: 300 }, (_, i) => (
              <span
                key={i}
                className={`aspect-square rounded-full ${LIT.has(i) ? "bg-ember shadow-[0_0_10px_rgb(255_77_61/0.7)]" : "bg-[#2e2e37]"}`}
              />
            ))}
          </div>
          <p className="mt-5 font-mono text-xs text-ink-faint">3.3% of English Wikipedia ≈ 79.9 million facts (99% interval 37.6–121.9M)</p>
        </div>
        <dl className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold text-cyan">+64.7%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">more contradictions found by Wikipedia editors using Stanford&apos;s tool, in the same time</dt>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold">87.5%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">of those editors felt more confident using it</dt>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold text-ember-soft">7.3% · 4.0%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">
              of answers in two AI benchmarks (FEVEROUS, AmbigQA) are contradicted elsewhere in Wikipedia. AI learns from this.
            </dt>
          </div>
        </dl>
      </section>

      <section className="py-8">
        <h2 className="font-serif text-4xl leading-tight">What survives our own pipeline</h2>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Stanford&apos;s inconsistent items, re-verified by us. Most candidates fail somewhere;
          only the survivors reach the feed. Counted from the committed data, not typed in.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold">{funnel.items}</p>
            <p className="mt-2 leading-relaxed text-ink-soft">benchmark items in</p>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold text-cyan">{funnel.found}</p>
            <p className="mt-2 leading-relaxed text-ink-soft">confirmed against a specific passage, both quotes verified</p>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold text-ember-soft">{funnel.shareable}</p>
            <p className="mt-2 leading-relaxed text-ink-soft">clean enough to show as cards — the feed</p>
          </div>
        </div>
      </section>

      <section className="py-12">
        <h2 className="font-serif text-5xl leading-none">How a contradiction gets found</h2>
        <div className="mt-10 grid gap-8 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className={`border-t-2 pt-5 ${s.rule}`}>
              <p className="font-mono text-sm text-ink-faint">{s.n}</p>
              <h3 className="mt-2 text-2xl font-medium">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-ink-soft">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-8">
        <div className="rounded-[28px] border border-line bg-paper-deep p-6 sm:p-10">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-serif text-4xl">The frontier line</h2>
            <span className="font-mono text-xs tracking-wider text-ink-faint">WIKICOLLIDE AUROC · HIGHER IS BETTER</span>
          </div>
          <div className="relative mt-10 h-56">
            <div className="absolute inset-x-0 top-28 h-1.5 rounded-full bg-edge" />
            <div className="absolute left-0 top-28 h-1.5 rounded-full bg-ink" style={{ width: linePos(STANFORD_AUROC) }} />
            <p className="absolute left-0 top-32 font-mono text-xs text-ink-faint">
              50%
              <br />
              coin flip
            </p>
            <p className="absolute right-0 top-32 text-right font-mono text-xs text-ink-faint">
              100%
              <br />
              perfect
            </p>
            <div className="absolute bottom-8 top-6 w-0.5 bg-ink" style={{ left: linePos(STANFORD_AUROC) }} />
            <p className="absolute top-0 -translate-x-1/2 font-mono text-3xl font-semibold" style={{ left: linePos(STANFORD_AUROC) }}>
              {STANFORD_AUROC}%
            </p>
            <p className="absolute top-36 -translate-x-1/2 text-center text-sm text-ink-soft" style={{ left: linePos(STANFORD_AUROC) }}>
              Best automated system
              <br />
              Stanford, 2025
            </p>
            {PARALLAX_AUROC !== null && (
              <>
                <div className="absolute bottom-8 top-14 w-0.5 bg-ember" style={{ left: linePos(PARALLAX_AUROC) }} />
                <p
                  className="absolute top-12 -translate-x-1/2 rounded-xl border-2 border-ember bg-panel px-3 py-2 text-center"
                  style={{ left: linePos(PARALLAX_AUROC) }}
                >
                  <span className="block font-mono text-[11px] tracking-wider text-ember-soft">PARALLAX</span>
                  <span className="font-mono text-2xl font-semibold text-ember-soft">{PARALLAX_AUROC.toFixed(1)}%</span>
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="py-12">
        <h2 className="font-serif text-5xl leading-none">Why the smallest Muse model</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold text-cyan">$0.10</p>
            <p className="mt-2 leading-relaxed text-ink-soft">per million tokens Muse Ember reads ($0.50 per million it writes)</p>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold">5¢</p>
            <p className="mt-2 leading-relaxed text-ink-soft">hard cap on Ember calls for any one check</p>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <p className="font-mono text-4xl font-semibold text-ember-soft">1 job</p>
            <p className="mt-2 leading-relaxed text-ink-soft">
              One fact and its evidence per call, all in parallel. Small, checkable questions are what a small model is good
              at.
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-line py-8 font-mono text-xs text-ink-faint">
        Research: CLAIRE, Semnani et al., EMNLP 2025 (arXiv 2509.23233) · Benchmark: WikiCollide, Stanford OVAL (CC BY 4.0) ·
        Model: Muse Ember (muse-ember-1.0)
      </section>
    </div>
  );
}
