"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { Download } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { dateShort, weekday } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import {
  OUT_TONE,
  STATUS_TONE,
  monthStartIso,
  todayIso,
  type DayRow,
} from "@/lib/attendance";
import { Badge } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Btn, Note, SearchBox, TD, TextBox, TH, Toolbar, UnderlineTabs } from "@/components/payroll/ui";
import { MarkCell } from "@/components/attendance/MarkCell";

interface Summary {
  id: string;
  name: string;
  email: string | null;
  days: number;
  onTime: number;
  late: number;
  lateMinutes: number;
  absent: number;
  away: number;
  outside: number;
  noCheckOut: number;
  hours: number;
}

function summarise(rows: DayRow[]): Summary[] {
  const by = new Map<string, Summary>();
  for (const r of rows) {
    const s =
      by.get(r.person.id) ??
      ({
        id: r.person.id,
        name: r.person.name,
        email: r.person.email,
        days: 0,
        onTime: 0,
        late: 0,
        lateMinutes: 0,
        absent: 0,
        away: 0,
        outside: 0,
        noCheckOut: 0,
        hours: 0,
      } satisfies Summary);
    by.set(r.person.id, s);
    if (r.status === "upcoming" || r.status === "due") continue;
    s.days += 1;
    if (r.status === "on_time") s.onTime += 1;
    if (r.status === "late") {
      s.late += 1;
      s.lateMinutes += r.late_minutes ?? 0;
    }
    if (r.status === "absent" || r.status === "not_in") s.absent += 1;
    if (r.status === "leave" || r.status === "holiday" || r.status === "excused") s.away += 1;
    // `inside` is null on a manager's mark: no location, so not "outside".
    if (r.check_in && r.check_in.inside === false) s.outside += 1;
    if (r.out_status === "no_check_out") s.noCheckOut += 1;
    s.hours += r.hours ?? 0;
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Each person's days between two dates, totalled, and the days themselves. */
export function ReportView({ teamId }: { teamId: string | null }) {
  const [start, setStart] = useState(monthStartIso());
  const [end, setEnd] = useState(todayIso());
  const [view, setView] = useState<"people" | "days">("people");
  const [search, setSearch] = useState("");
  const query = { team_id: teamId, start, end };
  const report = useSWR<DayRow[]>(withQuery("/attendance/report", query));
  const exportCsv = useAction(() =>
    api.download(withQuery("/attendance/report.csv", query), `attendance ${start} to ${end}.csv`),
  );

  const q = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (report.data ?? []).filter(
        (r) =>
          !q ||
          r.person.name.toLowerCase().includes(q) ||
          (r.person.email ?? "").toLowerCase().includes(q) ||
          r.site_name.toLowerCase().includes(q),
      ),
    [report.data, q],
  );
  const people = useMemo(() => summarise(rows), [rows]);

  return (
    <>
      <Toolbar>
        <TextBox type="date" value={start} max={end} onChange={(e) => e.target.value && setStart(e.target.value)} className="w-40!" aria-label="From" />
        <span className="text-[12px] text-ink-4">to</span>
        <TextBox type="date" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} className="w-40!" aria-label="To" />
        <SearchBox value={search} onChange={setSearch} placeholder="Search person or workplace" />
        <div className="ml-auto">
          <Btn icon={Download} loading={exportCsv.pending} onClick={() => exportCsv.run()}>
            Export CSV
          </Btn>
        </div>
      </Toolbar>
      {exportCsv.error && <Note tone="danger">{exportCsv.error}</Note>}
      <UnderlineTabs
        value={view}
        onChange={setView}
        options={[
          { value: "people", label: "By person", count: report.data ? people.length : undefined },
          { value: "days", label: "Each day", count: report.data ? rows.length : undefined },
        ]}
      />
      {report.error ? (
        <Note tone="danger">{report.error.message}</Note>
      ) : !report.data ? (
        <PanelSkeleton lines={6} className="p-4" />
      ) : rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">Nothing in these dates.</p>
      ) : view === "people" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Person</th>
                <th className={clsx(TH, "text-right!")}>Days</th>
                <th className={clsx(TH, "text-right!")}>On time</th>
                <th className={clsx(TH, "text-right!")}>Late</th>
                <th className={clsx(TH, "text-right!")}>Not in</th>
                <th className={clsx(TH, "text-right!")}>Leave / holiday</th>
                <th className={clsx(TH, "text-right!")}>Marked outside</th>
                <th className={clsx(TH, "text-right!")}>No check-out</th>
                <th className={clsx(TH, "text-right!")}>Hours</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td className={TD}>
                    <span className="block font-medium text-ink">{p.name}</span>
                    <span className="block text-[11.5px] text-ink-4">{p.email ?? "No Microsoft account"}</span>
                  </td>
                  <td className={clsx(TD, "tnum text-right")}>{p.days}</td>
                  <td className={clsx(TD, "tnum text-right text-positive")}>{p.onTime}</td>
                  <td className={clsx(TD, "tnum text-right", p.late && "text-warn")}>
                    {p.late}
                    {p.late > 0 && (
                      <span className="block text-[11px] text-ink-4">{p.lateMinutes} min in all</span>
                    )}
                  </td>
                  <td className={clsx(TD, "tnum text-right", p.absent && "text-danger")}>{p.absent}</td>
                  <td className={clsx(TD, "tnum text-right text-ink-3")}>{p.away}</td>
                  <td className={clsx(TD, "tnum text-right", p.outside && "text-danger")}>{p.outside}</td>
                  <td className={clsx(TD, "tnum text-right", p.noCheckOut && "text-warn")}>{p.noCheckOut}</td>
                  <td className={clsx(TD, "tnum text-right")}>{p.hours.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Day</th>
                <th className={TH}>Person</th>
                <th className={TH}>Workplace</th>
                <th className={TH}>Check in</th>
                <th className={TH}>Check out</th>
                <th className={clsx(TH, "text-right!")}>Hours</th>
                <th className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.day}-${r.schedule_id ?? r.check_in?.id}-${r.person.id}`} className="align-top">
                  <td className={clsx(TD, "tnum whitespace-nowrap")}>
                    <span className="text-ink">{dateShort(r.day)}</span>
                    <span className="ml-1.5 text-[11.5px] text-ink-4">{weekday(r.day)}</span>
                  </td>
                  <td className={clsx(TD, "font-medium text-ink")}>{r.person.name}</td>
                  <td className={clsx(TD, "text-ink-2")}>
                    {r.site_name}
                    <span className="block text-[11.5px] text-ink-4">{r.times_label}</span>
                  </td>
                  <td className={TD}>
                    <MarkCell mark={r.check_in} late={r.late_minutes} />
                  </td>
                  <td className={TD}>
                    <MarkCell mark={r.check_out} />
                  </td>
                  <td className={clsx(TD, "tnum text-right text-ink-3")}>
                    {r.hours !== null ? r.hours.toFixed(1) : "—"}
                  </td>
                  <td className={TD}>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={STATUS_TONE[r.status]}>{r.status_label}</Badge>
                      {r.out_status && r.out_label && (
                        <Badge tone={OUT_TONE[r.out_status]}>{r.out_label}</Badge>
                      )}
                    </div>
                    {r.holiday && <p className="mt-1 text-[11.5px] text-ink-4">{r.holiday}</p>}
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
