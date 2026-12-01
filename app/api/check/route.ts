import { NextResponse } from "next/server";

import { statusFor } from "@/lib/errors";
import { resolveMode } from "@/lib/mock-ember";
import { runCheck } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";
import type { ProgressEvent } from "@/lib/types";
import { parseWikiUrl } from "@/lib/wikipedia";

export const maxDuration = 60;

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
  const editionsMode = record.scope === "editions";
  const fresh = record.fresh === true;
  const langs = Array.isArray(record.langs)
    ? record.langs.filter((l): l is string => typeof l === "string")
    : [];
  const rawMaxClaims = record.maxClaims;
  const maxClaims =
    typeof rawMaxClaims === "number" && Number.isFinite(rawMaxClaims)
      ? Math.min(40, Math.max(1, Math.floor(rawMaxClaims)))
      : undefined;
  const forwarded = req.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const { store } = resolveStore();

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
          editionLangs: editionsMode ? langs : undefined,
          maxClaims,
          fresh,
          signal: req.signal,
          ip,
          store,
          onEvent: send,
        });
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
