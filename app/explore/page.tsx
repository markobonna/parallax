import { connection } from "next/server";

import { ExploreGrid } from "@/components/explore";
import { resolveStore } from "@/lib/services";
import { getExploreCards } from "@/lib/share";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

/** Every contradiction found so far, by anyone, plus Stanford's. */
export default async function ExplorePage() {
  await connection();
  const { store } = resolveStore();
  const cards = await getExploreCards(store);
  return (
    <section className="px-5 py-12 sm:px-10">
      <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">EXPLORE</p>
      <h1 className="mt-3 font-serif text-5xl leading-none sm:text-6xl">Every contradiction found so far.</h1>
      <ExploreGrid cards={cards} />
    </section>
  );
}
