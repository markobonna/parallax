import { NextResponse } from "next/server";

import { MAJOR_LANGS } from "@/lib/langs";
import { fetchLanglinks, parseWikiUrl } from "@/lib/wikipedia";

const MAJOR_ORDER = new Map(MAJOR_LANGS.map((lang, i) => [lang, i]));

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  let ref;
  try {
    ref = parseWikiUrl(raw);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  try {
    const links = await fetchLanglinks(ref);
    const available = new Set(links.map((l) => l.lang));
    const selected = new Set(
      MAJOR_LANGS.filter((l) => l !== ref.lang && available.has(l))
    );
    const editions = links
      .map((link) => ({ ...link, selected: selected.has(link.lang) }))
      .sort(
        (a, b) =>
          Number(b.selected) - Number(a.selected) ||
          (MAJOR_ORDER.get(a.lang) ?? 99) - (MAJOR_ORDER.get(b.lang) ?? 99) ||
          a.lang.localeCompare(b.lang)
      )
      .slice(0, 80);
    return NextResponse.json({ sourceLang: ref.lang, editions });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
