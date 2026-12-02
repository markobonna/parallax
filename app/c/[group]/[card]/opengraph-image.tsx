import { ImageResponse } from "next/og";

import { resolveStore } from "@/lib/services";
import { getSharedCard } from "@/lib/share";
import { topicOf } from "@/lib/topics";

export const alt = "A Wikipedia contradiction found by Parallax";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#f2ede4";
const FAINT = "#8c877f";
const RED = "#ff6b5e";
const CYAN = "#3de0f5";

/** The share preview: question, A ≠ B, both article names. Nothing else. */
export default async function Image({ params }: { params: Promise<{ group: string; card: string }> }) {
  const { group, card } = await params;
  const { store } = resolveStore();
  const shared = await getSharedCard(group, card, store);
  const c = shared?.contradiction;
  const topic = c ? topicOf(c.titleA, c.claim) : "";

  const side = (title: string, answer: string, color: string, tint: string) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        padding: "28px 32px",
        borderRadius: 24,
        background: tint,
      }}
    >
      <div style={{ display: "flex", fontSize: 22, letterSpacing: 2, color, textTransform: "uppercase" }}>
        {title.slice(0, 34)} says
      </div>
      <div style={{ display: "flex", marginTop: 12, fontSize: 64, fontWeight: 700, color, lineHeight: 1.05 }}>
        {answer}
      </div>
    </div>
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "56px 64px",
          background: "#0c0c10",
          color: INK,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, letterSpacing: 3, color: FAINT }}>
          <span style={{ color: "#f5b83d" }}>{topic.toUpperCase() || "WIKIPEDIA VS. WIKIPEDIA"}</span>
          <span>PARALLAX</span>
        </div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 60, lineHeight: 1.1, fontWeight: 600 }}>
          {c?.question ?? "Wikipedia disagrees with itself."}
        </div>
        {c && (
          <div style={{ display: "flex", alignItems: "center", gap: 24, marginTop: "auto" }}>
            {side(c.titleA, c.answerA ?? "", RED, "rgba(255,77,61,0.14)")}
            <div style={{ display: "flex", fontSize: 72, color: FAINT }}>≠</div>
            {side(c.titleB, c.answerB ?? "", CYAN, "rgba(61,224,245,0.12)")}
          </div>
        )}
        <div style={{ display: "flex", marginTop: 28, fontSize: 24, color: FAINT }}>
          Both are on Wikipedia. Check any article at Parallax.
        </div>
      </div>
    ),
    size
  );
}
