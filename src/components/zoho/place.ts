"use client";

import { useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ContactKind, PaperKind } from "@/lib/zoho";

/**
 * Where you are in Zoho, kept in the address: the tab, how its list is
 * narrowed, and the record open beside it. So the back button closes a record
 * or returns to the one it was opened from, and a link lands on the same thing.
 */
export type ZohoTab = "overview" | ContactKind | PaperKind | "items";

export const TABS: { value: ZohoTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "customers", label: "Customers" },
  { value: "suppliers", label: "Suppliers" },
  { value: "sales-orders", label: "Sales orders" },
  { value: "purchase-orders", label: "Purchase orders" },
  { value: "bills", label: "Bills" },
  { value: "quotes", label: "Quotes" },
  { value: "delivery-notes", label: "Delivery notes" },
  { value: "items", label: "Items" },
];

/** A record of any list, open beside the one on the page. */
export interface Opened {
  kind: ContactKind | PaperKind;
  id: string;
}

export interface Place {
  tab: ZohoTab;
  show: string;
  open: Opened | null;
}

export type Go = (next: Partial<Place>) => void;

export function useZohoPlace(): Place & { go: Go } {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("tab");
  const tab = TABS.find((t) => t.value === raw)?.value ?? "overview";
  const show = params.get("show") ?? "";
  const opened = params.get("open") ?? "";

  const open = useMemo<Opened | null>(() => {
    const [, kind, id] = /^([a-z-]+)\.(\d+)$/.exec(opened) ?? [];
    return kind && TABS.some((t) => t.value === kind) && kind !== "overview" && kind !== "items"
      ? { kind: kind as Opened["kind"], id }
      : null;
  }, [opened]);

  const go = useCallback<Go>(
    (next) => {
      const q = new URLSearchParams();
      const to = next.tab ?? tab;
      if (to !== "overview") q.set("tab", to);
      // How a list is narrowed belongs to that list, so another tab starts whole.
      const narrowed = next.show ?? (next.tab && next.tab !== tab ? "" : show);
      if (narrowed) q.set("show", narrowed);
      if (next.open) q.set("open", `${next.open.kind}.${next.open.id}`);
      const query = q.toString();
      router.push(query ? `/zoho?${query}` : "/zoho", { scroll: false });
    },
    [router, tab, show],
  );

  return { tab, show, open, go };
}
