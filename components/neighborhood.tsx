/**
 * The article in the middle, every page it was compared against around it.
 * Pages that contradict it light up red with their real titles; the rest are
 * unlabeled dots. While a check runs, unread pages stay dim.
 */
export function Neighborhood({
  center,
  total,
  hits,
  read,
}: {
  center: string;
  total: number;
  hits: string[];
  read?: number;
}) {
  const unique = [...new Set(hits)];
  const n = Math.min(Math.max(total, unique.length, 1), 36);
  const slots = new Map<number, string>();
  unique.slice(0, n).forEach((title, i) => {
    let slot = Math.floor((i * n) / Math.max(unique.length, 1));
    while (slots.has(slot)) slot = (slot + 1) % n;
    slots.set(slot, title);
  });
  const readCount =
    read === undefined || total === 0 ? n : Math.round((read / total) * n);
  const label = `${center}: compared with ${total} page${total === 1 ? "" : "s"}, ${unique.length} contradict${unique.length === 1 ? "s" : ""} it.`;

  return (
    <div role="img" aria-label={label} className="relative mx-auto aspect-square w-full max-w-[520px]">
      {Array.from({ length: n }, (_, i) => {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const hit = slots.get(i);
        const isRead = i < readCount;
        return (
          <div
            key={`line-${i}`}
            aria-hidden="true"
            className={`absolute left-1/2 top-1/2 h-0.5 origin-left ${hit ? "bg-ember" : "bg-edge"}`}
            style={{
              width: "38%",
              transform: `rotate(${(angle * 180) / Math.PI}deg)`,
              opacity: hit || isRead ? 1 : 0.3,
            }}
          />
        );
      })}
      {Array.from({ length: n }, (_, i) => {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const hit = slots.get(i);
        const isRead = i < readCount;
        const left = `${50 + Math.cos(angle) * 40}%`;
        const top = `${50 + Math.sin(angle) * 40}%`;
        return hit ? (
          <span
            key={`node-${i}`}
            aria-hidden="true"
            className="absolute max-w-[9.5rem] -translate-x-1/2 -translate-y-1/2 truncate rounded-full bg-ember px-3 py-1.5 text-xs font-bold text-paper shadow-[0_0_24px_rgb(255_77_61/0.55)]"
            style={{ left, top }}
          >
            {hit}
          </span>
        ) : (
          <span
            key={`node-${i}`}
            aria-hidden="true"
            className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-edge bg-panel-2"
            style={{ left, top, opacity: isRead ? 1 : 0.35 }}
          />
        );
      })}
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 max-w-[60%] -translate-x-1/2 -translate-y-1/2 truncate rounded-full bg-ink px-5 py-3 font-serif text-2xl text-paper shadow-[0_0_0_8px_rgb(242_237_228/0.08)]"
      >
        {center}
      </span>
    </div>
  );
}
