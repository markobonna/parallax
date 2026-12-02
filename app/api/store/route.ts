/**
 * Read-only: hands saved checks, an article's latest check and the Explore
 * list to copies of Parallax running on people's own computers, so they show
 * everything found on the live site. Nothing else in storage is served.
 */
import { NextResponse, connection } from "next/server";

import { PUBLIC_KEY_RE } from "@/lib/live-site-store";
import { resolveStore } from "@/lib/services";

export async function GET(req: Request): Promise<Response> {
  await connection();
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!PUBLIC_KEY_RE.test(key)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const value = await resolveStore().store.get(key);
  if (value === null) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new Response(value, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
