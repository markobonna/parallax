/**
 * Saves a check that ran on someone's own computer, so its cards, card pages
 * and share previews work on the live site. Copies of Parallax running
 * locally send every finished check here (see app/api/check/route.ts).
 */
import { NextResponse } from "next/server";

import { saveResult } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";
import type { CheckResult } from "@/lib/types";

export async function POST(req: Request): Promise<Response> {
  const result = (await req.json().catch(() => null)) as CheckResult | null;
  if (!result?.id || !result.article?.title || !Array.isArray(result.contradictions)) {
    return NextResponse.json({ error: "Send a finished check." }, { status: 400 });
  }
  const { store } = resolveStore();
  await saveResult(store, result);
  return NextResponse.json({ ok: true, id: result.id });
}
