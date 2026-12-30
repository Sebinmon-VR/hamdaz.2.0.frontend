"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { withQuery } from "@/lib/api";
import { amount, isZero, num } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { Items } from "@/lib/zoho";
import { ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { IconBtn, SearchBox, TD, TH, Toolbar } from "@/components/payroll/ui";

/** What we sell. Zoho is asked a page at a time: there are thousands. */
export function ItemTable() {
  const [typed, setTyped] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(typed.trim(), 400);
  const { data, error, isValidating, mutate } = useSWR<Items>(withQuery("/zoho/items", { q, page }), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
  if (error && !data) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (!data) return <PanelSkeleton lines={8} className="p-4" />;
  const price = (value: string | null) => (isZero(value) ? "" : amount(value));
  return (
    <>
      <Toolbar>
        <SearchBox
          value={typed}
          onChange={(value) => {
            setTyped(value);
            setPage(1);
          }}
          placeholder="Item name"
        />
        <span className="ml-auto flex items-center gap-1.5 text-[12.5px] text-ink-3">
          <IconBtn icon={ChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)} />
          <span className="tnum min-w-14 text-center">Page {num(page)}</span>
          <IconBtn icon={ChevronRight} label="Next page" disabled={!data.more} onClick={() => setPage(page + 1)} />
        </span>
      </Toolbar>
      {data.rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">No item by that name.</p>
      ) : (
        <div className={clsx("overflow-x-auto transition-opacity", isValidating && "opacity-70")}>
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Item</th>
                <th className={TH}>Unit</th>
                <th className={TH}>VAT</th>
                <th className={clsx(TH, "text-right")}>We buy at</th>
                <th className={clsx(TH, "text-right")}>We sell at</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className={clsx(TD, "max-w-xl")}>
                    <span className="text-ink">{r.name}</span>
                    {!r.active && <span className="ml-2 text-[12px] text-ink-4">Not active</span>}
                    {r.description && r.description !== r.name && (
                      <span className="line-clamp-2 text-[12px] text-ink-3" title={r.description}>{r.description}</span>
                    )}
                  </td>
                  <td className={clsx(TD, "text-ink-3")}>{r.unit ?? ""}</td>
                  <td className={clsx(TD, "whitespace-nowrap text-ink-3")}>{r.tax ?? ""}</td>
                  <td className={clsx(TD, "tnum text-right text-ink-3")}>{price(r.buy)}</td>
                  <td className={clsx(TD, "tnum text-right")}>{price(r.sell)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
