"use client";

import { useEffect, useRef, type RefObject } from "react";
import { pond } from "./pond";

/** The koi behind the sign-in. They play with one another and with the pointer,
 *  and a click drops food; the canvas itself takes no clicks and is not read out.
 *  The logo floats over them, and its shadow lies in the water. */
export function KoiPond({ logo }: { logo: RefObject<HTMLImageElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const phone = window.innerWidth < 640;
    return pond(canvas.current, {
      cell: phone ? 5 : 6,
      count: phone ? 4 : 5,
      length: phone ? 150 : Math.min(290, Math.max(200, window.innerWidth / 6)),
      clear: phone ? 120 : 210,
      cast: () => {
        const at = logo.current?.getBoundingClientRect();
        const pond = canvas.current?.getBoundingClientRect();
        return at && pond ? [at.left - pond.left, at.top - pond.top, at.width, at.height] : null;
      },
      // Asked at every picture, so the theme switch on this page is followed at once.
      dark: () => document.documentElement.dataset.theme === "dark",
    });
  }, [logo]);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" />;
}
