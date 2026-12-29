"use client";

import { useEffect, useRef } from "react";
import { pond } from "./pond";

/** The koi behind the sign-in. They play with one another and with the pointer,
 *  and a click drops food; the canvas itself takes no clicks and is not read out. */
export function KoiPond() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const phone = window.innerWidth < 640;
    return pond(canvas.current, {
      cell: phone ? 5 : 6,
      count: phone ? 4 : 5,
      length: phone ? 150 : Math.min(290, Math.max(200, window.innerWidth / 6)),
      clear: phone ? 120 : 210,
      // Asked at every picture, so the theme switch on this page is followed at once.
      dark: () => document.documentElement.dataset.theme === "dark",
    });
  }, []);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" />;
}
