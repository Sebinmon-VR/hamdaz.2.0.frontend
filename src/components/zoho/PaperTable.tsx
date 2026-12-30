"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import { amount, date, num } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { PAPERS, PERIODS, periodDays, type PaperKind, type Papers, type Period } from "@/lib/zoho";
import { ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { SearchBox, SelectBox, TD, TH, Toolbar } from "@/components/payroll/ui";
import { Aed, Pager, SortTh, State } from "@/components/zoho/parts";
import type { Go } from "@/components/zoho/place";

/** Orders, bills, quotes or delivery notes: one table, its columns by kind. */
export function PaperTable({ kind, show, go }: { kind: PaperKind; show: string; go: Go }) {
  const spec = PAPERS[kind];
  const [typed, setTyped] = useState("");
  const [period, setPeriod] = useState<Period>("");
  const [sort, setSort] = useState("-date");
  const [page, setPage] = useState(1);
  const q = useDebounced(typed.trim());
  const { data, error, isValidating, mutate } = useSWR<Papers>(
    withQuery(`/zoho/papers/${kind}`, {
      q,
      show,
      // Left out while they are what the API does anyway: the page asks for the plain list too.
      sort: sort === "-date" ? null : sort,
      page: page > 1 ? page : null,
      ...periodDays(period),
    }),
    { keepPreviousData: true },
  );
  if (error && !data) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (!data) return <PanelSkeleton lines={8} className="p-4" />;

  /** Anything that changes which rows there are starts again at the first page. */
  const from1 = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const foreign = data.rows.some((r) => r.currency !== "AED");
  const refs = data.rows.some((r) => r.reference);
  const by = spec.by && data.rows.some((r) => r.by);
  const due = spec.due && data.rows.some((r) => r.due);

  return (
    <>
      <Toolbar>
        <SearchBox value={typed} onChange={from1(setTyped)} placeholder={`Number, reference or ${spec.who.toLowerCase()}`} />
        <SelectBox
          aria-label="Status"
          className="w-auto!"
          value={show}
          onChange={(e) => {
            go({ show: e.target.value });
            setPage(1);
          }}
        >
          {data.choices.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label} ({num(c.count)})
            </option>
          ))}
          {!data.choices.some((c) => c.key === show) && <option value={show}>None of these</option>}
        </SelectBox>
        <SelectBox
          aria-label="Date"
          className="w-auto!"
          value={period}
          onChange={(e) => from1(setPeriod)(e.target.value as Period)}
        >
          {PERIODS.map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </SelectBox>
        <span className="tnum ml-auto text-[12.5px] text-ink-3">
          {spec.left && Number(data.left_aed) > 0 && (
            <>
              {spec.left} <b className="font-semibold text-ink">{amount(data.left_aed, "AED")}</b>
              <span className="mx-2 text-ink-4">/</span>
            </>
          )}
          Total <b className="font-semibold text-ink">{amount(data.total_aed, "AED")}</b>
        </span>
      </Toolbar>

      {data.rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          {q || show || period ? `No ${spec.many.toLowerCase()} match.` : `No ${spec.many.toLowerCase()} in Zoho.`}
        </p>
      ) : (
        <div className={clsx("overflow-x-auto transition-opacity", isValidating && "opacity-70")}>
          <table className="w-full min-w-[860px] text-[13px]">
            <thead>
              <tr>
                <SortTh name="number" sort={sort} onSort={from1(setSort)}>Number</SortTh>
                <SortTh name="date" sort={sort} onSort={from1(setSort)}>Date</SortTh>
                <SortTh name="who" first="" sort={sort} onSort={from1(setSort)}>{spec.who}</SortTh>
                {refs && <th className={TH}>Reference</th>}
                {by && <th className={TH}>{spec.by}</th>}
                <th className={TH}>Status</th>
                {due && <SortTh name="due" sort={sort} onSort={from1(setSort)}>{spec.due}</SortTh>}
                {foreign && <th className={clsx(TH, "text-right")}>Original</th>}
                <SortTh name="total" right sort={sort} onSort={from1(setSort)}>Total AED</SortTh>
                {spec.left && <SortTh name="left" right sort={sort} onSort={from1(setSort)}>{spec.left}</SortTh>}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => go({ open: { kind, id: r.id } })}
                  className="cursor-pointer hover:bg-panel-2/50"
                >
                  <td className={clsx(TD, "whitespace-nowrap")}>
                    <button className="font-medium text-ink hover:underline">{r.number}</button>
                  </td>
                  <td className={clsx(TD, "whitespace-nowrap text-ink-3")}>{date(r.date)}</td>
                  <td className={clsx(TD, "max-w-72 truncate")} title={r.who}>{r.who}</td>
                  {refs && <td className={clsx(TD, "max-w-44 truncate text-ink-3")} title={r.reference ?? ""}>{r.reference ?? ""}</td>}
                  {by && <td className={clsx(TD, "max-w-36 truncate text-ink-3")}>{r.by ?? ""}</td>}
                  <td className={TD}><State paper={r} /></td>
                  {due && <td className={clsx(TD, "whitespace-nowrap text-ink-3")}>{r.due ? date(r.due) : ""}</td>}
                  {foreign && (
                    <td className={clsx(TD, "tnum whitespace-nowrap text-right text-ink-3")}>
                      {r.currency === "AED" ? "" : amount(r.total, r.currency)}
                    </td>
                  )}
                  <td className={clsx(TD, "tnum whitespace-nowrap text-right")}>
                    {r.total_aed === null ? <span className="text-ink-4" title="Zoho has no rate for this currency">No rate</span> : amount(r.total_aed)}
                  </td>
                  {spec.left && (
                    <td className={clsx(TD, "tnum whitespace-nowrap text-right")}>
                      {Number(r.left) > 0 ? <Aed aed={r.left_aed} original={r.left} currency={r.currency} /> : ""}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={data.page} pages={data.pages} onPage={setPage}>
        {num(data.count)} {(data.count === 1 ? spec.one : spec.many).toLowerCase()}
        {data.unpriced > 0 && `, ${num(data.unpriced)} not in the total: Zoho has no rate for ${data.unpriced === 1 ? "its" : "their"} currency`}
      </Pager>
    </>
  );
}
