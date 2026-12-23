"use client";

import { useDeferredValue, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Store } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { date, dateTime } from "@/lib/format";
import { priced, type SupplierChecks, type SupplierItem, type SupplierLibrary } from "@/lib/suppliers";
import { Badge, PageHead, Panel } from "@/components/ui/primitives";
import { Button, Input, PillRail, SearchInput, Select } from "@/components/ui/controls";
import { Empty, ErrorState, InlineNotice, RowsSkeleton } from "@/components/ui/feedback";
import { OfferItems, OfferSource, SupplierModal } from "@/components/suppliers/SupplierModal";

type Tab = "suppliers" | "items" | "checks";
type When = "all" | "7" | "30" | "90" | "own";
type Sort = "name" | "new" | "old";

/** YYYY-MM-DD, so many days ago. */
function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const HEAD = "micro whitespace-nowrap px-3 py-2 text-left font-medium text-ink-4";
/** Kept short so every column fits. */
const COUNTRY: Record<string, string> = {
  "United Arab Emirates": "UAE",
  "Saudi Arabia": "KSA",
  "United Kingdom": "UK",
};
const CELL = "px-3 py-1.5 text-[12.5px] align-top";

/**
 * Who sells what to us, and at what price: filled from the costings' supplier
 * quotes and from quotes found in the presales inboxes.
 */
export default function SuppliersPage() {
  const [tab, setTab] = useState<Tab>("suppliers");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [when, setWhen] = useState<When>("all");
  const [own, setOwn] = useState({ since: "", until: "" });
  const [sort, setSort] = useState<Sort>("name");
  const dates =
    when === "all" ? {} : when === "own" ? own : { since: daysAgo(Number(when) - 1), until: "" };
  const inDates = Boolean(("since" in dates && dates.since) || ("until" in dates && dates.until));
  const needle = useDeferredValue(search.trim());
  const quiet = { revalidateOnFocus: false, keepPreviousData: true };
  const library = useSWR<SupplierLibrary>(withQuery("/suppliers", dates), quiet);
  // Merging can pick any supplier, not only those in the dates shown.
  const everyone = useSWR<SupplierLibrary>(open && inDates ? "/suppliers" : null, quiet);
  const items = useSWR<SupplierItem[]>(tab === "items" ? withQuery("/suppliers/items", { q: needle, ...dates }) : null, quiet);
  const checks = useSWR<SupplierChecks>(tab === "checks" ? withQuery("/suppliers/checks", dates) : null, quiet);
  const { mutate } = useSWRConfig();
  const refresh = () => mutate((key) => typeof key === "string" && key.startsWith("/suppliers"));

  const all = library.data?.suppliers ?? [];
  const words = needle.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const rows = all.filter((s) => has([s.name, s.country, s.contact, s.email, ...s.brands, ...s.got_from].join(" ")));
  if (sort !== "name") {
    const at = (s: (typeof rows)[number]) => (s.last_offer ? new Date(s.last_offer).getTime() : 0);
    rows.sort((a, b) => (sort === "new" ? at(b) - at(a) : at(a) - at(b)));
  }
  const current = tab === "suppliers" ? library : tab === "items" ? items : checks;

  async function right(id: string) {
    setFailed(null);
    try {
      await api.post(`/suppliers/offers/${id}/checked`);
      await refresh();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That didn't work.");
    }
  }

  return (
    <div className="space-y-4">
      <PageHead
        title="Suppliers"
        count={library.data?.suppliers.length}
        meta={library.data?.last_added ? `Last quote added ${dateTime(library.data.last_added)}` : undefined}
      />
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <PillRail<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "suppliers", label: "Suppliers", count: library.data?.suppliers.length },
              { value: "items", label: "Items and prices", count: library.data?.items },
              { value: "checks", label: "To check", count: library.data?.to_check },
            ]}
          />
          <Select
            aria-label="Date received"
            value={when}
            onChange={(e) => {
              const next = e.target.value as When;
              setWhen(next);
              setSort(next === "all" ? "name" : "new");
            }}
            className="w-[170px] text-[13px]"
          >
            <option value="all">All dates</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 3 months</option>
            <option value="own">Choose dates</option>
          </Select>
          {when === "own" && (
            <div className="flex items-center gap-2 text-[12.5px] text-ink-3">
              <Input
                type="date"
                aria-label="Received from"
                value={own.since}
                max={own.until || undefined}
                onChange={(e) => setOwn({ ...own, since: e.target.value })}
                className="w-[150px] text-[13px]"
              />
              to
              <Input
                type="date"
                aria-label="Received to"
                value={own.until}
                min={own.since || undefined}
                onChange={(e) => setOwn({ ...own, until: e.target.value })}
                className="w-[150px] text-[13px]"
              />
            </div>
          )}
          {tab !== "checks" && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={tab === "items" ? "Item, brand, part number or supplier" : "Name, brand, contact, country or who it came from"}
              className="min-w-[260px] flex-1"
            />
          )}
        </div>
        {failed && <InlineNotice tone="danger" className="mx-4 mb-3">{failed}</InlineNotice>}
        {current.error ? (
          <ErrorState error={current.error} onRetry={() => current.mutate()} />
        ) : !current.data ? (
          <RowsSkeleton rows={8} />
        ) : library.data && !library.data.ready ? (
          <div className="px-6 pb-6"><Empty icon={Store} title="Not set up yet" body="The library's tables are added by a database migration." /></div>
        ) : tab === "suppliers" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse">
              <thead><tr className="border-y border-line bg-panel-2">
                {["Supplier", "Contact", "Email", "Phone", "Country", "Brands", "Quotes", "Chosen", "Received", "Got from"].map((h) => (
                  <th key={h} className={HEAD}>
                    {h === "Received" ? (
                      <button
                        type="button"
                        title="Sort by date received"
                        onClick={() => setSort(sort === "new" ? "old" : "new")}
                        className="uppercase hover:text-ink"
                      >
                        {h} {sort === "new" ? "↓" : sort === "old" ? "↑" : "↕"}
                      </button>
                    ) : h === "Supplier" ? (
                      <button type="button" title="Sort by name" onClick={() => setSort("name")} className="uppercase hover:text-ink">
                        {h}
                      </button>
                    ) : (
                      h
                    )}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="cursor-pointer border-b border-line/60 hover:bg-panel-2/60" onClick={() => setOpen(s.id)}>
                    <td className={`${CELL} max-w-[280px] font-medium`}>
                      <button type="button" className="text-left hover:underline">{s.name}</button>
                      {s.to_check > 0 && <Badge tone="warn" className="ml-2">To check</Badge>}
                    </td>
                    <td className={`${CELL} text-ink-2`}>{s.contact ?? "—"}</td>
                    <td className={`${CELL} max-w-[220px] truncate text-ink-2`} title={s.email ?? undefined}>{s.email ?? "—"}</td>
                    <td className={`${CELL} tnum max-w-[150px] truncate text-ink-2`} title={s.phone ?? undefined}>{s.phone ?? "—"}</td>
                    <td className={`${CELL} whitespace-nowrap text-ink-2`}>{s.country ? (COUNTRY[s.country] ?? s.country) : "—"}</td>
                    <td className={`${CELL} max-w-[160px] truncate text-ink-3`} title={s.brands.join(", ")}>{s.brands.join(", ") || "—"}</td>
                    <td className={`${CELL} tnum`}>{s.offers}</td>
                    <td className={`${CELL} tnum`}>{s.chosen || "—"}</td>
                    <td className={`${CELL} whitespace-nowrap text-ink-3`}>{date(s.last_offer)}</td>
                    <td className={`${CELL} max-w-[130px] truncate text-ink-2`} title={s.got_from.join(", ")}>{s.got_from.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <div className="px-6 py-6"><Empty icon={Store} title="Nothing matches" /></div>}
          </div>
        ) : tab === "items" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse">
              <thead><tr className="border-y border-line bg-panel-2">
                {["Item", "Brand", "Part number", "Unit price", "Qty", "Supplier", "Got from", "Date", "Delivery"].map((h) => <th key={h} className={HEAD}>{h}</th>)}
              </tr></thead>
              <tbody>
                {(items.data ?? []).map((i) => (
                  <tr key={i.id} className="border-b border-line/60 hover:bg-panel-2/60">
                    <td className={`${CELL} max-w-[340px]`}><span className="line-clamp-2">{i.description}</span></td>
                    <td className={`${CELL} text-ink-2`}>{i.brand ?? "—"}</td>
                    <td className={`${CELL} text-ink-2`}>{i.part_number ?? "—"}</td>
                    <td className={`${CELL} tnum max-w-[190px] font-medium`}>
                      <span className="whitespace-nowrap">{priced(i.unit_price, i.currency)}</span>
                      {i.chosen && <Badge tone="positive" className="ml-2">Chosen</Badge>}
                      {i.state === "check" && <Badge tone="warn" className="ml-2">To check</Badge>}
                    </td>
                    <td className={`${CELL} tnum max-w-[110px]`}>{i.quantity ?? "—"} {i.unit ?? ""}</td>
                    <td className={CELL}>
                      <button type="button" onClick={() => setOpen(i.supplier_id)} className="text-left text-accent-text hover:underline">{i.supplier}</button>
                    </td>
                    <td className={`${CELL} max-w-[130px] truncate text-ink-2`} title={i.got_from.join(", ")}>{i.got_from.join(", ") || "—"}</td>
                    <td className={`${CELL} whitespace-nowrap text-ink-3`}>{date(i.offered_at)}</td>
                    <td className={`${CELL} max-w-[150px] truncate text-ink-3`} title={i.delivery_time ?? undefined}>{i.delivery_time ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {items.data?.length === 0 && <div className="px-6 py-6"><Empty icon={Store} title="Nothing matches" /></div>}
          </div>
        ) : (
          <div className="divide-y divide-line border-t border-line">
            {(checks.data?.suppliers ?? []).map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[12.5px]">
                <span className="font-medium">{s.name}</span>
                <span className="flex-1 text-ink-3">{checks.data?.flags[s.id]?.join(". ")}</span>
                <Button size="sm" onClick={() => setOpen(s.id)}>Look</Button>
              </div>
            ))}
            {(checks.data?.offers ?? []).map((o) => (
              <div key={o.id} className="px-4 py-2">
                <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                  <button type="button" onClick={() => setOpen(o.supplier_id)} className="font-medium hover:underline">{o.supplier}</button>
                  <span className="tnum text-ink-3">{date(o.offered_at)} · {priced(o.total, o.currency)}{o.got_from.length > 0 && ` · from ${o.got_from.join(", ")}`}</span>
                  <OfferSource offer={o} />
                  <span className="flex-1 text-warn">{o.problems.join("; ")}</span>
                  <Button size="sm" onClick={() => right(o.id)}>It&apos;s right</Button>
                </div>
                <OfferItems offer={o} />
              </div>
            ))}
            {checks.data && !checks.data.offers.length && !checks.data.suppliers.length && (
              <div className="px-6 py-6"><Empty icon={Store} title="Nothing to check" /></div>
            )}
          </div>
        )}
      </Panel>
      {open && <SupplierModal key={open} id={open} all={everyone.data?.suppliers ?? all} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  );
}
