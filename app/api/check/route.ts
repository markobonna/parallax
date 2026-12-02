import { NextResponse } from "next/server";

import { statusFor } from "@/lib/errors";
import { PUBLIC_SITE } from "@/lib/format";
import { resolveMode } from "@/lib/mock-ember";
import { runCheck } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";
import type { CheckResult, ProgressEvent } from "@/lib/types";
import { parseWikiUrl } from "@/lib/wikipedia";

export const maxDuration = 60;

async function publishToLiveSite(result: CheckResult): Promise<void> {
  try {
    await fetch(`${PUBLIC_SITE}/api/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.warn(`Could not put this check on ${PUBLIC_SITE}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Send a JSON body with a Wikipedia URL." },
      { status: 400 }
    );
  }
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const url = record.url;
  if (typeof url !== "string") {
    return NextResponse.json({ error: "Send a Wikipedia URL." }, { status: 400 });
  }
  try {
    parseWikiUrl(url);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: statusFor(e) }
    );
  }
  if (resolveMode() !== "live") {
    return NextResponse.json(
      {
        error:
          "Live Ember checks need MODEL_API_KEY. Add it to .env.local (locally) or the deployment environment, then try again.",
      },
      { status: 503 }
    );
  }
  const fresh = record.fresh === true;
  const hint = typeof record.hint === "string" ? record.hint.slice(0, 80) : undefined;
  const forwarded = req.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  // The submit script (pnpm run submit) sends PARALLAX_SUBMIT_KEY to skip the
  // per-visitor hourly limit. The total budget cap still applies.
  const submitKey = process.env.PARALLAX_SUBMIT_KEY;
  const trusted =
    !!submitKey && req.headers.get("x-parallax-submit-key") === submitKey;
  const { store, persistence } = resolveStore();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ProgressEvent) => {
        controller.enqueue(
          new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)
        );
      };
      try {
        const result = await runCheck({
          input: url,
          fresh,
          hint,
          signal: req.signal,
          // Local file store means a single operator on their own key, so no
          // per-visitor limit. The shared production ledger (blob) keeps it.
          ip: trusted || persistence !== "blob" ? null : ip,
          store,
          onEvent: send,
        });
        // Running on someone's own computer: put the check on the live site
        // too, so its card links and share previews work for everyone.
        if (!process.env.VERCEL) await publishToLiveSite(result);
        send({ type: "done", result });
      } catch (e) {
        send({
          type: "error",
          message: e instanceof Error ? e.message : String(e),
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
