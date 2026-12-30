"use client";

import { Suspense } from "react";
import useSWR from "swr";
import { isPaper } from "@/lib/zoho";
import { PageHead } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Surface, UnderlineTabs } from "@/components/payroll/ui";
import { ContactTable } from "@/components/zoho/ContactTable";
import { ItemTable } from "@/components/zoho/ItemTable";
import { Overview } from "@/components/zoho/Overview";
import { PaperTable } from "@/components/zoho/PaperTable";
import { ReadAt } from "@/components/zoho/parts";
import { TABS, useZohoPlace } from "@/components/zoho/place";
import { RecordDrawer } from "@/components/zoho/RecordDrawer";
import { ZohoOnly } from "@/components/zoho/ZohoOnly";

/**
 * Zoho, in our own pages: customers, suppliers, orders, bills, quotes and
 * items, to read only. For the CEO and the super admins.
 */
export default function ZohoPage() {
  return (
    <ZohoOnly>
      {/* useSearchParams needs a Suspense boundary above it. */}
      <Suspense fallback={<PanelSkeleton lines={8} />}>
        <Zoho />
      </Suspense>
    </ZohoOnly>
  );
}

function Zoho() {
  const { tab, show, open, go } = useZohoPlace();
  const path =
    tab === "items" ? null : tab === "overview" ? "/zoho/overview" : isPaper(tab) ? `/zoho/papers/${tab}` : `/zoho/contacts/${tab}`;
  // Every list says when it was read; the overview's own answer is on the page already.
  const read = useSWR<{ read_at: string }>(path);
  return (
    <div className="space-y-3">
      <PageHead title="Zoho" eyebrow={TABS.find((t) => t.value === tab)!.label} />
      <Surface>
        <UnderlineTabs
          value={tab}
          options={TABS}
          onChange={(value) => go({ tab: value })}
          right={path && <ReadAt at={read.data?.read_at} path={path} />}
        />
        {tab === "overview" ? (
          <Overview go={go} />
        ) : tab === "items" ? (
          <ItemTable />
        ) : isPaper(tab) ? (
          <PaperTable key={tab} kind={tab} show={show} go={go} />
        ) : (
          <ContactTable key={tab} kind={tab} show={show} go={go} />
        )}
      </Surface>
      {open && <RecordDrawer key={`${open.kind}.${open.id}`} open={open} go={go} />}
    </div>
  );
}
