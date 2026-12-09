"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { BellRing, Globe, Plus, RotateCcw, Trash2 } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { dateTime, relative } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { WebsiteEnquiryPage, WebsiteEnquirySettingsOut, WebsiteEnquiryStatus } from "@/lib/types";
import { PageHead, Panel } from "@/components/ui/primitives";
import { PillRail, SearchInput } from "@/components/ui/controls";
import { Empty, ErrorState, RowsSkeleton } from "@/components/ui/feedback";
import { STATUSES, StatusBadge } from "@/components/website/badges";
import { SETTINGS_KEY, WhoIsTold } from "@/components/website/WhoIsTold";
import { AddEnquiry } from "@/components/website/AddEnquiry";
import { Btn } from "@/components/payroll/ui";

/** "deleted" is the bin: deleted enquiries, kept until restored. */
type Filter = WebsiteEnquiryStatus | "all" | "deleted";

/**
 * What came in through the contact form on hamdaz.com, newest first.
 *
 * Searched and filtered by the backend rather than here: the list is paged, so
 * filtering a page in the browser would only ever search the newest fifty.
 * The counts on the filter come back with every page, whatever is selected, so
 * "New 3" stays true while you are looking at something else.
 */
export default function WebsiteEnquiriesPage() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [telling, setTelling] = useState(false);
  const [adding, setAdding] = useState(false);
  const q = useDebounced(search.trim());
  const told = useSWR<WebsiteEnquirySettingsOut>(SETTINGS_KEY);
  const toldCount = told.data?.recipient_ids.length;

  const key = withQuery("/website-enquiries", {
    status: filter === "all" || filter === "deleted" ? undefined : filter,
    bin: filter === "deleted" ? true : undefined,
    q: q || undefined,
    limit: 200,
  });
  const { data, error, isLoading, mutate } = useSWR<WebsiteEnquiryPage>(key, { revalidateOnFocus: true });

  const total = data ? Object.entries(data.counts).reduce((a, [k, n]) => (k === "deleted" ? a : a + n), 0) : undefined;
  const binned = filter === "deleted";
  // To the bin, or back out of it; the row leaves this view either way.
  async function move(id: string) {
    await (binned ? api.post(`/website-enquiries/${id}/restore`) : api.del(`/website-enquiries/${id}`));
    await mutate();
  }
  const rows = data?.enquiries ?? [];

  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="Sales"
        title="Website enquiries"
        count={total}
        lead="Messages from the contact form on hamdaz.com, and any added by hand. Take one on, then move it along."
        actions={
          <>
          <Btn icon={Plus} onClick={() => setAdding(true)}>Add enquiry</Btn>
          <Btn icon={BellRing} onClick={() => setTelling(true)} className={toldCount === 0 ? "text-warn!" : undefined}>
            Who&apos;s told{toldCount === undefined ? "" : toldCount === 0 ? " · nobody" : ` · ${toldCount}`}
          </Btn>
          </>
        }
      />
      <AddEnquiry open={adding} onClose={() => setAdding(false)} onAdded={() => mutate()} />
      <WhoIsTold
        open={telling}
        onClose={() => {
          setTelling(false);
          told.mutate();
        }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <PillRail
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Everything", count: total },
            ...STATUSES.map((s) => ({ value: s.value, label: s.label, count: data?.counts[s.value] })),
            { value: "deleted", label: "Deleted", count: data?.counts.deleted },
          ]}
        />
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Name, email, company or message"
          className="min-w-[220px] flex-1"
        />
      </div>

      <Panel className="overflow-hidden">
        {error ? (
          <ErrorState error={error} onRetry={() => mutate()} />
        ) : isLoading && !data ? (
          <RowsSkeleton rows={6} />
        ) : rows.length === 0 ? (
          <div className="p-6">
            <Empty
              icon={Globe}
              title={binned ? "The bin is empty" : q || filter !== "all" ? "Nothing matches" : "No enquiries yet"}
              body={
                binned
                  ? "Deleted enquiries wait here until somebody restores them."
                  : q || filter !== "all"
                  ? "Nothing in this filter."
                  : "Messages sent through the contact form on hamdaz.com arrive here, and everyone who can see this page is told."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse">
              <thead>
                <tr className="border-b border-line bg-panel-2">
                  {["Received", "From", "Company", "Interested in", "Status", "Assigned", ""].map((h) => (
                    <th key={h} className="micro px-5 py-2 text-left font-medium text-ink-4">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr
                    key={e.id}
                    // The whole row opens the enquiry, not only the name; the name stays a
                    // real link for the keyboard, a new tab and screen readers.
                    onClick={(ev) => {
                      if ((ev.target as HTMLElement).closest("a")) return;
                      router.push(`/website-enquiries/${e.id}`);
                    }}
                    className="cursor-pointer border-b border-line/60 align-top hover:bg-panel-2/60"
                  >
                    <td className="whitespace-nowrap px-5 py-2.5 text-[12px] text-ink-3" title={dateTime(e.created_at)}>
                      {relative(e.created_at)}
                    </td>
                    <td className="max-w-[340px] px-5 py-2.5 text-[12.5px]">
                      <Link href={`/website-enquiries/${e.id}`} className="font-medium text-ink hover:underline">
                        {e.name}
                      </Link>
                      <p className="mt-0.5 truncate text-[12px] text-ink-3">{e.preview}</p>
                    </td>
                    <td className="px-5 py-2.5 text-[12.5px] text-ink-2">{e.company ?? "—"}</td>
                    <td className="max-w-[240px] px-5 py-2.5 text-[12px] text-ink-3">
                      {e.topics.length ? e.topics.join(", ") : "—"}
                    </td>
                    <td className="px-5 py-2.5">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="px-5 py-2.5 text-[12.5px] text-ink-2">{e.assigned_to?.name ?? "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        title={binned ? "Restore" : "Delete (to the bin)"}
                        aria-label={binned ? `Restore ${e.name}` : `Delete ${e.name}`}
                        onClick={(ev) => { ev.stopPropagation(); void move(e.id); }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-ink-4 hover:bg-panel-3 hover:text-ink"
                      >
                        {binned ? <><RotateCcw className="size-3.5" /> Restore</> : <Trash2 className="size-3.5" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
