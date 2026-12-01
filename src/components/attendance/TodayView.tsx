"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import { date as fmtDate } from "@/lib/format";
import {
  OUT_TONE,
  STATUS_TONE,
  todayIso,
  type DayOut,
} from "@/lib/attendance";
import { Badge } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Btn, Note, Stats, TD, TextBox, TH, Toolbar } from "@/components/payroll/ui";
import { MarkCell } from "@/components/attendance/MarkCell";

/** Everyone on the schedule on one day: who is in, late, not in, or away. */
export function TodayView({ teamId }: { teamId: string | null }) {
  const [day, setDay] = useState(todayIso());
  const isToday = day === todayIso();
  const board = useSWR<DayOut>(withQuery("/attendance/day", { team_id: teamId, date: day }), {
    // Today moves on its own: people check in.
    refreshInterval: isToday ? 60_000 : 0,
  });
  const c = board.data?.counts ?? {};
  const rows = board.data?.rows ?? [];
  const away = (c.leave ?? 0) + (c.holiday ?? 0) + (c.excused ?? 0);

  return (
    <>
      <Toolbar>
        <TextBox
          type="date"
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="w-40!"
          aria-label="Day"
        />
        {!isToday && <Btn onClick={() => setDay(todayIso())}>Today</Btn>}
        <span className="text-[12px] text-ink-4">
          {isToday ? "Refreshes every minute." : fmtDate(day)}
        </span>
      </Toolbar>
      {board.data && (
        <Stats
          items={[
            { label: "Scheduled", value: String(c.scheduled ?? 0) },
            { label: "On time", value: String(c.on_time ?? 0), strong: (c.on_time ?? 0) > 0 },
            { label: "Late", value: String(c.late ?? 0) },
            { label: "Not in", value: String((c.not_in ?? 0) + (c.absent ?? 0)) },
            { label: "Leave / holiday / excused", value: String(away) },
            { label: "Marked outside", value: String(c.outside ?? 0) },
          ]}
        />
      )}
      {board.error ? (
        <Note tone="danger">{board.error.message}</Note>
      ) : !board.data ? (
        <PanelSkeleton lines={6} className="p-4" />
      ) : rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          Nobody is on the schedule {isToday ? "today" : "that day"}. Put people on it under People.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Person</th>
                <th className={TH}>Workplace</th>
                <th className={TH}>Hours</th>
                <th className={TH}>Check in</th>
                <th className={TH}>Check out</th>
                <th className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.schedule_id ?? r.check_in?.id}-${r.person.id}`} className="align-top">
                  <td className={TD}>
                    <span className="block font-medium text-ink">{r.person.name}</span>
                    <span className="block text-[11.5px] text-ink-4">{r.person.email ?? "No Microsoft account"}</span>
                  </td>
                  <td className={clsx(TD, "text-ink-2")}>{r.site_name}</td>
                  <td className={clsx(TD, "tnum whitespace-nowrap text-ink-3")}>{r.times_label}</td>
                  <td className={TD}>
                    <MarkCell mark={r.check_in} late={r.late_minutes} />
                  </td>
                  <td className={TD}>
                    <MarkCell mark={r.check_out} />
                  </td>
                  <td className={TD}>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={STATUS_TONE[r.status]}>{r.status_label}</Badge>
                      {r.out_status && r.out_label && (
                        <Badge tone={OUT_TONE[r.out_status]}>{r.out_label}</Badge>
                      )}
                    </div>
                    {r.holiday && <p className="mt-1 text-[11.5px] text-ink-4">{r.holiday}</p>}
                    {r.leave && r.leave !== "whole" && (
                      <p className="mt-1 text-[11.5px] text-ink-4">Half day leave ({r.leave})</p>
                    )}
                    {r.excuse && (
                      <p className="mt-1 text-[11.5px] text-ink-4">
                        Excused: {r.excuse.reason}
                        {r.excuse.added_by_name ? ` (${r.excuse.added_by_name})` : ""}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
