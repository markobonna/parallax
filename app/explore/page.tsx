import { Gallery } from "@/components/gallery";
import { getGallery, getResearch } from "@/lib/gallery";

export default async function ExplorePage() {
  const [gallery, research] = await Promise.all([getGallery(), getResearch()]);
  return (
    <>
      <section className="px-5 pt-12 sm:px-10">
        <p className="font-mono text-xs tracking-[0.2em] text-cyan sm:text-sm">EXPLORE</p>
        <h1 className="mt-5 font-serif text-[clamp(2.6rem,6vw,4.5rem)] leading-[0.95]">
          Every contradiction we&apos;ve got.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">
          Contradictions found live, plus Stanford&apos;s hand-labeled benchmark. Every
          card quoted and linked.
        </p>
      </section>
      <Gallery live={[...gallery.links, ...gallery.editions]} research={research} />
    </>
  );
}
