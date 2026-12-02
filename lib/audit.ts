/**
 * Audit what a screen shows. Given a card and today's text of both Wikipedia
 * pages, check every claim the card makes, in plain code. Used by
 * `pnpm run debug`.
 */
import { checkCard } from "./card";
import { isCard } from "./format";
import { answerAppears, quoteAppears } from "./text";
import type { CheckResult, Contradiction } from "./types";
import type { ArticleSection } from "./wikipedia";

export type AuditLine = { ok: boolean; check: string; detail?: string };

export type PageNow = { title: string; extract: string; revid: number; sections: ArticleSection[] } | null;

function anchorOf(url: string): string {
  const hash = url.split("#")[1] ?? "";
  try {
    return decodeURIComponent(hash).replace(/_/g, " ");
  } catch {
    return hash.replace(/_/g, " ");
  }
}

/** Every check a shown card has to pass, against today's Wikipedia. */
export function auditCard(c: Contradiction, pageA: PageNow, pageB: PageNow, checkedRevA?: number): AuditLine[] {
  const lines: AuditLine[] = [];
  const gate = checkCard(
    { question: c.question ?? "", answerA: c.answerA ?? "", answerB: c.answerB ?? "", answerKind: c.answerKind },
    c.quoteA,
    c.quoteB
  );
  lines.push({
    ok: gate.shareable,
    check: "passes the card rules (short question, short answers, same kind, different values)",
    ...(gate.shareable ? {} : { detail: gate.problems.join("; ") }),
  });
  lines.push({
    ok: answerAppears(c.answerA ?? "", c.quoteA),
    check: `answer A "${c.answerA}" is copied from its sentence`,
    detail: c.quoteA,
  });
  lines.push({
    ok: answerAppears(c.answerB ?? "", c.quoteB),
    check: `answer B "${c.answerB}" is copied from its sentence`,
    detail: c.quoteB,
  });
  for (const [side, page, quote, title, url] of [
    ["A", pageA, c.quoteA, c.titleA, c.sectionUrlA],
    ["B", pageB, c.quoteB, c.titleB, c.sectionUrlB],
  ] as const) {
    if (!page) {
      lines.push({ ok: false, check: `page ${side} "${title}" loads from Wikipedia today` });
      continue;
    }
    lines.push({
      ok: quoteAppears(quote, page.extract),
      check: `sentence ${side} is on today's "${page.title}" word for word`,
      ...(quoteAppears(quote, page.extract) ? {} : { detail: "edited or removed since the check, or never matched" }),
    });
    const anchor = anchorOf(url);
    if (anchor) {
      const found = page.sections.some((s) => s.heading.toLowerCase() === anchor.toLowerCase());
      lines.push({
        ok: found,
        check: `link ${side} jumps to an existing section "${anchor}"`,
        ...(found ? {} : { detail: `sections: ${page.sections.map((s) => s.heading).slice(0, 12).join(", ")}` }),
      });
    }
  }
  if (pageA && checkedRevA && pageA.revid !== checkedRevA) {
    lines.push({
      ok: true,
      check: `note: "${pageA.title}" was edited since the check (rev ${checkedRevA} → ${pageA.revid})`,
    });
  }
  return lines;
}

/** What a result puts on screen: the cards shown, and what was confirmed but hidden. */
export function screenOf(result: CheckResult): { shown: Contradiction[]; hidden: Contradiction[] } {
  const shown = result.contradictions
    .filter(isCard)
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
  const hidden = result.contradictions.filter((c) => !isCard(c));
  return { shown, hidden };
}
