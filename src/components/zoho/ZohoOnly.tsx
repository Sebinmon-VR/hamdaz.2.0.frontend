"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useSession } from "@/lib/session";
import { canSeeZoho } from "@/lib/zoho";
import { Empty } from "@/components/ui/feedback";

/** The backend is the boundary; this only says why before it refuses. */
export function ZohoOnly({ children }: { children: ReactNode }) {
  const session = useSession();
  if (canSeeZoho(session)) return <>{children}</>;
  return (
    <Empty
      icon={ShieldAlert}
      title="Zoho is restricted"
      body="Only the CEO and the super admins open these pages."
    />
  );
}
