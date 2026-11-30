import { connection } from "next/server";
import { notFound } from "next/navigation";

import { ResultView } from "@/components/result-view";
import { getResult } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

export default async function SharedResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const { store } = resolveStore();
  const result = await getResult(id, store);
  if (!result) notFound();
  return (
    <section className="px-5 py-12 sm:px-10">
      <ResultView result={result} />
    </section>
  );
}
