/** The supplier library (backend: app/suppliers/router.py). */

export interface SupplierRow {
  id: string;
  name: string;
  country: string | null;
  contact: string | null;
  email: string | null;
  phone: string | null;
  brands: string[];
  offers: number;
  chosen: number;
  last_offer: string | null;
  to_check: number;
  /** Whose inbox or costing its quotes came from. */
  got_from: string[];
}

export interface SupplierItem {
  id: string;
  description: string;
  part_number: string | null;
  brand: string | null;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  currency: string | null;
  supplier_id: string;
  supplier: string;
  offered_at: string | null;
  delivery_time: string | null;
  chosen: boolean;
  state: string;
  got_from: string[];
}

export interface SupplierOffer {
  id: string;
  supplier_id: string;
  supplier: string;
  source: "costing" | "mail";
  quote_request_id: string | null;
  reference: string | null;
  mailbox: string | null;
  sender_email: string | null;
  subject: string | null;
  web_link: string | null;
  files: string[];
  offered_at: string | null;
  quote_number: string | null;
  currency: string | null;
  total: number | null;
  validity: string | null;
  delivery_time: string | null;
  payment_terms: string | null;
  chosen: boolean;
  state: string;
  problems: string[];
  got_from: string[];
  items: {
    description: string;
    part_number: string | null;
    brand: string | null;
    unit: string | null;
    quantity: number | null;
    unit_price: number | null;
    line_total: number | null;
  }[];
}

export interface SupplierDetail {
  key: string;
  label: string;
  value: string | string[] | null;
  source: string | null;
  offer_id: string | null;
}

export interface SupplierFull {
  id: string;
  name: string;
  aliases: string[];
  domains: string[];
  details: SupplierDetail[];
  bank_hidden: boolean;
  flags: { kind: string; text: string }[];
  note: string | null;
  is_supplier: boolean;
  offers: SupplierOffer[];
}

export interface SupplierLibrary {
  ready: boolean;
  suppliers: SupplierRow[];
  offers: number;
  items: number;
  to_check: number;
  /** When a quote last came in: new ones are added as they arrive. */
  last_added?: string | null;
}

export interface SupplierChecks {
  offers: SupplierOffer[];
  suppliers: SupplierRow[];
  flags: Record<string, string[]>;
}

/** 1,250.00 with its currency; a dash when nothing was printed. */
export function priced(value: number | null, currency: string | null): string {
  if (value == null) return "—";
  const said = value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return currency ? `${currency} ${said}` : said;
}
