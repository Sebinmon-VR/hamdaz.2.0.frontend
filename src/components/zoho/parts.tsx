"use client";

import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { mutate } from "swr";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { amount, num } from "@/lib/format";
import type { Paper, Tone } from "@/lib/zoho";
import { Btn, IconBtn, TH } from "@/components/payroll/ui";

const TONES: Record<Tone, string> = {
  good: "text-positive",
  warn: "text-warn",
  bad: "text-danger",
  plain: "text-ink-3",
};

/** A paper's status in words, coloured only where it matters; and how late. */
export function State({ paper }: { paper: Pick<Paper, "label" | "tone" | "late"> }) {
  return (
    <span className={clsx("whitespace-nowrap", paper.late ? "text-danger" : TONES[paper.tone])}>
      {paper.label}
      {/* "Overdue, 9 days", but "Open, 9 days late": the word is said once. */}
      {paper.late > 0 && `, ${num(paper.late)} ${paper.late === 1 ? "day" : "days"}${paper.tone === "bad" ? "" : " late"}`}
    </span>
  );
}

/** An amount in dirhams. Where Zoho has no rate, the amount as it is, named. */
export function Aed({ aed, original, currency }: { aed: string | null; original: string; currency: string }) {
  if (aed === null) return <span title="Zoho has no rate for this currency">{amount(original, currency)}</span>;
  return <>{amount(aed)}</>;
}

/** A column heading that sorts: once for the largest or latest first, again for the other way. */
export function SortTh({
  name,
  sort,
  onSort,
  right,
  first = "-",
  children,
}: {
  name: string;
  sort: string;
  onSort: (sort: string) => void;
  right?: boolean;
  /** Which way the first press goes: names read better from A. */
  first?: "-" | "";
  children: ReactNode;
}) {
  const on = sort === name || sort === `-${name}`;
  const down = sort.startsWith("-");
  const Icon = down ? ArrowDown : ArrowUp;
  return (
    <th className={clsx(TH, right && "text-right")} aria-sort={on ? (down ? "descending" : "ascending") : undefined}>
      <button
        type="button"
        onClick={() => onSort(on ? (down ? name : `-${name}`) : `${first}${name}`)}
        className={clsx("inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink", on && "text-ink")}
      >
        {children}
        {on && <Icon className="size-3" strokeWidth={2.4} aria-hidden />}
      </button>
    </th>
  );
}

/** The foot of a list: how many, and the page. */
export function Pager({
  page,
  pages,
  onPage,
  children,
}: {
  page: number;
  /** Null when Zoho doesn't say; then `more` decides. */
  pages: number;
  onPage: (page: number) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-2 px-4 py-2 text-[12.5px] text-ink-3">
      <span className="tnum">{children}</span>
      {pages > 1 && (
        <span className="ml-auto flex items-center gap-1.5">
          <IconBtn icon={ChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} />
          <span className="tnum min-w-20 text-center">
            {num(page)} of {num(pages)}
          </span>
          <IconBtn icon={ChevronRight} label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} />
        </span>
      )}
    </div>
  );
}

/** When Zoho was last read, and reading it again now. */
export function ReadAt({ at, path }: { at?: string; path: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const again = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.get(withQuery(path, { refresh: "true" }));
      await mutate((key) => typeof key === "string" && key.startsWith("/zoho/"));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const time = at && new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(at));
  return (
    <>
      <span className={clsx("tnum hidden text-[12px] sm:inline", failed ? "text-danger" : "text-ink-4")}>
        {failed ? "Zoho didn't answer" : time ? `Read from Zoho at ${time}` : ""}
      </span>
      <Btn variant="ghost" icon={RefreshCw} loading={busy} onClick={again}>
        Refresh
      </Btn>
    </>
  );
}
