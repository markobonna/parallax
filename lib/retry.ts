export type RetryOptions = {
  /** Total attempts, including the first try. */
  attempts: number;
  /** Backoff before the next attempt; receives the 1-based attempt that failed. */
  delayMs?: (attempt: number) => number;
  /** Return false to rethrow immediately instead of retrying. */
  shouldRetry?: (error: unknown) => boolean;
};

const DEFAULT_DELAY_MS = (attempt: number) =>
  Math.min(200 * 2 ** (attempt - 1), 2000);

export async function retry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: RetryOptions
): Promise<T> {
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const shouldRetry = opts.shouldRetry ?? (() => true);
  let lastError: unknown = new Error("retry failed without an error");
  for (let attempt = 1; attempt <= opts.attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      lastError = e;
      if (attempt >= opts.attempts || !shouldRetry(e)) throw e;
      await new Promise((resolve) => setTimeout(resolve, delayMs(attempt)));
    }
  }
  throw lastError;
}
