"use client";

import { useEffect, useState } from "react";

type Piece = {
  left: number;
  delay: number;
  duration: number;
  drift: number;
  spin: number;
  color: string;
  w: number;
  h: number;
  round: boolean;
};

const COLORS = ["#ff6b5e", "#3de0f5", "#f5b83d", "#f2ede4", "#7eebf8", "#ff4d3d"];

/** One burst of confetti that falls once and is gone. No library. */
export function Confetti({ count = 140 }: { count?: number }) {
  const [pieces, setPieces] = useState<Piece[]>([]);
  useEffect(() => {
    // Random layout is made after mount so server and browser never disagree.
    const made = Array.from({ length: count }, () => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.8,
      duration: 2.4 + Math.random() * 2,
      drift: (Math.random() - 0.5) * 240,
      spin: (Math.random() - 0.5) * 1440,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 10,
      round: Math.random() < 0.3,
    }));
    const start = setTimeout(() => setPieces(made), 0);
    const end = setTimeout(() => setPieces([]), 5500);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [count]);
  if (pieces.length === 0) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti-piece absolute top-0 block"
          style={
            {
              left: `${p.left}%`,
              width: p.w,
              height: p.round ? p.w : p.h,
              borderRadius: p.round ? "9999px" : "2px",
              background: p.color,
              animation: `confetti-fall ${p.duration}s cubic-bezier(0.2, 0.6, 0.4, 1) ${p.delay}s forwards`,
              "--drift": `${p.drift}px`,
              "--spin": `${p.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
