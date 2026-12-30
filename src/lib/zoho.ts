/** The Zoho pages: the company's Zoho figures in our own app, to read only. */

import type { Session } from "@/lib/session";

/** The backend checks the same two roles on every route (`app/books/access.py`). */
export function canSeeZoho(session: Session): boolean {
  return session.roles.role_keys.some((key) => key === "super_admin" || key === "ceo");
}

export type PaperKind = "sales-orders" | "purchase-orders" | "bills" | "quotes" | "delivery-notes";
export type ContactKind = "customers" | "suppliers";
export type Tone = "good" | "warn" | "bad" | "plain";

/** Amounts are exact decimals, so they stay strings. `*_aed` is null where Zoho has no rate. */
export interface Paper {
  id: string;
  number: string;
  reference: string | null;
  who: string;
  who_id: string | null;
  date: string | null;
  due: string | null;
  status: string;
  label: string;
  tone: Tone;
  late: number;
  currency: string;
  total: string;
  total_aed: string | null;
  left: string;
  left_aed: string | null;
  by: string | null;
}

export interface Contact {
  id: string;
  name: string;
  person: string | null;
  email: string | null;
  phone: string | null;
  terms: string | null;
  active: boolean;
  currency: string;
  left: string;
  left_aed: string | null;
  credit_aed: string;
}

export interface Item {
  id: string;
  name: string;
  description: string | null;
  unit: string | null;
  active: boolean;
  sell: string | null;
  buy: string | null;
  tax: string | null;
}

export interface Choice {
  key: string;
  label: string;
  count: number;
}

interface Listing<T> {
  rows: T[];
  count: number;
  page: number;
  pages: number;
  choices: Choice[];
  left_aed: string;
  unpriced: number;
  read_at: string;
}
export type Papers = Listing<Paper> & { total_aed: string };
export type Contacts = Listing<Contact>;
export interface Items {
  rows: Item[];
  page: number;
  more: boolean;
}

export interface PaperDetail extends Paper {
  lines: {
    name: string;
    description: string | null;
    quantity: number | null;
    unit: string | null;
    rate: string | null;
    amount: string | null;
    done: number | null;
  }[];
  sub_total: string | null;
  discount: string | null;
  shipping: string | null;
  adjustment: string | null;
  tax: string | null;
  paid: string | null;
  terms: string | null;
  notes: string | null;
  linked: {
    kind: PaperKind;
    id: string;
    number: string;
    date: string | null;
    label: string | null;
    total: string | null;
  }[];
}

export interface ContactDetail extends Contact {
  groups: { kind: PaperKind; label: string; count: number; total_aed: string; rows: Paper[] }[];
  missing: string[];
}

export interface Sum {
  count: number;
  aed: string;
}

export interface Overview {
  owed_to_us: Sum | null;
  we_owe: Sum | null;
  bills_unpaid: Sum | null;
  bills_late: Sum | null;
  to_invoice: Sum | null;
  to_be_billed: Sum | null;
  customers: Contact[];
  suppliers: Contact[];
  late_bills: Paper[];
  orders: Paper[];
  missing: string[];
  unpriced: number;
  read_at: string;
}

export interface Months {
  rows: { month: string; quotes: Sum; orders: Sum; purchases: Sum; bills: Sum }[];
  missing: string[];
  read_at: string;
}

/** What each kind of paper is called, and what its columns are. */
export const PAPERS: Record<
  PaperKind,
  { one: string; many: string; who: "Customer" | "Supplier"; due: string | null; left: string | null; by: string | null }
> = {
  "sales-orders": { one: "Sales order", many: "Sales orders", who: "Customer", due: "Delivery", left: "To invoice", by: "Salesperson" },
  "purchase-orders": { one: "Purchase order", many: "Purchase orders", who: "Supplier", due: "Delivery", left: null, by: "Raised by" },
  bills: { one: "Bill", many: "Bills", who: "Supplier", due: "Due", left: "To pay", by: null },
  quotes: { one: "Quote", many: "Quotes", who: "Customer", due: "Valid until", left: null, by: "Salesperson" },
  "delivery-notes": { one: "Delivery note", many: "Delivery notes", who: "Customer", due: null, left: null, by: null },
};

export const isPaper = (kind: string): kind is PaperKind => kind in PAPERS;

const LISTS: Record<string, string> = {
  customers: "customers",
  suppliers: "suppliers",
  ...Object.fromEntries(Object.entries(PAPERS).map(([k, v]) => [k, v.many.toLowerCase()])),
};
/** "bills and quotes", for a line saying Zoho didn't give them. */
export function listNames(keys: string[]): string {
  const names = keys.map((k) => LISTS[k] ?? k);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

export type Period = "" | "month" | "last-month" | "year" | "last-year";
export const PERIODS: [Period, string][] = [
  ["", "Any date"],
  ["month", "This month"],
  ["last-month", "Last month"],
  ["year", "This year"],
  ["last-year", "Last year"],
];

const iso = (y: number, m: number, d: number) => {
  const at = new Date(y, m, d);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
};
/** The first and last day of a period, as the API wants them. */
export function periodDays(period: Period, now = new Date()): { since?: string; until?: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (period === "month") return { since: iso(y, m, 1), until: iso(y, m + 1, 0) };
  if (period === "last-month") return { since: iso(y, m - 1, 1), until: iso(y, m, 0) };
  if (period === "year") return { since: iso(y, 0, 1), until: iso(y, 11, 31) };
  if (period === "last-year") return { since: iso(y - 1, 0, 1), until: iso(y - 1, 11, 31) };
  return {};
}
