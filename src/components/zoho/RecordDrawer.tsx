"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { amount, date, isZero, num } from "@/lib/format";
import { PAPERS, isPaper, listNames, type ContactDetail, type PaperDetail, type PaperKind } from "@/lib/zoho";
import { ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { Drawer, DrawerSection } from "@/components/payroll/Drawer";
import { Note, TD, TH } from "@/components/payroll/ui";
import { Aed, State } from "@/components/zoho/parts";
import type { Go, Opened } from "@/components/zoho/place";

/** One record beside the list it was opened from. What it names opens here too. */
export function RecordDrawer({ open, go }: { open: Opened; go: Go }) {
  return isPaper(open.kind) ? (
    <PaperDrawer kind={open.kind} id={open.id} go={go} />
  ) : (
    <ContactDrawer kind={open.kind} id={open.id} go={go} />
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="flex gap-3 border-b border-line py-1.5 text-[13px]">
      <dt className="w-32 shrink-0 text-ink-4">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-ink">{children}</dd>
    </div>
  );
}

function PaperDrawer({ kind, id, go }: { kind: PaperKind; id: string; go: Go }) {
  const spec = PAPERS[kind];
  const { data: r, error, mutate } = useSWR<PaperDetail>(`/zoho/papers/${kind}/${id}`);
  const close = () => go({});
  const whose = spec.who === "Customer" ? "customers" : "suppliers";
  const done = r?.lines.some((l) => l.done !== null);
  const sums: [string, string | null, boolean?][] = r
    ? [
        ["Before VAT", r.sub_total],
        ["Discount", r.discount],
        ["Shipping", r.shipping],
        ["Adjustment", r.adjustment],
        ["VAT", r.tax],
        [`Total ${r.currency}`, r.total, true],
        ...(r.currency !== "AED" ? [["In AED", r.total_aed] as [string, string | null]] : []),
        ["Paid", r.paid],
        ...(spec.left && Number(r.left) > 0 ? [[spec.left, r.left, true] as [string, string, boolean]] : []),
      ]
    : [];
  return (
    <Drawer open wide onClose={close} title={r ? `${spec.one} ${r.number}` : spec.one} subtitle={r?.who}>
      {error && !r ? (
        <ErrorState error={error} onRetry={() => void mutate()} />
      ) : !r ? (
        <PanelSkeleton lines={6} />
      ) : (
        <>
          <dl className="mb-5 grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
            <Fact label={spec.who}>
              {r.who_id ? (
                <button className="text-left text-accent-text hover:underline" onClick={() => go({ open: { kind: whose, id: r.who_id! } })}>
                  {r.who}
                </button>
              ) : (
                r.who
              )}
            </Fact>
            <Fact label="Status">
              <State paper={r} />
            </Fact>
            <Fact label="Date">{r.date && date(r.date)}</Fact>
            <Fact label={spec.due ?? ""}>{r.due && date(r.due)}</Fact>
            <Fact label="Reference">{r.reference}</Fact>
            <Fact label="Payment terms">{r.terms}</Fact>
            <Fact label={spec.by ?? ""}>{r.by}</Fact>
          </dl>

          <DrawerSection title={r.lines.length === 1 ? "1 line" : `${num(r.lines.length)} lines`}>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[620px] text-[13px]">
                <thead>
                  <tr>
                    <th className={clsx(TH, "border-t pl-5!")}>Item</th>
                    <th className={clsx(TH, "border-t text-right")}>Quantity</th>
                    {done && <th className={clsx(TH, "border-t text-right")}>{kind === "sales-orders" ? "Invoiced" : "Billed"}</th>}
                    <th className={clsx(TH, "border-t text-right")}>Price</th>
                    <th className={clsx(TH, "border-t pr-5! text-right")}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {r.lines.map((l, i) => (
                    <tr key={i} className="align-top">
                      <td className={clsx(TD, "pl-5!")}>
                        <span className="text-ink">{l.name}</span>
                        {l.description && l.description !== l.name && (
                          <span className="block whitespace-pre-line text-[12px] text-ink-3">{l.description}</span>
                        )}
                      </td>
                      <td className={clsx(TD, "tnum whitespace-nowrap text-right")}>
                        {num(l.quantity)} {l.unit}
                      </td>
                      {done && <td className={clsx(TD, "tnum text-right text-ink-3")}>{num(l.done)}</td>}
                      <td className={clsx(TD, "tnum text-right")}>{amount(l.rate)}</td>
                      <td className={clsx(TD, "tnum pr-5! text-right")}>{amount(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="ml-auto mt-3 w-full max-w-xs text-[13px]">
              {sums.map(([label, value, strong]) =>
                value === null ? null : (
                  <div key={label} className={clsx("tnum flex justify-between gap-4 py-1", strong ? "font-semibold text-ink" : "text-ink-3")}>
                    <dt>{label}</dt>
                    <dd>{amount(value)}</dd>
                  </div>
                ),
              )}
            </dl>
          </DrawerSection>

          {r.linked.length > 0 && (
            <DrawerSection title="Goes with">
              <ul className="-mx-5 border-t border-line">
                {r.linked.map((x) => (
                  <li key={`${x.kind}${x.id}`} className="border-b border-line">
                    <button
                      onClick={() => go({ open: { kind: x.kind, id: x.id } })}
                      className="flex w-full items-baseline gap-3 px-5 py-2 text-left text-[13px] transition hover:bg-panel-2/50"
                    >
                      <span className="font-medium text-ink">
                        {PAPERS[x.kind].one} {x.number}
                      </span>
                      <span className="text-ink-3">{x.date && date(x.date)}</span>
                      <span className="text-ink-3">{x.label}</span>
                      <span className="tnum ml-auto">{x.total && amount(x.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </DrawerSection>
          )}
          {r.notes && (
            <DrawerSection title="Notes">
              <p className="whitespace-pre-line text-[13px] text-ink-2">{r.notes}</p>
            </DrawerSection>
          )}
        </>
      )}
    </Drawer>
  );
}

function ContactDrawer({ kind, id, go }: { kind: "customers" | "suppliers"; id: string; go: Go }) {
  const { data: c, error, mutate } = useSWR<ContactDetail>(`/zoho/contacts/${kind}/${id}`);
  return (
    <Drawer open wide onClose={() => go({})} title={c?.name ?? (kind === "customers" ? "Customer" : "Supplier")} subtitle={c?.person}>
      {error && !c ? (
        <ErrorState error={error} onRetry={() => void mutate()} />
      ) : !c ? (
        <PanelSkeleton lines={6} />
      ) : (
        <>
          <dl className="mb-5 grid border-t border-line sm:grid-cols-2 sm:gap-x-8">
            <Fact label={kind === "customers" ? "Owes us" : "We owe"}>
              <b className="tnum font-semibold">
                {isZero(c.left) ? "Nothing" : amount(c.left, c.currency)}
              </b>
              {c.currency !== "AED" && !isZero(c.left) && c.left_aed !== null && (
                <span className="tnum text-ink-3"> ({amount(c.left_aed, "AED")})</span>
              )}
            </Fact>
            <Fact label="Payment terms">{c.terms}</Fact>
            <Fact label="Unused credit">{!isZero(c.credit_aed) && amount(c.credit_aed, "AED")}</Fact>
            <Fact label="Email">
              {c.email && (
                <a className="text-accent-text hover:underline" href={`mailto:${c.email}`}>
                  {c.email}
                </a>
              )}
            </Fact>
            <Fact label="Phone">{c.phone}</Fact>
          </dl>
          {c.missing.length > 0 && <Note tone="warn">Zoho didn&rsquo;t give the {listNames(c.missing)} just now.</Note>}
          {c.groups.length === 0 && c.missing.length === 0 && (
            <p className="py-6 text-[13px] text-ink-3">No orders, bills or quotes with them in Zoho.</p>
          )}
          {c.groups.map((g) => (
            <DrawerSection key={g.kind} title={`${num(g.count)} ${(g.count === 1 ? PAPERS[g.kind].one : g.label).toLowerCase()}`} hint={amount(g.total_aed, "AED")}>
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[560px] border-t border-line text-[13px]">
                  <tbody>
                    {g.rows.map((r) => (
                      <tr key={r.id} onClick={() => go({ open: { kind: g.kind, id: r.id } })} className="cursor-pointer hover:bg-panel-2/50">
                        <td className={clsx(TD, "w-36 whitespace-nowrap pl-5!")}>
                          <button className="font-medium text-ink hover:underline">{r.number}</button>
                        </td>
                        <td className={clsx(TD, "w-28 whitespace-nowrap text-ink-3")}>{date(r.date)}</td>
                        <td className={clsx(TD, "max-w-56 truncate text-ink-3")}>{r.reference ?? ""}</td>
                        <td className={TD}>
                          <State paper={r} />
                        </td>
                        <td className={clsx(TD, "tnum whitespace-nowrap pr-5! text-right")}>
                          <Aed aed={r.total_aed} original={r.total} currency={r.currency} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {g.count > g.rows.length && (
                <p className="pt-2 text-[12px] text-ink-4">The newest {g.rows.length} are shown.</p>
              )}
            </DrawerSection>
          ))}
        </>
      )}
    </Drawer>
  );
}
