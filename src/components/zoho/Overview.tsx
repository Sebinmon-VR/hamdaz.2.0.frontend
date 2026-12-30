"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { amount, date, num } from "@/lib/format";
import { listNames, type Months, type Overview as OverviewData, type Sum } from "@/lib/zoho";
import { ErrorState, PanelSkeleton, Skeleton } from "@/components/ui/feedback";
import { Note, TD, TH } from "@/components/payroll/ui";
import { Aed, State } from "@/components/zoho/parts";
import type { Go, ZohoTab } from "@/components/zoho/place";

/** What is owed both ways, what is still to do, and the last twelve months. */
export function Overview({ go }: { go: Go }) {
  const { data, error, mutate } = useSWR<OverviewData>("/zoho/overview");
  if (error && !data) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (!data) return <PanelSkeleton lines={8} className="p-4" />;

  const figures: { label: string; sum: Sum | null; of: [string, string]; tab: ZohoTab; bad?: boolean }[] = [
    { label: "Customers owe us", sum: data.owed_to_us, of: ["customer", "customers"], tab: "customers" },
    { label: "We owe suppliers", sum: data.we_owe, of: ["supplier", "suppliers"], tab: "suppliers" },
    { label: "Bills to pay", sum: data.bills_unpaid, of: ["bill", "bills"], tab: "bills" },
    { label: "Of those, overdue", sum: data.bills_late, of: ["bill", "bills"], tab: "bills", bad: true },
    { label: "Orders to invoice", sum: data.to_invoice, of: ["order", "orders"], tab: "sales-orders" },
    { label: "Purchases not billed", sum: data.to_be_billed, of: ["order", "orders"], tab: "purchase-orders" },
  ];

  return (
    <>
      {data.missing.length > 0 && (
        <Note tone="warn">Zoho didn&rsquo;t give the {listNames(data.missing)} just now, so they are left out here.</Note>
      )}
      <div className="grid grid-cols-2 border-b border-line md:grid-cols-3 xl:grid-cols-6 xl:divide-x xl:divide-line">
        {figures.map((f) => (
          <button
            key={f.label}
            onClick={() => go({ tab: f.tab, show: f.bad ? "overdue" : "left" })}
            disabled={!f.sum}
            className="min-w-0 px-4 py-2.5 text-left transition hover:bg-panel-2/50"
          >
            <span className="block truncate text-[11px] uppercase tracking-wide text-ink-4">{f.label}</span>
            <span
              className={clsx("tnum mt-0.5 block truncate text-[15px] font-semibold", f.bad && f.sum?.count ? "text-danger" : "text-ink")}
            >
              {f.sum ? amount(f.sum.aed) : "—"}
            </span>
            <span className="tnum block truncate text-[12px] text-ink-3">
              {f.sum ? `AED, ${num(f.sum.count)} ${f.of[f.sum.count === 1 ? 0 : 1]}` : "Not given by Zoho"}
            </span>
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-2">
        <Block title="Customers who owe us most" onAll={() => go({ tab: "customers", show: "left" })}>
          {data.customers.map((c) => (
            <Item key={c.id} name={c.name} note={c.terms} onOpen={() => go({ open: { kind: "customers", id: c.id } })}>
              <Aed aed={c.left_aed} original={c.left} currency={c.currency} />
            </Item>
          ))}
        </Block>
        <Block title="Suppliers we owe most" onAll={() => go({ tab: "suppliers", show: "left" })}>
          {data.suppliers.map((c) => (
            <Item key={c.id} name={c.name} note={c.terms} onOpen={() => go({ open: { kind: "suppliers", id: c.id } })}>
              <Aed aed={c.left_aed} original={c.left} currency={c.currency} />
            </Item>
          ))}
        </Block>
        <Block title="Bills overdue longest" onAll={() => go({ tab: "bills", show: "overdue" })}>
          {data.late_bills.map((b) => (
            <Item
              key={b.id}
              name={b.who}
              note={<State paper={b} />}
              onOpen={() => go({ open: { kind: "bills", id: b.id } })}
            >
              <Aed aed={b.left_aed} original={b.left} currency={b.currency} />
            </Item>
          ))}
        </Block>
        <Block title="Largest orders to invoice" onAll={() => go({ tab: "sales-orders", show: "left" })}>
          {data.orders.map((o) => (
            <Item
              key={o.id}
              name={o.who}
              note={`${o.number}, ${date(o.date)}`}
              onOpen={() => go({ open: { kind: "sales-orders", id: o.id } })}
            >
              <Aed aed={o.left_aed} original={o.left} currency={o.currency} />
            </Item>
          ))}
        </Block>
      </div>

      <MonthTable />
    </>
  );
}

function Block({ title, onAll, children }: { title: string; onAll: () => void; children: ReactNode[] }) {
  return (
    <section className="min-w-0 border-b border-line lg:odd:border-r">
      <header className="flex items-center gap-2 px-4 pb-1 pt-3">
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        <button onClick={onAll} className="ml-auto text-[12px] text-accent-text hover:underline">
          See all
        </button>
      </header>
      {children.length ? (
        <ul className="pb-2">{children}</ul>
      ) : (
        <p className="px-4 pb-4 pt-2 text-[13px] text-ink-3">Nothing here.</p>
      )}
    </section>
  );
}

function Item({
  name,
  note,
  onOpen,
  children,
}: {
  name: string;
  note?: ReactNode;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        onClick={onOpen}
        className="flex w-full items-baseline gap-3 px-4 py-1.5 text-left text-[13px] transition hover:bg-panel-2/50"
      >
        {/* Side by side where there is room; on a phone the note goes under the name. */}
        <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
          <span className="min-w-0 truncate text-ink sm:flex-1" title={name}>
            {name}
          </span>
          {note && <span className="shrink-0 text-[12px] text-ink-3">{note}</span>}
        </span>
        <span className="tnum w-28 shrink-0 text-right font-medium text-ink">{children}</span>
      </button>
    </li>
  );
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

function MonthTable() {
  const { data, error } = useSWR<Months>("/zoho/months");
  const columns = [
    ["quotes", "Quotes made"],
    ["orders", "Orders received"],
    ["purchases", "Orders placed"],
    ["bills", "Bills received"],
  ] as const;
  const left = new Set((data?.missing ?? []).map((k) => ({ "sales-orders": "orders", "purchase-orders": "purchases" })[k] ?? k));
  return (
    <section>
      <h2 className="px-4 pb-2 pt-3 text-[13px] font-semibold text-ink">
        Month by month <span className="font-normal text-ink-3">in AED</span>
      </h2>
      {error && !data ? (
        <Note tone="warn">{error.message}</Note>
      ) : !data ? (
        <div className="space-y-2.5 px-4 pb-4 pt-1">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-3" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr>
                <th className={clsx(TH, "border-t")}>Month</th>
                {columns.map(([key, name]) => (
                  <th key={key} colSpan={2} className={clsx(TH, "border-t text-right")}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((m) => (
                <tr key={m.month}>
                  <td className={clsx(TD, "whitespace-nowrap text-ink")}>{MONTH.format(new Date(`${m.month}-01T12:00:00`))}</td>
                  {columns.map(([key]) =>
                    left.has(key) ? (
                      <td key={key} colSpan={2} className={clsx(TD, "text-right text-ink-4")}>
                        —
                      </td>
                    ) : (
                      [
                        <td key={`${key}-n`} className={clsx(TD, "tnum w-16 pr-0! text-right text-ink-4")}>
                          {num(m[key].count)}
                        </td>,
                        <td key={key} className={clsx(TD, "tnum w-36 text-right")}>
                          {amount(m[key].aed)}
                        </td>,
                      ]
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-4 py-2.5 text-[12px] text-ink-4">
        Void and cancelled ones are left out, and drafts too, except for quotes: ours stay drafts in Zoho after they are sent.
      </p>
    </section>
  );
}
