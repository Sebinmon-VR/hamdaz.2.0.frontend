"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { api } from "@/lib/api";
import { date } from "@/lib/format";
import { priced, type SupplierFull, type SupplierOffer, type SupplierRow } from "@/lib/suppliers";
import { Badge } from "@/components/ui/primitives";
import { Button, Input, Select } from "@/components/ui/controls";
import { ErrorState, InlineNotice, Modal, RowsSkeleton } from "@/components/ui/feedback";

const HEAD = "micro px-3 py-2 text-left font-medium text-ink-4";
const CELL = "px-3 py-1.5 text-[12.5px] align-top";

/** Where a quote came from, as a link to it. */
export function OfferSource({ offer }: { offer: SupplierOffer }) {
  return (
    <span className="flex flex-wrap gap-x-2">
      {offer.quote_request_id && (
        <Link href={`/quote-requests/${offer.quote_request_id}`} className="text-accent-text hover:underline">
          Costing
        </Link>
      )}
      {offer.web_link && (
        <a href={offer.web_link} target="_blank" rel="noreferrer" className="text-accent-text hover:underline">
          Email
        </a>
      )}
    </span>
  );
}

export function OfferItems({ offer }: { offer: SupplierOffer }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        {offer.items.map((i, n) => (
          <tr key={n} className="border-b border-line/40 last:border-0">
            <td className={`${CELL} max-w-[380px] text-ink-2`}>{i.description}</td>
            <td className={`${CELL} text-ink-3`}>{[i.brand, i.part_number].filter(Boolean).join(" · ") || "—"}</td>
            <td className={`${CELL} tnum text-right`}>{i.quantity ?? "—"} {i.unit ?? ""}</td>
            <td className={`${CELL} tnum whitespace-nowrap text-right`}>{priced(i.unit_price, offer.currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One supplier: its details (each says where it was read), and every quote. */
export function SupplierModal({
  id,
  all,
  onClose,
  onChanged,
}: {
  id: string;
  all: SupplierRow[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const { data, error, mutate } = useSWR<SupplierFull>(`/suppliers/${id}`, { revalidateOnFocus: false });
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setInto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function run(job: () => Promise<unknown>, close = false) {
    setBusy(true);
    setFailed(null);
    try {
      await job();
      onChanged();
      if (close) onClose();
      else await mutate();
      return true;
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That didn't work.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  // The flag names the other company, so it is already picked.
  const likely = all.find((s) => s.id !== id && data?.flags.some((f) => f.text.endsWith(` as ${s.name}`)));
  const into = picked ?? likely?.id ?? "";
  const text = (v: string | string[] | null) => (Array.isArray(v) ? v.join(", ") : (v ?? ""));

  async function save() {
    if (!data || !draft) return;
    const details: Record<string, string> = {};
    for (const d of data.details) {
      if (draft[d.key] !== undefined && draft[d.key] !== text(d.value)) details[d.key] = draft[d.key];
    }
    const name = draft.name?.trim();
    const done = await run(() =>
      api.patch(`/suppliers/${id}`, { ...(name && name !== data.name ? { name } : {}), details }),
    );
    if (done) setDraft(null);
  }

  return (
    <Modal
      open
      onClose={onClose}
      width="lg"
      title={data?.name ?? "Supplier"}
      description={data?.aliases.length ? `Also seen as ${data.aliases.join(", ")}` : undefined}
      footer={
        data &&
        (draft ? (
          <>
            <Button size="sm" onClick={() => setDraft(null)}>Cancel</Button>
            <Button size="sm" variant="accent" loading={busy} onClick={save}>Save</Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => run(() => api.patch(`/suppliers/${id}`, { is_supplier: false }), true)}
            >
              Not a supplier
            </Button>
            <Button size="sm" variant="accent" onClick={() => setDraft({ name: data.name })}>Edit details</Button>
          </>
        ))
      }
    >
      {error ? (
        <ErrorState error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <RowsSkeleton rows={6} />
      ) : (
        <div className="space-y-4">
          {failed && <InlineNotice tone="danger">{failed}</InlineNotice>}
          {data.flags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3 text-[12.5px]">
              <span className="text-warn">{data.flags.map((f) => f.text).join(". ")}</span>
              <Select value={into} onChange={(e) => setInto(e.target.value)} className="h-8 max-w-[260px] py-0 text-[12px]">
                <option value="">Same company as…</option>
                {all.filter((s) => s.id !== id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
              <Button
                size="sm"
                disabled={!into || busy}
                onClick={() => run(() => api.post(`/suppliers/${id}/merge`, { into_id: into }), true)}
              >
                Merge
              </Button>
              <Button size="sm" disabled={busy} onClick={() => run(() => api.patch(`/suppliers/${id}`, { clear_flags: true }))}>
                It&apos;s fine
              </Button>
            </div>
          )}
          <dl className="grid gap-x-6 sm:grid-cols-2">
            {draft && (
              <div className="flex items-center gap-3 border-b border-line/60 py-1.5 sm:col-span-2">
                <dt className="w-32 shrink-0 text-[12px] text-ink-3">Name</dt>
                <Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-8 text-[12.5px]" />
              </div>
            )}
            {data.details
              .filter((d) => draft || text(d.value))
              .map((d) => (
                <div key={d.key} className="flex items-center gap-3 border-b border-line/60 py-1.5">
                  <dt className="w-32 shrink-0 text-[12px] text-ink-3">{d.label}</dt>
                  {draft ? (
                    <Input
                      value={draft[d.key] ?? text(d.value)}
                      onChange={(e) => setDraft({ ...draft, [d.key]: e.target.value })}
                      className="h-8 text-[12.5px]"
                    />
                  ) : (
                    <dd className="min-w-0 break-words text-[12.5px]">
                      {text(d.value)}
                      {d.source === "person" && <span className="ml-2 text-[11px] text-positive">confirmed</span>}
                    </dd>
                  )}
                </div>
              ))}
          </dl>
          {data.bank_hidden && (
            <p className="text-[12px] text-ink-3">Bank details are kept, and shown to approvers and managers only.</p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="border-y border-line bg-panel-2">
                  {["Date", "Quote", "For", "Items", "Total", "Got from", ""].map((h) => <th key={h} className={HEAD}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.offers.map((o) => (
                  <Fragment key={o.id}>
                    <tr className="cursor-pointer border-b border-line/60 hover:bg-panel-2/60" onClick={() => setOpen(open === o.id ? null : o.id)}>
                      <td className={`${CELL} whitespace-nowrap`}>{date(o.offered_at)}</td>
                      <td className={CELL}>
                        {o.quote_number ?? "—"}
                        {o.chosen && <Badge tone="positive" className="ml-2">Chosen</Badge>}
                        {o.state === "check" && <Badge tone="warn" className="ml-2" title={o.problems.join("; ")}>To check</Badge>}
                      </td>
                      <td className={`${CELL} max-w-[260px] truncate text-ink-3`}>{o.reference ?? o.subject ?? "—"}</td>
                      <td className={`${CELL} tnum`}>{o.items.length}</td>
                      <td className={`${CELL} tnum whitespace-nowrap`}>{priced(o.total, o.currency)}</td>
                      <td className={`${CELL} text-ink-2`}>{o.got_from.join(", ") || "—"}</td>
                      <td className={CELL} onClick={(e) => e.stopPropagation()}><OfferSource offer={o} /></td>
                    </tr>
                    {open === o.id && (
                      <tr className="border-b border-line/60"><td colSpan={7} className="px-3 pb-2"><OfferItems offer={o} /></td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
