"use client";

import useSWR from "swr";
import { ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { QuoteAgentSettingsOut } from "@/lib/types";
import { Badge, PageHead, Panel, PanelHead } from "@/components/ui/primitives";
import { Toggle } from "@/components/ui/controls";
import { Empty, ErrorState, InlineNotice, PanelSkeleton } from "@/components/ui/feedback";

/**
 * The quote agent's switch, for a super admin: on or off on every quote page.
 * The backend refuses the change to anybody else as well.
 */
export default function QuoteAgentAdminPage() {
  const session = useSession();
  const { data, error, isLoading, mutate } = useSWR<QuoteAgentSettingsOut>("/quote-requests/agent-settings", {
    revalidateOnFocus: false,
  });
  const change = useAction(async (enabled: boolean) => {
    const next = await api.put<QuoteAgentSettingsOut>("/quote-requests/agent-settings", { enabled });
    await mutate(next, { revalidate: false });
  });

  if (!session.roles.is_super_admin) {
    return (
      <Empty
        icon={ShieldCheck}
        title="Super admins only"
        body="Switching the quote agent on or off is kept to super admins."
      />
    );
  }
  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="Administration"
        title="Quote agent"
        lead="The agent on the quote page that reads a supplier's quote, asks what the quote needs decided, and fills the page. Switch it off here for everyone if it goes wrong."
      />
      {isLoading ? (
        <PanelSkeleton />
      ) : error || !data ? (
        <div className="space-y-3">
          <InlineNotice tone="warn">
            The switch could not be read. Until it can, the agent stays hidden on every quote page. If the backend is new,
            the migration for this setting may not have been run yet.
          </InlineNotice>
          <ErrorState error={error ?? "No answer from the server."} onRetry={() => void mutate()} />
        </div>
      ) : (
        <Panel className="divide-y divide-line">
          <div className="p-4">
            <PanelHead
              title="Quote agent"
              hint={data.updated_at ? `Last switched ${dateTime(data.updated_at)}${data.updated_by_name ? ` by ${data.updated_by_name}` : ""}` : "Never switched: on by default"}
              action={<Badge tone={data.enabled ? "positive" : "danger"}>{data.enabled ? "On" : "Off"}</Badge>}
            />
          </div>
          <div className="p-4">
            <Toggle
              checked={data.enabled}
              disabled={change.pending}
              onChange={(next) => change.run(next)}
              label="Show the agent on quote pages"
              hint="Off: the “Fill with the agent” button and the agent's icon disappear from every quote page within a minute. A fill already running finishes first. Nothing else on a quote changes, and nothing the agent saved is undone."
            />
            {change.error && <InlineNotice tone="danger" className="mt-3">{change.error}</InlineNotice>}
          </div>
          <dl className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-4 gap-y-2 p-4 text-[12.5px]">
            <dt className="text-ink-3">What it does</dt>
            <dd>Reads the supplier&apos;s quote with the page&apos;s own reader, asks the questions, prices the lines through the supplier comparison, and types freight, duty, charges, delivery and validity into the page&apos;s own fields, then saves.</dd>
            <dt className="text-ink-3">After filling</dt>
            <dd>An icon on the page: answers questions about the quote and makes changes on request, each one can be undone.</dd>
            <dt className="text-ink-3">What it never does</dt>
            <dd>Send a quote for approval, approve one, or write to Zoho. It uses no AI model.</dd>
          </dl>
        </Panel>
      )}
    </div>
  );
}
