"use client";

import { useCallback, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useSession } from "@/lib/session";
import { PageHead } from "@/components/ui/primitives";
import { Empty } from "@/components/ui/feedback";
import type { ChatFocus } from "@/components/itsupport/ChatViewer";
import { LookBackPanel, MailsPanel, QuoteChatsPanel, SettingsPanel } from "@/components/quotewatch/QuoteWatchPanels";

/**
 * The quote watch, for a super admin: the mail suppliers send to the Presale
 * team's inboxes, each sorted (quote, regret, question …) and matched to the
 * task it is for. The backend refuses all of it to anybody else as well.
 */
export default function QuoteWatchPage() {
  const session = useSession();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  // A name under "Sent to" opens that person's chat with IT Support below.
  const [focus, setFocus] = useState<ChatFocus | null>(null);
  const chatsRef = useRef<HTMLDivElement>(null);
  const openChat = useCallback((email: string) => {
    setFocus((f) => ({ email, n: (f?.n ?? 0) + 1 }));
    chatsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  if (!session.roles.is_super_admin) {
    return (
      <Empty
        icon={ShieldCheck}
        title="Super admins only"
        body="The quote watch reads the Presale team's inboxes, so it is kept to super admins."
      />
    );
  }
  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="Administration"
        title="Quote watch"
        lead="Finds supplier quotes in the Presale team's inboxes, matches each to its task, and sends it to Teams with a costing question."
      />
      <SettingsPanel />
      <LookBackPanel onDone={refresh} />
      <MailsPanel refreshKey={refreshKey} onOpenChat={openChat} />
      <div ref={chatsRef} className="scroll-mt-4">
        <QuoteChatsPanel focus={focus} />
      </div>
    </div>
  );
}
