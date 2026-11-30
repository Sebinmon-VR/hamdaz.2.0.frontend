"use client";

import clsx from "clsx";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { FLAG_TONE, type Mark } from "@/lib/attendance";

/** A check-in or check-out: the time, how far from the workplace, and its flags. */
export function MarkCell({ mark, late }: { mark: Mark | null; late?: number | null }) {
  if (!mark) return <span className="text-ink-4">—</span>;
  if (mark.source === "manager") {
    // No phone, so no place: who added it and why is the whole record.
    return (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="tnum font-medium text-ink">{mark.at_label}</span>
          {late ? <span className="tnum text-[12px] text-warn">{late} min late</span> : null}
          <span className="text-[12px] text-ink-3">
            added by {mark.added_by_name ?? "a manager"}
          </span>
        </div>
        {mark.note && <p className="mt-1 text-[12px] italic text-ink-3">“{mark.note}”</p>}
      </div>
    );
  }
  const accuracy = mark.accuracy_m !== null ? `±${Math.round(mark.accuracy_m)} m` : "accuracy unknown";
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="tnum font-medium text-ink">{mark.at_label}</span>
        {late ? <span className="tnum text-[12px] text-warn">{late} min late</span> : null}
        <a
          href={mark.map_url ?? undefined}
          target="_blank"
          rel="noreferrer"
          title={`Where the phone said it was (${accuracy})`}
          className={clsx(
            "inline-flex items-center gap-0.5 text-[12px] hover:underline",
            mark.inside ? "text-ink-3" : "text-danger",
          )}
        >
          <MapPin className="size-3" />
          {mark.inside ? "at the workplace" : `${mark.distance_label} away`}
        </a>
      </div>
      {mark.flags.some((f) => f.key !== "outside") && (
        <div className="mt-1 flex flex-wrap gap-1">
          {mark.flags
            .filter((f) => f.key !== "outside")
            .map((f) => (
              <Badge key={f.key} tone={FLAG_TONE[f.key] ?? "neutral"} className="text-[10.5px]!">
                {f.label}
              </Badge>
            ))}
        </div>
      )}
      {mark.note && <p className="mt-1 text-[12px] italic text-ink-3">“{mark.note}”</p>}
    </div>
  );
}
