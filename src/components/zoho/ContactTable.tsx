"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { withQuery } from "@/lib/api";
import { amount, num } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { ContactKind, Contacts } from "@/lib/zoho";
import { ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { SearchBox, SelectBox, TD, TH, Toolbar } from "@/components/payroll/ui";
import { Aed, Pager, SortTh } from "@/components/zoho/parts";
import type { Go } from "@/components/zoho/place";

/** Customers and what they owe us, or suppliers and what we owe them. */
export function ContactTable({ kind, show, go }: { kind: ContactKind; show: string; go: Go }) {
  const [typed, setTyped] = useState("");
  const [sort, setSort] = useState("-left");
  const [page, setPage] = useState(1);
  const q = useDebounced(typed.trim());
  const { data, error, isValidating, mutate } = useSWR<Contacts>(
    withQuery(`/zoho/contacts/${kind}`, { q, show, sort: sort === "-left" ? null : sort, page: page > 1 ? page : null }),
    { keepPreviousData: true },
  );
  if (error && !data) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (!data) return <PanelSkeleton lines={8} className="p-4" />;
  const owed = kind === "customers" ? "Owes us" : "We owe";
  const credit = data.rows.some((r) => Number(r.credit_aed) > 0);
  const resort = (next: string) => {
    setSort(next);
    setPage(1);
  };

  return (
    <>
      <Toolbar>
        <SearchBox
          value={typed}
          onChange={(value) => {
            setTyped(value);
            setPage(1);
          }}
          placeholder="Name, email or phone"
        />
        <SelectBox
          aria-label="Which"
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
        </SelectBox>
        <span className="tnum ml-auto text-[12.5px] text-ink-3">
          {owed} <b className="font-semibold text-ink">{amount(data.left_aed, "AED")}</b>
        </span>
      </Toolbar>
      {data.rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">Nobody matches.</p>
      ) : (
        <div className={clsx("overflow-x-auto transition-opacity", isValidating && "opacity-70")}>
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr>
                <SortTh name="name" first="" sort={sort} onSort={resort}>{kind === "customers" ? "Customer" : "Supplier"}</SortTh>
                <th className={TH}>Contact</th>
                <th className={TH}>Email</th>
                <th className={TH}>Phone</th>
                <th className={TH}>Payment terms</th>
                {credit && <th className={clsx(TH, "text-right")}>Credit AED</th>}
                <SortTh name="left" right sort={sort} onSort={resort}>{owed} AED</SortTh>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => go({ open: { kind, id: r.id } })}
                  className="cursor-pointer hover:bg-panel-2/50"
                >
                  <td className={clsx(TD, "max-w-80 truncate")} title={r.name}>
                    <button className="font-medium text-ink hover:underline">{r.name}</button>
                    {!r.active && <span className="ml-2 text-[12px] text-ink-4">Not active</span>}
                  </td>
                  <td className={clsx(TD, "max-w-44 truncate text-ink-3")}>{r.person ?? ""}</td>
                  <td className={clsx(TD, "max-w-56 truncate text-ink-3")} title={r.email ?? ""}>{r.email ?? ""}</td>
                  <td className={clsx(TD, "whitespace-nowrap text-ink-3")}>{r.phone ?? ""}</td>
                  <td className={clsx(TD, "whitespace-nowrap text-ink-3")}>{r.terms ?? ""}</td>
                  {credit && (
                    <td className={clsx(TD, "tnum text-right text-ink-3")}>
                      {Number(r.credit_aed) > 0 ? amount(r.credit_aed) : ""}
                    </td>
                  )}
                  <td className={clsx(TD, "tnum whitespace-nowrap text-right")}>
                    {Number(r.left) > 0 ? <Aed aed={r.left_aed} original={r.left} currency={r.currency} /> : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={data.page} pages={data.pages} onPage={setPage}>
        {num(data.count)} {data.count === 1 ? kind.slice(0, -1) : kind}
      </Pager>
    </>
  );
}
