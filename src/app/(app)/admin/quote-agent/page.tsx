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
 * The agent's switches, for a super admin: on or off everywhere, and its AI.
 * The backend refuses the change to anybody else as well.
 */
export default function QuoteAgentAdminPage() {
  const session = useSession();
  const { data, error, isLoading, mutate } = useSWR<QuoteAgentSettingsOut>("/quote-requests/agent-settings", {
    revalidateOnFocus: false,
  });
  const change = useAction(async (patch: { enabled?: boolean; ai_enabled?: boolean }) => {
    const next = await api.put<QuoteAgentSettingsOut>("/quote-requests/agent-settings", patch);
    await mutate(next, { revalidate: false });
  });

  if (!session.roles.is_super_admin) {
    return (
      <Empty
        icon={ShieldCheck}
        title="Super admins only"
        body="Switching the agent on or off is kept to super admins."
      />
    );
  }
  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="Administration"
        title="Agent"
        lead="The round agent icon on every page: on a quote it reads the supplier's quote, asks and fills the page; on any other page it reads what's on screen, answers, and does what's asked there. Switch it off here for everyone if it goes wrong."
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
              title="Agent"
              hint={data.updated_at ? `Last switched ${dateTime(data.updated_at)}${data.updated_by_name ? ` by ${data.updated_by_name}` : ""}` : "Never switched: on by default"}
              action={<span className="flex gap-1.5"><Badge tone={data.enabled ? "positive" : "danger"}>{data.enabled ? "On" : "Off"}</Badge>{data.enabled && <Badge tone={data.ai_enabled ? "positive" : "neutral"}>{data.ai_enabled ? "AI on" : "Rules only"}</Badge>}</span>}
            />
          </div>
          <div className="p-4">
            <Toggle
              checked={data.enabled}
              disabled={change.pending}
              onChange={(next) => change.run({ enabled: next })}
              label="Show the agent"
              hint="Off: the agent's icon and “Fill with the agent” disappear from every page within a minute. A fill already running finishes first. Nothing else changes, and nothing the agent saved is undone."
            />
            {change.error && <InlineNotice tone="danger" className="mt-3">{change.error}</InlineNotice>}
          </div>
          <div className="p-4">
            <Toggle
              checked={data.ai_enabled}
              disabled={change.pending || !data.enabled}
              onChange={(next) => change.run({ ai_enabled: next })}
              label="Understand typed messages with AI (needed for the agent on pages other than quotes)"
              hint="On: what people type goes to a text model with the conversation and what is on their screen (on a quote: its figures, lines and supplier terms), so it follows plain language and words like “it” and “that”. Free models answer first (Groq, Cerebras); Claude Haiku 5.5 only when they don't. Pages with pay or personal HR records are never sent. It only opens pages the person's own menu offers, and never presses anything that sends, approves, deletes or pays. Quote calls are recorded in the quote's AI usage; others in the server log. Off: the icon shows on quotes only, keeping to its fixed rules, at no cost."
            />
          </div>
          <dl className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-4 gap-y-2 p-4 text-[12.5px]">
            <dt className="text-ink-3">On any other page</dt>
            <dd>Reads what the person sees, answers about it, points the way, presses buttons, fills forms and saves, and opens other pages from their own menu. Typed changes can be undone.</dd>
            <dt className="text-ink-3">On a quote</dt>
            <dd>Reads the supplier&apos;s quote with the page&apos;s own reader, asks the questions, prices the lines through the supplier comparison, and types freight, duty, charges, delivery and validity into the page&apos;s own fields, then saves.</dd>
            <dt className="text-ink-3">After filling</dt>
            <dd>An icon on the page: answers questions about the quote and makes changes on request, each one can be undone. Each person&apos;s conversation is kept per quote in their own browser, and the chat can be widened to half the screen.</dd>
            <dt className="text-ink-3">What it never does</dt>
            <dd>Send a quote for approval, approve one, or write to Zoho. Without the AI switch it uses no AI model.</dd>
          </dl>
        </Panel>
      )}
    </div>
  );
}
