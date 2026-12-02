import { retry } from "./retry";
import { estimateTokens } from "./text";

/** Refuse prompts estimated above this: stays in the base price tier. */
export const SAFETY_CEILING_TOKENS = 150_000;

export class RetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableError";
  }
}

export type EmberUsage = {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
};

export type EmberCallOptions = {
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  effort: string;
  maxOutputTokens: number;
  cacheKey: string;
};

type ResponsesPayload = {
  output_text?: string;
  output?: { content?: { text?: string }[] }[];
  usage?: {
    input_tokens?: number;
    prompt_tokens?: number;
    output_tokens?: number;
    completion_tokens?: number;
    input_tokens_details?: { cached_tokens?: number };
    prompt_tokens_details?: { cached_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; code?: string };
};

export function emberModelId(): string {
  // Hardcoded: the app may only ever call Muse Ember. No override exists.
  return "muse-ember-1.0";
}

function apiBase(): string {
  // Hardcoded like the model id: no override exists, anywhere.
  return "https://api.meta.ai/v1";
}

/** One HTTP attempt to Ember, for /api/diagnose. */
export type EmberAttempt = {
  schema: string;
  status: number;
  ms: number;
  cacheKey: boolean;
  inputChars: number;
  requestId: string;
  error?: string;
};
let attemptListener: ((a: EmberAttempt) => void) | null = null;
/** Diagnostics only: hear about every HTTP attempt callEmber makes. */
export function onEmberAttempt(fn: ((a: EmberAttempt) => void) | null): void {
  attemptListener = fn;
}

export function requestBody(
  opts: EmberCallOptions,
  nested: boolean,
  maxOutputTokens: number,
  cacheRouting = true
): Record<string, unknown> {
  const format = nested
    ? {
        type: "json_schema",
        json_schema: { name: opts.schemaName, strict: true, schema: opts.schema },
      }
    : {
        type: "json_schema",
        name: opts.schemaName,
        strict: true,
        schema: opts.schema,
      };
  return {
    model: emberModelId(),
    input: opts.input,
    reasoning: { effort: opts.effort },
    max_output_tokens: maxOutputTokens,
    store: false,
    // The cache key steers the call to one Meta server. After a model-404
    // we drop it so the retry can land on a different server.
    ...(cacheRouting
      ? { prompt_cache_retention: "in_memory", prompt_cache_key: opts.cacheKey.slice(0, 64) }
      : {}),
    text: { format },
  };
}

export async function callEmber<T>(opts: EmberCallOptions): Promise<{
  data: T;
  usage: EmberUsage;
}> {
  const promptTokens = estimateTokens(opts.input);
  if (promptTokens > SAFETY_CEILING_TOKENS) {
    throw new Error(
      `Prompt estimated at ${promptTokens} tokens exceeds the ${SAFETY_CEILING_TOKENS}-token safety ceiling.`
    );
  }
  const apiKey = process.env.MODEL_API_KEY ?? "";
  if (!apiKey) throw new Error("MODEL_API_KEY is not set.");
  let nested = false;
  // A reply cut off at the output limit is invalid JSON; retry once with twice the room.
  let maxOutputTokens = opts.maxOutputTokens;
  let cacheRouting = true;
  return retry(
    async () => {
      const post = async (useNested: boolean) => {
        const t0 = Date.now();
        const res = await fetch(`${apiBase()}/responses`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(requestBody(opts, useNested, maxOutputTokens, cacheRouting)),
        });
        const text = await res.text();
        let json: ResponsesPayload | null = null;
        try {
          json = JSON.parse(text) as ResponsesPayload;
        } catch {
          json = null;
        }
        attemptListener?.({
          schema: opts.schemaName,
          status: res.status,
          ms: Date.now() - t0,
          cacheKey: cacheRouting,
          inputChars: opts.input.length,
          requestId: res.headers.get("x-request-id") ?? "",
          ...(res.ok ? {} : { error: (json?.error?.message ?? text).slice(0, 160) }),
        });
        return { status: res.status, json, text };
      };
      let first = await post(nested);
      if (
        !nested &&
        first.status === 400 &&
        /format|schema|json_schema/i.test(first.json?.error?.message ?? "")
      ) {
        nested = true;
        first = await post(true);
      }
      const { status, json, text } = first;
      if (status === 401 || status === 403) {
        throw new Error("Ember rejected MODEL_API_KEY. Check the key on dev.meta.ai.");
      }
      // Ember has briefly answered 404 "model not found" for a model the key
      // can use (seen on production, Dec 2); treat it like a hiccup and retry.
      const modelBlip =
        status === 404 && /model/i.test(json?.error?.message ?? text);
      if (modelBlip) {
        console.warn(`Ember model-404 (cache key ${cacheRouting ? "on" : "off"}): ${opts.schemaName}`);
        cacheRouting = false;
      }
      if (status === 429 || status >= 500 || modelBlip) {
        throw new RetryableError(
          `Ember retryable status ${status}: ${(json?.error?.message ?? text).slice(0, 300)}`
        );
      }
      if (status < 200 || status >= 300 || !json) {
        throw new Error(
          `Ember error ${status}: ${(json?.error?.message ?? text).slice(0, 300)}`
        );
      }
      const usage: EmberUsage = {
        inputTokens: json.usage?.input_tokens ?? json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.output_tokens ?? json.usage?.completion_tokens ?? 0,
        cachedTokens:
          json.usage?.input_tokens_details?.cached_tokens ??
          json.usage?.prompt_tokens_details?.cached_tokens ??
          0,
        reasoningTokens:
          json.usage?.output_tokens_details?.reasoning_tokens ??
          json.usage?.completion_tokens_details?.reasoning_tokens ??
          0,
      };
      const outputText =
        typeof json.output_text === "string" && json.output_text
          ? json.output_text
          : (json.output ?? [])
              .flatMap((item) => (item.content ?? []).map((c) => c.text ?? ""))
              .join("");
      let data: T;
      try {
        data = JSON.parse(outputText) as T;
      } catch {
        const message = `Ember returned invalid JSON: ${outputText.slice(0, 300)}`;
        if (maxOutputTokens === opts.maxOutputTokens) {
          maxOutputTokens = opts.maxOutputTokens * 2;
          throw new RetryableError(`${message} (retrying with ${maxOutputTokens} output tokens)`);
        }
        throw new Error(message);
      }
      return { data, usage };
    },
    {
      // Meta's API sometimes answers 404 "model not found" for an available
      // model, for a second or for longer. 5 tries over ~10s rides most out.
      attempts: 5,
      delayMs: (attempt) => [1000, 2000, 3000, 4000][attempt - 1] ?? 4000,
      shouldRetry: (e) => e instanceof RetryableError,
    }
  );
}
