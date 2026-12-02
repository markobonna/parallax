/**
 * Every error a visitor can see on the checker, in plain words. Each one also
 * points to the GitHub download, because a copy on your own computer avoids
 * most of these (Meta refusing Vercel, the site's budget and hourly limits,
 * the web host's time limit).
 */
export const DOWNLOAD_URL = "https://github.com/markobonna/parallax#run-it-locally-recommended";

export const REPO_URL = "https://github.com/markobonna/parallax";

export type UserError = {
  /** What happened, in one or two plain sentences. */
  message: string;
  /** Show the Try again button (pointless when the link itself is wrong). */
  retry: boolean;
  /** Ends with "Please download and run the app locally: <repo>." */
  download: boolean;
};

type Rule = { test: RegExp; message: string; retry: boolean; download?: boolean };

const RULES: Rule[] = [
  {
    test: /model was not found/i,
    message: "Meta's API is refusing requests from our web host (Vercel) right now, so live checks can't run here.",
    retry: true,
    download: true,
  },
  {
    test: /Paste a Wikipedia article URL|Not a Wikipedia article URL|Send a Wikipedia URL|Send a JSON body/i,
    message: "That isn't a Wikipedia article link. Paste one like https://en.wikipedia.org/wiki/Ada_Lovelace.",
    retry: false,
  },
  {
    test: /^No [a-z-]+\.wikipedia article titled/i,
    message: "We couldn't find that article on Wikipedia. Check the link and try again.",
    retry: false,
  },
  {
    test: /already running for this client/i,
    message: "You already have a check running. Wait for it to finish, then try again.",
    retry: true,
  },
  {
    test: /hourly run limit/i,
    message: "You've reached this site's limit of checks per hour.",
    retry: false,
    download: true,
  },
  {
    test: /MODEL_API_KEY|spend ledger would not persist|BLOB_READ_WRITE_TOKEN/i,
    message: "Live checks are switched off on this site right now.",
    retry: false,
    download: true,
  },
  {
    test: /cut off before it finished|FUNCTION_INVOCATION_TIMEOUT|Check failed \(504\)/i,
    message: "The check took longer than our web host allows and was stopped.",
    retry: true,
    download: true,
  },
  {
    test: /Wikipedia API|maxlag|Wikipedia/i,
    message: "Wikipedia is busy or not answering right now.",
    retry: true,
  },
  {
    test: /Ember|Prompt estimated/i,
    message: "Muse Ember, the AI that checks the facts, had a hiccup.",
    retry: true,
    download: true,
  },
  {
    test: /Failed to fetch|NetworkError|Load failed|network/i,
    message: "We couldn't reach the site. Check your internet connection.",
    retry: true,
  },
];

export function explainError(raw: string): UserError {
  const rule = RULES.find((r) => r.test.test(raw));
  return rule
    ? { message: rule.message, retry: rule.retry, download: rule.download ?? false }
    : { message: "Something went wrong running the check.", retry: true, download: false };
}
